"""Firmwares: o técnico com a permissão lista e baixa; enviar (e criar pasta, renomear, mover, observação) e excluir têm permissão própria."""
import os
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .. import config, firmwares, permissoes
from ..audit import registrar_auditoria
from ..deps import get_current_session
from ..sessions import TechnicianSession

router = APIRouter(prefix="/firmwares", tags=["firmwares"])

# Margem que sempre fica livre no disco depois de um envio.
FOLGA_DISCO = 2 * 1024**3


def _ver(session: TechnicianSession = Depends(get_current_session)) -> TechnicianSession:
    if not permissoes.pode(session.username, "firmwares"):
        raise HTTPException(403, f"Bloqueado pelo administrador: {permissoes.NOME['firmwares']}.")
    return session


def _exigir(acao: str):
    """Além de ver a tela, exige a permissão da ação."""
    def dependencia(session: TechnicianSession = Depends(_ver)) -> TechnicianSession:
        if not permissoes.pode(session.username, acao):
            raise HTTPException(403, f"Bloqueado pelo administrador: {permissoes.NOME[acao]}.")
        return session
    return dependencia


_enviar = _exigir("firmware_enviar")
_excluir = _exigir("firmware_excluir")


def _executar(funcao, *args):
    try:
        return funcao(*args)
    except firmwares.ErroFirmware as e:
        raise HTTPException(e.status, str(e)) from e


class NovaPasta(BaseModel):
    pai: str = Field(default="", max_length=600)
    nome: str = Field(max_length=120)


class Renomear(BaseModel):
    caminho: str = Field(max_length=600)
    nome: str = Field(max_length=120)


class Mover(BaseModel):
    caminho: str = Field(max_length=600)
    pasta: str = Field(default="", max_length=600)


class Observacao(BaseModel):
    caminho: str = Field(max_length=600)
    texto: str = Field(default="", max_length=1000)


class Excluir(BaseModel):
    caminho: str = Field(max_length=600)


@router.get("")
async def listar(session: TechnicianSession = Depends(_ver)) -> dict[str, Any]:
    return {
        "itens": firmwares.listar(),
        "pode_enviar": permissoes.pode(session.username, "firmware_enviar"),
        "pode_excluir": permissoes.pode(session.username, "firmware_excluir"),
        "max_mb": config.FIRMWARE_MAX_MB,
    }


@router.get("/baixar")
async def baixar(
    request: Request,
    caminho: str = Query(max_length=600),
    session: TechnicianSession = Depends(_ver),
) -> FileResponse:
    alvo = _executar(firmwares.resolver, caminho)
    if not alvo.is_file():
        raise HTTPException(404, "Arquivo não encontrado.")
    # Range repete o pedido (download retomado): registra só o início.
    if not request.headers.get("range"):
        registrar_auditoria(request, session, "firmware.baixar", {"arquivo": caminho})
    return FileResponse(alvo, filename=alvo.name, media_type="application/octet-stream")


@router.put("/arquivo")
async def enviar(
    request: Request,
    pasta: str = Query(default="", max_length=600),
    nome: str = Query(max_length=120),
    session: TechnicianSession = Depends(_enviar),
) -> dict[str, Any]:
    """Corpo = o arquivo cru (sem multipart): grava em pedaços, sem passar por arquivo temporário."""
    limite = config.FIRMWARE_MAX_MB * 1024**2
    destino = _executar(firmwares.destino_envio, pasta, nome)
    declarado = int(request.headers.get("content-length") or 0)
    if declarado > limite:
        raise HTTPException(413, f"Arquivo maior que {config.FIRMWARE_MAX_MB} MB.")
    if declarado + FOLGA_DISCO > firmwares.espaco_livre():
        raise HTTPException(507, "Sem espaço no servidor para este arquivo.")
    parcial = destino.with_name(destino.name + firmwares.SUFIXO_PARCIAL)
    total = 0
    try:
        with parcial.open("wb") as saida:
            async for pedaco in request.stream():
                total += len(pedaco)
                if total > limite:
                    raise HTTPException(413, f"Arquivo maior que {config.FIRMWARE_MAX_MB} MB.")
                saida.write(pedaco)
        if total == 0:
            raise HTTPException(400, "Arquivo vazio.")
        if destino.exists():
            raise HTTPException(409, "Já existe um arquivo com esse nome nesta pasta.")
        os.replace(parcial, destino)
    finally:
        parcial.unlink(missing_ok=True)
    caminho = firmwares.relativo(destino)
    registrar_auditoria(request, session, "firmware.enviar", {"arquivo": caminho, "tamanho": total})
    return {"caminho": caminho, "tamanho": total}


@router.post("/pasta")
async def criar_pasta(dados: NovaPasta, request: Request, session: TechnicianSession = Depends(_enviar)) -> dict[str, Any]:
    caminho = _executar(firmwares.criar_pasta, dados.pai, dados.nome)
    registrar_auditoria(request, session, "firmware.pasta", {"arquivo": caminho})
    return {"caminho": caminho}


@router.post("/renomear")
async def renomear(dados: Renomear, request: Request, session: TechnicianSession = Depends(_enviar)) -> dict[str, Any]:
    caminho = _executar(firmwares.renomear, dados.caminho, dados.nome)
    acao = "firmware.pasta_renomear" if firmwares.resolver(caminho).is_dir() else "firmware.renomear"
    registrar_auditoria(request, session, acao, {"arquivo": caminho, "anterior": dados.caminho})
    return {"caminho": caminho}


@router.post("/mover")
async def mover(dados: Mover, request: Request, session: TechnicianSession = Depends(_enviar)) -> dict[str, Any]:
    caminho = _executar(firmwares.mover, dados.caminho, dados.pasta)
    acao = "firmware.pasta_mover" if firmwares.resolver(caminho).is_dir() else "firmware.mover"
    registrar_auditoria(request, session, acao, {"arquivo": caminho, "anterior": dados.caminho})
    return {"caminho": caminho}


@router.post("/observacao")
async def observacao(dados: Observacao, request: Request, session: TechnicianSession = Depends(_enviar)) -> dict[str, Any]:
    texto = _executar(firmwares.definir_observacao, dados.caminho, dados.texto)
    registrar_auditoria(request, session, "firmware.observacao", {"arquivo": dados.caminho, "observacao": texto or "(removida)"})
    return {"observacao": texto}


@router.post("/excluir")
async def excluir(dados: Excluir, request: Request, session: TechnicianSession = Depends(_excluir)) -> dict[str, Any]:
    acao = "firmware.pasta_excluir" if _executar(firmwares.resolver, dados.caminho).is_dir() else "firmware.excluir"
    _executar(firmwares.excluir, dados.caminho)
    registrar_auditoria(request, session, acao, {"arquivo": dados.caminho})
    return {"success": True}
