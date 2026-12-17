"""Consulta do log de auditoria (ver audit.py) — só para quem tem a permissão (app/permissoes.py)."""

import asyncio
import logging
import re
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from .. import contexto_auditoria as contexto
from ..audit import CAMPOS_FILTRO, PROBLEMAS, consultar, normalizar
from .. import permissoes
from ..deps import AuthContext, get_auth_context, get_current_session
from ..sessions import TechnicianSession
from ..where import corpo, where_eq

logger = logging.getLogger(__name__)

# Dados de ONU para registros antigos (só onu_pk/olt_pk), em cache por 10 min. Só vale a linha cujo pk confere.
_VALIDADE_S = 600
_MAX_CACHE = 2000
BUSCAS_POR_CONSULTA = 60
_cache: dict[tuple[str, int], tuple[float, dict[str, Any] | None]] = {}


async def _onu_por(ctx: AuthContext, campo: str, valor: int) -> dict[str, Any] | None:
    """Uma ONU do Controllr com `campo` ("onu_pk" ou "olt_pk") = valor."""
    chave = (campo, valor)
    guardado = _cache.get(chave)
    if guardado and time.monotonic() - guardado[0] < _VALIDADE_S:
        return guardado[1]
    achada = None
    try:
        resposta = await ctx.controllr.onu_list(corpo(where_eq(campo, valor), limit=20),
                                                model_return=True, model_extended=True)
        if resposta.success:
            atributo = "pk" if campo == "onu_pk" else "olt_pk"
            for onu in resposta.results:
                d = onu.model_dump(mode="json")
                if d.get(atributo) == valor:
                    achada = d
                    break
    except Exception:
        logger.exception("Auditoria: não foi possível buscar %s=%s no Controllr", campo, valor)
    agora = time.monotonic()
    if len(_cache) >= _MAX_CACHE:
        # Tira as vencidas; se ainda cheio, esvazia.
        for k in [k for k, (t, _) in _cache.items() if agora - t >= _VALIDADE_S]:
            del _cache[k]
        if len(_cache) >= _MAX_CACHE:
            _cache.clear()
    _cache[chave] = (agora, achada)
    return achada


async def _completar(ctx: AuthContext, alvo: dict[str, Any]) -> None:
    """Preenche OLT (nome), PON, número e serial que faltarem num registro antigo."""
    if alvo.get("olt_nome") or not (alvo.get("onu_pk") or alvo.get("olt_pk")):
        return
    onu = await _onu_por(ctx, "onu_pk", alvo["onu_pk"]) if alvo.get("onu_pk") else None
    # A ONU pode ter sido removida depois: aí, pelo menos o nome da OLT.
    if onu is None and alvo.get("olt_pk"):
        olt = await _onu_por(ctx, "olt_pk", alvo["olt_pk"])
        if olt and olt.get("olt_name"):
            alvo["olt_nome"] = olt["olt_name"]
        return
    if onu is None:
        return
    if onu.get("olt_name"):
        alvo["olt_nome"] = onu["olt_name"]
    for destino, origem in (("porta", "pon"), ("onu_id", "id"), ("serial", "sn")):
        if alvo.get(destino) in (None, "") and onu.get(origem) not in (None, ""):
            alvo[destino] = onu[origem]


# Cliente do chamado para etapas de OS antigas (sem "cliente"): o cliente do ticket não muda.
# ONU antiga não é completada: o cliente atual dela pode não ser o da época.
_clientes_ticket: dict[int, tuple[float, dict[str, Any]]] = {}


async def _cliente_do_ticket(ctx: AuthContext, ticket_pk: int) -> dict[str, Any]:
    guardado = _clientes_ticket.get(ticket_pk)
    if guardado and time.monotonic() - guardado[0] < _VALIDADE_S:
        return guardado[1]
    achado = await contexto.cliente_da_os(ctx, ticket_pk)
    _clientes_ticket[ticket_pk] = (time.monotonic(), achado)
    return achado


# client_pk para abrir o cliente em registros que só têm conexão ou PPPoE.
_conexoes: dict[tuple[str, Any], tuple[float, dict[str, Any] | None]] = {}


async def _conexao_por(ctx: AuthContext, campo: str, valor: Any) -> dict[str, Any] | None:
    chave = (campo, valor)
    guardado = _conexoes.get(chave)
    if guardado and time.monotonic() - guardado[0] < _VALIDADE_S:
        return guardado[1]
    linha = None
    try:
        resposta = await ctx.controllr.call_api_post("/aaa_ctl/cpe/list", corpo(where_eq(campo, valor), limit=20))
        if resposta.success:
            linha = next((r for r in resposta.results if str(r.get(campo) or "").strip().lower() == str(valor).strip().lower()), None)
    except Exception:
        logger.exception("Auditoria: não foi possível ler a conexão %s=%s", campo, valor)
    if len(_conexoes) >= _MAX_CACHE:
        _conexoes.clear()
    _conexoes[chave] = (time.monotonic(), linha)
    return linha


