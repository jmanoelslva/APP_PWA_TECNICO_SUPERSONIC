"""Tela Backup: só admin (ADMIN_USUARIOS). Baixar, definir a senha e importar pedem a senha do Controllr de novo."""
import asyncio
import logging
import os
import secrets
import shutil
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .. import backup, config, envio_backup, limite_login, permissoes
from ..audit import obter_ip_origem, registrar_auditoria
from ..brbyteapi.controllr.login import ControllrLogin
from ..deps import encerrar_sessao_controllr, get_current_session
from ..sessions import TechnicianSession

router = APIRouter(prefix="/backup", tags=["backup"])
logger = logging.getLogger(__name__)

VALIDADE_LINK = 600
# Uma operação por vez.
_trava = asyncio.Lock()


@dataclass
class _Link:
    usuario: str
    arquivo: Path
    nome: str
    vence: float


@dataclass
class _Conferido:
    usuario: str
    pasta: Path
    manifesto: dict[str, Any]
    senha: str


_links: dict[str, _Link] = {}
_conferido: _Conferido | None = None


def _admin(session: TechnicianSession = Depends(get_current_session)) -> TechnicianSession:
    if not permissoes.eh_admin(session.username):
        raise HTTPException(403, "Só o admin abre Backup.")
    return session


class Confirmacao(BaseModel):
    senha_usuario: str = Field(min_length=1, max_length=200)


class NovaSenha(Confirmacao):
    senha: str = Field(max_length=200)


class Gerar(Confirmacao):
    # Cópia guardada antes da última importação, em vez de uma nova.
    anterior: bool = False


class Conferir(BaseModel):
    senha: str = Field(min_length=1, max_length=200)


async def _confirmar_senha(request: Request, session: TechnicianSession, senha: str) -> None:
    """Sessão aberta não basta: a senha do Controllr é conferida de novo. 400, porque 401 encerra a sessão no app."""
    ip = obter_ip_origem(request)
    if limite_login.bloqueado(ip, session.username):
        raise HTTPException(429, f"Excesso de tentativas. Aguarde {config.LOGIN_BLOQUEIO_MINUTOS} minutos.")
    resultado = await ControllrLogin.login(config.CONTROLLR_URL, session.username, senha)
    if resultado.indisponivel:
        raise HTTPException(503, "Controllr indisponível. Tente novamente em instantes.")
    if not resultado.success:
        limite_login.falhou(ip, session.username)
        raise HTTPException(400, "Sua senha está incorreta.")
    limite_login.acertou(ip, session.username)
    if resultado.cookie_header:
        await encerrar_sessao_controllr(session.username, resultado.cookie_header)


def _recebido() -> Path:
    return backup.pasta_trabalho() / "recebido.bkp"


def _descartar() -> None:
    global _conferido
    if _conferido is not None:
        shutil.rmtree(_conferido.pasta, ignore_errors=True)
        _conferido = None
    _recebido().unlink(missing_ok=True)


def _limpar_links() -> None:
    for token, link in list(_links.items()):
        if link.vence < time.time():
            del _links[token]
            if link.arquivo != backup.copia_anterior():
                link.arquivo.unlink(missing_ok=True)


def _reiniciar() -> bool:
    """O systemd sobe o serviço de novo (Restart=on-failure) já com o backend.env importado."""
    if not os.environ.get("INVOCATION_ID"):
        return False
    logger.info("Backup importado: reiniciando o serviço")
    threading.Timer(1.5, os._exit, args=(3,)).start()
    return True


