"""Ticket (chamado do cliente) e seu chat. O técnico não fecha ticket; fecha a OS."""

import asyncio
import logging
from datetime import date
from typing import Any
from urllib.parse import quote, urlencode

import aiohttp
from aiohttp import FormData
from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response as FastAPIResponse
from pydantic import BaseModel

from .. import contexto_auditoria as contexto
from .. import permissoes
from ..audit import registrar_auditoria
from ..config import ANEXO_MAX_MB, CONTROLLR_URL
from ..deps import AuthContext, get_auth_context
from ..http_errors import detalhe_erro
from ..where import corpo as montar_corpo
from ..where import OPER_GTE, OPER_ILIKE, OPER_IS, OPER_IS_NOT, OPER_LTE, where_and, where_eq
from .permissoes import exigir

router = APIRouter(prefix="/suporte", tags=["suporte"])
logger = logging.getLogger(__name__)


_CAMPOS_FECHADO = (
    "ticket_pk", "ticket_protocol", "ticket_title", "ticket_date_create", "ticket_date_close",
    "category_name", "client_pk", "client_complete_name",
)
_BUSCA_FECHADO = ("client_complete_name", "ticket_protocol", "ticket_title")


@router.get("/fechados")
async def listar_fechados(
    de: date,
    ate: date,
    busca: str | None = Query(default=None, max_length=80),
    inicio: int = Query(default=0, ge=0),
    limite: int = Query(default=50, ge=1, le=200),
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    """Chamados fechados no período, do último fechado para trás. Só o admin."""
    if not permissoes.eh_admin(ctx.session.username):
        raise HTTPException(status_code=403, detail="Só o admin vê os suportes fechados.")
    condicoes: list[Any] = [
        {"field": "ticket_date_close", "oper": OPER_IS_NOT, "value": None},
        {"field": "ticket_date_close", "oper": OPER_GTE, "value": f"{de} 00:00:00"},
        {"field": "ticket_date_close", "oper": OPER_LTE, "value": f"{ate} 23:59:59"},
        {"field": "ticket_deleted", "oper": OPER_IS, "value": False},
    ]
    if busca and busca.strip():
        grupo: list[dict[str, Any]] = []
        for campo in _BUSCA_FECHADO:
            if grupo:
                grupo.append({"field": "OR"})
            grupo.append({"field": campo, "oper": OPER_ILIKE, "value": f"%{busca.strip()}%"})
        condicoes.append(grupo)
    resposta = await ctx.controllr.ticket_list(
        montar_corpo(
            where_and(*condicoes), page=inicio // limite + 1, start=inicio, limit=limite, sort="ticket_date_close", dir="DESC"
        )
    )
    if not resposta.success:
        raise HTTPException(status_code=502, detail=detalhe_erro("Não foi possível listar os suportes fechados.", resposta))
    return {
        "success": True,
        # Se o Controllr ignorar o filtro, chamado aberto não entra.
        "results": [{c: t.get(c) for c in _CAMPOS_FECHADO} for t in resposta.results if t.get("ticket_date_close")],
        "total": resposta.total,
        "mais": bool(resposta.results) and inicio + len(resposta.results) < resposta.total,
    }


@router.get("/tickets/{ticket_pk}")
async def detalhe_ticket(ticket_pk: int, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    resposta = await ctx.controllr.ticket_list(montar_corpo(where_eq("ticket_pk", ticket_pk), limit=1))
    if not resposta.success or not resposta.results:
        raise HTTPException(status_code=404, detail="Chamado não encontrado.")
    return {"success": True, "ticket": resposta.results[0]}


@router.get("/tickets/{ticket_pk}/mensagens")
async def listar_mensagens_ticket(ticket_pk: int, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    # support_ctl/op/list não tem wrapper no brbyteapi (só op/create).
    resposta = await ctx.controllr.call_api_post(
        # limit explícito: sem ele o Controllr pode cortar o chat na 1ª página.
        "/support_ctl/op/list", montar_corpo(where_eq("ticket_pk", ticket_pk), start=0, limit=1000)
    )
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível listar as mensagens do chamado.", resposta))
    return {"success": True, "results": resposta.results}


class MensagemPayload(BaseModel):
    op_desc: str


@router.post("/tickets/{ticket_pk}/mensagens")
async def criar_mensagem_ticket(
    ticket_pk: int, payload: MensagemPayload, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    corpo = urlencode({"ticket_pk": ticket_pk, "op_type": 0, "op_code": 0, "op_desc": payload.op_desc})
    resposta = await ctx.controllr.support_op_create(corpo)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível enviar a mensagem.", resposta))
    return {"success": True, "results": resposta.results}


@router.delete("/tickets/{ticket_pk}/mensagens/{op_pk}")
async def excluir_mensagem_ticket(
    ticket_pk: int, op_pk: int, request: Request, ctx: AuthContext = Depends(exigir("chamado_excluir"))
) -> dict[str, Any]:
    """Exclui mensagem ou anexo do próprio técnico (admin: de qualquer um), só em chamado aberto."""
    ticket = (await detalhe_ticket(ticket_pk, ctx))["ticket"]
    if ticket.get("ticket_date_close"):
        raise HTTPException(status_code=409, detail="Chamado fechado: não permite excluir.")
    mensagens = (await listar_mensagens_ticket(ticket_pk, ctx))["results"]
    alvo = next((m for m in mensagens if m.get("op_pk") == op_pk), None)
    if alvo is None:
        raise HTTPException(status_code=404, detail="Mensagem não encontrada neste chamado.")
    # op_type 0 = mensagem/anexo; os demais são etapas da OS.
    if alvo.get("op_type") != 0:
        raise HTTPException(status_code=409, detail="Registro da OS não pode ser excluído.")
    usuario = ctx.session.username
    autor = str(alvo.get("user_username") or "").strip()
    propria = not alvo.get("op_client") and autor.lower() == usuario.strip().lower()
    if not propria and not permissoes.eh_admin(usuario):
        raise HTTPException(status_code=403, detail="Só quem enviou pode excluir.")

    # annex/delete apaga só o arquivo; a mensagem sai com op/delete.
    arquivo = str(alvo.get("op_file") or "").strip()
    em_uso = any(m.get("op_pk") != op_pk and str(m.get("op_file") or "").strip() == arquivo for m in mensagens)
    if arquivo and not em_uso:
        anexos = await ctx.controllr.call_api_post("/support_ctl/annex/list", urlencode({"ticket_pk": ticket_pk}))
        if not anexos.success:
            raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível conferir o anexo.", anexos))
        # Fora da lista: já apagado em tentativa anterior.
        if any(a.get("file_name") == arquivo for a in anexos.results or []):
            resposta = await ctx.controllr.call_api_post("/support_ctl/annex/delete", urlencode({
                "ticket_pk": ticket_pk, "file_name": arquivo, "op_client_show": "false",
                "op_desc": f"Anexo Deletado {arquivo}",
            }))
            if not resposta.success:
                raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível excluir o anexo.", resposta))
    resposta = await ctx.controllr.call_api_post("/support_ctl/op/delete", urlencode({"op_pk": op_pk, "op_deleted": 1}))
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível excluir a mensagem.", resposta))
    registrar_auditoria(request, ctx.session, "chamado.excluir_anexo" if arquivo else "chamado.excluir_mensagem", {
        "ticket_pk": ticket_pk,
        "op_pk": op_pk,
        **await contexto.cliente_da_os(ctx, ticket_pk),
        "alteracoes": [
            {"rotulo": "Anexo" if arquivo else "Mensagem", "antes": arquivo or str(alvo.get("op_desc") or "")[:300],
             "depois": "Excluído" if arquivo else "Excluída"},
            *([] if propria else [{"rotulo": "Enviado por", "antes": autor or "Cliente"}]),
        ],
    })
    return {"success": True}


# Até 3 anexos em memória ao mesmo tempo.
_ENVIOS_ANEXO = asyncio.Semaphore(3)


async def _ler_anexo(file: UploadFile) -> bytes:
    """Lê o anexo em pedaços e recusa (413) o que passar de ANEXO_MAX_MB."""
    limite = ANEXO_MAX_MB * 1024 * 1024
    partes: list[bytes] = []
    total = 0
    while pedaco := await file.read(1024 * 1024):
        total += len(pedaco)
        if total > limite:
            raise HTTPException(status_code=413, detail=f"Anexo maior que {ANEXO_MAX_MB} MB.")
        partes.append(pedaco)
    return b"".join(partes)


async def _arquivos_do_chamado(ctx: AuthContext, ticket_pk: int) -> dict[str, int] | None:
    """Nome → tamanho dos anexos no Controllr; None se não der para ler (não impede o envio)."""
    try:
        resposta = await ctx.controllr.call_api_post("/support_ctl/annex/list", urlencode({"ticket_pk": ticket_pk}))
    except Exception:
        logger.exception("Anexo: não foi possível listar os arquivos do chamado %s", ticket_pk)
        return None
    if not resposta.success:
        return None
    return {str(a["file_name"]): int(a.get("file_st_size") or 0) for a in resposta.results or [] if a.get("file_name")}


def _arquivo_novo(antes: dict[str, int] | None, depois: dict[str, int] | None, tamanho: int) -> str | None:
    """Nome dado pelo Controllr ao anexo recém-enviado; None na dúvida (dois envios juntos do mesmo tamanho)."""
    if antes is None or depois is None:
        return None
    novos = [nome for nome in depois if nome not in antes]
    if len(novos) > 1:
        novos = [nome for nome in novos if depois[nome] == tamanho]
    return novos[0] if len(novos) == 1 else None


@router.post("/tickets/{ticket_pk}/anexos")
async def enviar_anexo_ticket(
    ticket_pk: int, file: UploadFile, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    async with _ENVIOS_ANEXO:
        conteudo = await _ler_anexo(file)
        form = FormData()
        form.add_field("file", conteudo, filename=file.filename, content_type=file.content_type)
        form.add_field("ticket_pk", str(ticket_pk))

        antes = await _arquivos_do_chamado(ctx, ticket_pk)
        resposta = await ctx.controllr.support_annex_upload(form)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível enviar o anexo.", resposta))
    depois = await _arquivos_do_chamado(ctx, ticket_pk) if antes is not None else None
    # O Controllr troca o nome do arquivo: o app guarda este para saber se a foto da etapa ainda existe.
    return {"success": True, "results": resposta.results, "arquivo": _arquivo_novo(antes, depois, len(conteudo))}


# Mesmo domínio do app: só abre na tela o que não executa script; o resto vai como download.
def _abre_na_tela(tipo: str) -> bool:
    if tipo.startswith("image/"):
        return not tipo.startswith("image/svg")
    return tipo.startswith(("video/", "audio/")) or tipo == "application/pdf"


def _tipo_pela_assinatura(inicio: bytes) -> str | None:
    """Confere o tipo pelos primeiros bytes. HTML, SVG e HEIC não."""
    if inicio.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if inicio.startswith(b"\x89PNG"):
        return "image/png"
    if inicio.startswith(b"GIF8"):
        return "image/gif"
    if inicio[:4] == b"RIFF" and inicio[8:12] == b"WEBP":
        return "image/webp"
    if inicio.startswith(b"BM"):
        return "image/bmp"
    if inicio.startswith(b"%PDF"):
        return "application/pdf"
    # MP4/MOV/3GP: "ftyp" na posição 4 (HEIC também usa ftyp, mas não é vídeo).
    if inicio[4:8] == b"ftyp" and inicio[8:12] not in (b"heic", b"heix", b"mif1", b"msf1"):
        return "video/quicktime" if inicio[8:12] == b"qt  " else "video/mp4"
    if inicio.startswith(b"\x1aE\xdf\xa3"):
        return "video/webm"
    return None


ANEXO_VER_MAX_BYTES = max(ANEXO_MAX_MB, 50) * 1024 * 1024


@router.get("/tickets/{ticket_pk}/anexos/{arquivo}")
async def visualizar_anexo_ticket(
    ticket_pk: int, arquivo: str, ctx: AuthContext = Depends(get_auth_context)
) -> FastAPIResponse:
    if arquivo in (".", "..") or "\\" in arquivo:
        raise HTTPException(status_code=400, detail="Nome de anexo inválido.")
    # annex/view sem wrapper: proxy com o cookie do técnico.
    url = f"{CONTROLLR_URL}/support_ctl/annex/view/{ticket_pk}/{quote(arquivo, safe='')}"
    # Teto de 60 s e ANEXO_VER_MAX_BYTES.
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=60)) as session:
            async with session.get(url, headers={"Cookie": ctx.session.controllr_cookie}) as resposta:
                pedacos: list[bytes] = []
                lidos = 0
                async for pedaco in resposta.content.iter_chunked(64 * 1024):
                    pedacos.append(pedaco)
                    lidos += len(pedaco)
                    if lidos > ANEXO_VER_MAX_BYTES:
                        break
                conteudo = b"".join(pedacos)
                status = resposta.status
                tipo = resposta.headers.get("Content-Type", "application/octet-stream")
    except (aiohttp.ClientError, asyncio.TimeoutError):
        logger.warning("Anexo %s/%s: Controllr não respondeu a tempo", ticket_pk, arquivo)
        raise HTTPException(status_code=504, detail="Tempo esgotado ao carregar o anexo. Tente novamente.")
    if len(conteudo) > ANEXO_VER_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Anexo excede o tamanho suportado pelo app.")
    if status >= 400:
        # Não repassa o código: um 401 dele deslogaria o técnico.
        logger.warning("Anexo %s/%s: Controllr respondeu HTTP %s", ticket_pk, arquivo, status)
        raise HTTPException(
            status_code=404 if status == 404 else 502,
            detail="Não foi possível carregar o anexo.",
        )

    base = tipo.split(";")[0].strip().lower()
    cabecalhos = {"X-Content-Type-Options": "nosniff"}
    if _abre_na_tela(base):
        return FastAPIResponse(content=conteudo, media_type=tipo, headers=cabecalhos)
    tipo_real = _tipo_pela_assinatura(conteudo[:16])
    if tipo_real:
        return FastAPIResponse(content=conteudo, media_type=tipo_real, headers=cabecalhos)
    cabecalhos["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(arquivo, safe='')}"
    # Se mesmo assim o navegador abrir, a página fica isolada e sem script.
    cabecalhos["Content-Security-Policy"] = "sandbox; default-src 'none'"
    return FastAPIResponse(content=conteudo, media_type="application/octet-stream", headers=cabecalhos)