def _mesmo_nome(a: Any, b: Any) -> bool:
    return normalizar(str(a or "")).strip() == normalizar(str(b or "")).strip() != ""


router = APIRouter(prefix="/auditoria", tags=["auditoria"])

_DATA = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _pode(session: TechnicianSession) -> bool:
    return permissoes.pode(session.username, "auditoria")


@router.get("/acesso")
async def acesso(session: TechnicianSession = Depends(get_current_session)) -> dict[str, bool]:
    """Se este técnico pode abrir a auditoria (a tela de Ferramentas usa para mostrar o atalho)."""
    return {"permitido": _pode(session)}


@router.get("")
async def listar(
    tecnico: str | None = Query(default=None, max_length=64),
    acao: str | None = Query(default=None, max_length=64),
    de: str | None = Query(default=None, max_length=32, description="AAAA-MM-DD"),
    ate: str | None = Query(default=None, max_length=32, description="AAAA-MM-DD"),
    limite: int = Query(default=200, ge=1, le=1000),
    busca: str | None = Query(default=None, max_length=80),
    campo: str | None = Query(default=None, max_length=20, description="Filtro exato: campo do alvo"),
    valor: str | None = Query(default=None, max_length=120),
    problema: str | None = Query(default=None, max_length=20),
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    session = ctx.session
    if not _pode(session):
        raise HTTPException(status_code=403, detail="Seu usuário não tem acesso à auditoria.")
    for nome, data in (("de", de), ("ate", ate)):
        if data and not _DATA.match(data):
            raise HTTPException(status_code=400, detail=f"Data inválida em '{nome}': use AAAA-MM-DD.")
    if campo and campo not in CAMPOS_FILTRO:
        raise HTTPException(status_code=400, detail="Campo de filtro inválido.")
    if problema and problema not in PROBLEMAS:
        raise HTTPException(status_code=400, detail="Filtro de problema inválido.")
    eventos, mais = consultar(tecnico, acao, de, ate, limite, busca, campo, valor, problema)
    # Completa em paralelo, limitado a BUSCAS_POR_CONSULTA ONUs.
    pendentes = [e.setdefault("alvo", {}) for e in eventos]
    pendentes = [a for a in pendentes if not a.get("olt_nome") and (a.get("onu_pk") or a.get("olt_pk"))]
    novas = {("onu_pk", a["onu_pk"]) if a.get("onu_pk") else ("olt_pk", a["olt_pk"]) for a in pendentes}
    if len([k for k in novas if k not in _cache]) > BUSCAS_POR_CONSULTA:
        pendentes = pendentes[:BUSCAS_POR_CONSULTA]
    limite_paralelo = asyncio.Semaphore(5)

    async def completar(alvo: dict[str, Any]) -> None:
        async with limite_paralelo:
            await _completar(ctx, alvo)

    await asyncio.gather(*(completar(a) for a in pendentes))

    sem_cliente = [e["alvo"] for e in eventos
                   if str(e.get("acao", "")).startswith("os.") and e["alvo"].get("ticket_pk") and not e["alvo"].get("cliente")]
    tickets = list({a["ticket_pk"] for a in sem_cliente})[:BUSCAS_POR_CONSULTA]

    async def buscar(ticket_pk: int) -> tuple[int, dict[str, Any]]:
        async with limite_paralelo:
            return ticket_pk, await _cliente_do_ticket(ctx, ticket_pk)

    clientes = dict(await asyncio.gather(*(buscar(t) for t in tickets)))
    for alvo in sem_cliente:
        alvo.update(clientes.get(alvo["ticket_pk"], {}))

    # Só vale se o nome do cliente da conexão for o mesmo gravado no registro.
    sem_pk = [e["alvo"] for e in eventos
              if e["alvo"].get("cliente") and not e["alvo"].get("client_pk") and (e["alvo"].get("cpe_pk") or e["alvo"].get("pppoe"))]
    chaves = list({("cpe_pk", a["cpe_pk"]) if a.get("cpe_pk") else ("cpe_username", str(a["pppoe"])) for a in sem_pk})
    chaves = chaves[:BUSCAS_POR_CONSULTA]

    async def conexao(chave: tuple[str, Any]) -> tuple[tuple[str, Any], dict[str, Any] | None]:
        async with limite_paralelo:
            return chave, await _conexao_por(ctx, *chave)

    conexoes = dict(await asyncio.gather(*(conexao(c) for c in chaves)))
    for alvo in sem_pk:
        linha = conexoes.get(("cpe_pk", alvo["cpe_pk"]) if alvo.get("cpe_pk") else ("cpe_username", str(alvo["pppoe"])))
        if linha and linha.get("client_pk") and _mesmo_nome(linha.get("client_complete_name"), alvo["cliente"]):
            alvo["client_pk"] = linha["client_pk"]
    return {"eventos": eventos, "mais": mais}