@router.get("")
async def ler(_: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    anterior = backup.copia_anterior()
    return {
        "senha_definida": backup.ler_chave() is not None,
        "senha_minima": backup.SENHA_MINIMA,
        "max_mb": config.BACKUP_MAX_MB,
        "copia_anterior": anterior.stat().st_size if anterior.exists() else None,
        "diario": None,
        "download": None,
        "importacao": None,
        **backup.situacao(),
        "envio": await run_in_threadpool(_ler_envio),
    }


def _ler_envio() -> dict[str, Any]:
    if not envio_backup.instalado():
        return {"falha": "Serviço de backup não instalado. Rode o instalador no servidor."}
    try:
        return envio_backup.pedir("estado", 10)
    except envio_backup.FalhaEnvio as e:
        return {"falha": str(e)}


@router.put("/senha")
async def definir_senha(dados: NovaSenha, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, bool]:
    if len(dados.senha) < backup.SENHA_MINIMA:
        raise HTTPException(400, f"Use uma senha de backup com pelo menos {backup.SENHA_MINIMA} caracteres.")
    await _confirmar_senha(request, session, dados.senha_usuario)
    trocou = backup.ler_chave() is not None
    await run_in_threadpool(backup.definir_senha, dados.senha)
    registrar_auditoria(request, session, "backup.senha", {"descricao": "Senha de backup alterada" if trocou else "Senha de backup definida"})
    return {"success": True}


@router.post("/gerar")
async def gerar(dados: Gerar, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    await _confirmar_senha(request, session, dados.senha_usuario)
    async with _trava:
        _limpar_links()
        if dados.anterior:
            arquivo, nome = backup.copia_anterior(), backup.copia_anterior().name
            if not arquivo.exists():
                raise HTTPException(404, "Não há cópia de antes da importação.")
            tamanho = arquivo.stat().st_size
        else:
            nome = backup.nome_arquivo()
            arquivo = backup.pasta_trabalho() / f"baixar-{secrets.token_hex(8)}.bkp"
            try:
                tamanho = await run_in_threadpool(backup.gerar_em, arquivo)
                backup.anotar("download", {"usuario": session.username})
            except backup.ErroBackup as e:
                raise HTTPException(400, str(e)) from e
        token = secrets.token_urlsafe(32)
        _links[token] = _Link(session.username, arquivo, nome, time.time() + VALIDADE_LINK)
    registrar_auditoria(request, session, "backup.baixar", {"arquivo": nome, "tamanho": tamanho})
    return {"token": token, "nome": nome, "tamanho": tamanho}


@router.get("/baixar")
async def baixar(token: str = Query(max_length=100), session: TechnicianSession = Depends(_admin)) -> FileResponse:
    _limpar_links()
    link = _links.get(token)
    if link is None or link.usuario != session.username or not link.arquivo.exists():
        raise HTTPException(404, "Link vencido. Baixe o backup novamente.")
    return FileResponse(link.arquivo, filename=link.nome, media_type="application/octet-stream")


@router.put("/arquivo")
async def receber(request: Request, _: TechnicianSession = Depends(_admin)) -> dict[str, int]:
    """Corpo = o arquivo cru, gravado em pedaços."""
    limite = config.BACKUP_MAX_MB * 1024**2
    declarado = int(request.headers.get("content-length") or 0)
    if declarado > limite:
        raise HTTPException(413, f"Arquivo maior que {config.BACKUP_MAX_MB} MB.")
    async with _trava:
        _descartar()
        destino = _recebido()
        if declarado + backup.FOLGA_DISCO > shutil.disk_usage(destino.parent).free:
            raise HTTPException(507, "Sem espaço no servidor para este arquivo.")
        parcial = destino.with_suffix(".parcial")
        total = 0
        try:
            with parcial.open("wb") as saida:
                async for pedaco in request.stream():
                    total += len(pedaco)
                    if total > limite:
                        raise HTTPException(413, f"Arquivo maior que {config.BACKUP_MAX_MB} MB.")
                    saida.write(pedaco)
            os.replace(parcial, destino)
        finally:
            parcial.unlink(missing_ok=True)
    return {"tamanho": total}


@router.delete("/arquivo")
async def descartar(_: TechnicianSession = Depends(_admin)) -> dict[str, bool]:
    async with _trava:
        _descartar()
    return {"success": True}


@router.post("/conferir")
async def conferir(dados: Conferir, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    """Abre o arquivo recebido sem alterar nada e mostra o que há nele."""
    global _conferido
    async with _trava:
        if not _recebido().exists():
            raise HTTPException(409, "Envie o arquivo novamente.")
        if _conferido is not None:
            shutil.rmtree(_conferido.pasta, ignore_errors=True)
            _conferido = None
        pasta = backup.pasta_trabalho() / f"conferido-{secrets.token_hex(8)}"

        def abrir() -> tuple[dict[str, Any], dict[str, Any]]:
            manifesto = backup.abrir(_recebido(), dados.senha, pasta)
            return manifesto, backup.conferir(pasta, manifesto)

        try:
            manifesto, resumo = await run_in_threadpool(abrir)
        except backup.ErroBackup as e:
            shutil.rmtree(pasta, ignore_errors=True)
            raise HTTPException(400, str(e)) from e
        _conferido = _Conferido(session.username, pasta, manifesto, dados.senha)
    return resumo


@router.post("/importar")
async def importar(dados: Confirmacao, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, bool]:
    await _confirmar_senha(request, session, dados.senha_usuario)
    async with _trava:
        if _conferido is None or _conferido.usuario != session.username:
            raise HTTPException(409, "Confira o arquivo novamente antes de importar.")
        feito = _conferido
        try:
            await run_in_threadpool(backup.importar, feito.pasta, feito.manifesto, feito.senha, session.username)
        except (backup.ErroBackup, OSError) as e:
            logger.exception("Backup: importação interrompida")
            raise HTTPException(500, "A importação foi interrompida. Importe novamente ou volte pela cópia de antes da importação.") from e
        finally:
            _descartar()
        registrar_auditoria(request, session, "backup.importar", {"descricao": f"Backup de {feito.manifesto['criado_em']} (versão {feito.manifesto['versao']})"})
    return {"reiniciando": _reiniciar()}


# ------------------------------------------------------------------ destinos do backup diário


class Destino(Confirmacao):
    destino: str = Field(max_length=20)


class Ajuste(Destino):
    hora: int = Field(ge=0, le=23)
    manter: int | None = Field(default=None, ge=1, le=60)


class Conta(Confirmacao):
    """destino: a conta a reconectar; sem ele, uma nova."""
    tipo: Literal["mega", "drive", "ftp"]
    destino: str | None = Field(default=None, max_length=20)
    email: str = Field(default="", max_length=320)
    senha: str = Field(default="", max_length=200)
    cliente: str = Field(default="", max_length=320)
    segredo: str = Field(default="", max_length=320)
    servidor: str = Field(default="", max_length=253)
    porta: int = Field(default=21, ge=1, le=65535)
    usuario: str = Field(default="", max_length=128)
    seguro: bool = False


async def _pedir(acao: str, **dados: Any) -> dict[str, Any]:
    try:
        return await run_in_threadpool(envio_backup.pedir, acao, **dados)
    except envio_backup.FalhaEnvio as e:
        raise HTTPException(400, str(e)) from e


@router.post("/envio/agora")
async def enviar_agora(request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, bool]:
    await _pedir("agora")
    registrar_auditoria(request, session, "backup.agora", {"descricao": "Backup em todos os destinos"})
    return {"success": True}


@router.put("/envio/ajustes")
async def ajustar_envio(dados: Ajuste, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, bool]:
    await _confirmar_senha(request, session, dados.senha_usuario)
    await _pedir("ajustes", destino=dados.destino, hora=dados.hora, manter=dados.manter)
    copias = f", {dados.manter} cópias" if dados.manter else ""
    registrar_auditoria(request, session, "backup.ajustes", {"descricao": f"{dados.destino}: {dados.hora:02d}h40{copias}"})
    return {"success": True}


@router.post("/envio/conta")
async def conectar_conta(dados: Conta, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    await _confirmar_senha(request, session, dados.senha_usuario)
    if dados.tipo == "drive":
        # Falta a pessoa autorizar no Google: a auditoria fica para /envio/drive.
        return await _pedir("drive_iniciar", cliente=dados.cliente, segredo=dados.segredo, destino=dados.destino)
    if dados.tipo == "mega":
        quem = dados.email
        feito = await _pedir("mega", email=dados.email, senha=dados.senha, destino=dados.destino)
    else:
        quem = f"{dados.usuario} em {dados.servidor}"
        feito = await _pedir("ftp", servidor=dados.servidor, porta=dados.porta, usuario=dados.usuario, senha=dados.senha,
                             seguro=dados.seguro, destino=dados.destino)
    registrar_auditoria(request, session, "backup.conectar", {"descricao": f"{feito['destino']}: {quem}"})
    return feito


@router.post("/envio/drive")
async def concluir_drive(request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    feito = await _pedir("drive_concluir")
    if feito.get("conectado"):
        registrar_auditoria(request, session, "backup.conectar", {"descricao": f"{feito['destino']}: conta do Google"})
    return feito


@router.get("/envio/testar")
async def testar_conta(destino: str = Query(max_length=20), _: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    return await _pedir("testar", destino=destino)


@router.post("/envio/desconectar")
async def desconectar_conta(dados: Destino, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, bool]:
    await _confirmar_senha(request, session, dados.senha_usuario)
    await _pedir("desconectar", destino=dados.destino)
    registrar_auditoria(request, session, "backup.desconectar", {"descricao": dados.destino})
    return {"success": True}
