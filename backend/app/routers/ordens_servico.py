"""Ordem de Serviço: trabalho de campo de um ticket. Etapas: responder, iniciar e finalizar (com desfazer); fechar é só
do escritório. A etapa vem do evento mais recente em /support_ctl/op/list. Nome evita colisão com o módulo os."""

import asyncio
import logging
import re
import time
from typing import Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .. import contexto_auditoria as contexto
from .. import campo_db, estoque, limites_sinal, permissoes
from ..audit import registrar_auditoria, ultimo_evento
from ..deps import AuthContext, get_auth_context, get_current_session
from .permissoes import exigir
from ..sessions import TechnicianSession
from ..http_errors import detalhe_erro
from ..where import OPER_EQ, OPER_GTE, OPER_LTE, corpo, where_and, where_in
from .onu import _corpo_busca_wizard, pppoe_igual

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/os", tags=["ordem-servico"])

# OS aberta: agendada, sem fechar, cancelar ou apagar. Operadores 8/7 como no exemplo da doc.
_OPER_DATA_PREENCHIDA = 8
_OPER_IGUAL_OU_NULO = 7
# Limite explícito: sem ele, a finalização pode ficar fora da 1ª página.
_LIMITE_EVENTOS = 5000


def _condicoes_abertas() -> list[dict[str, Any]]:
    return [
        {"field": "op_date_sched", "oper": _OPER_DATA_PREENCHIDA, "value": None},
        {"field": "op_date_close", "oper": _OPER_IGUAL_OU_NULO, "value": None},
        {"field": "op_date_cancel", "oper": _OPER_IGUAL_OU_NULO, "value": None},
        {"field": "op_deleted", "oper": _OPER_IGUAL_OU_NULO, "value": False},
    ]


@router.get("")
async def listar_ordens_servico(
    minhas: bool = Query(default=True),
    abertas: bool = Query(default=True, description="Só OS agendadas e ainda não fechadas/canceladas"),
    ticket_pk: int | None = Query(default=None, description="Filtra pelas OS de um ticket específico"),
    start: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=200),
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    condicoes: list[dict[str, Any]] = []
    if ticket_pk is not None:
        condicoes.append({"field": "ticket_pk", "oper": OPER_EQ, "value": ticket_pk})
    elif abertas:
        condicoes.extend(_condicoes_abertas())

    where = where_and(*condicoes) if condicoes else None
    resposta = await ctx.controllr.call_api_post(
        "/support_ctl/os/list",
        corpo(where, start=start, limit=limit, sort="op_date_sched", dir="ASC"),
    )
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível listar as ordens de serviço.", resposta))

    resultados = resposta.results
    total = resposta.total
    # Total antes dos filtros abaixo, para a paginação.
    total_controllr = resposta.total
    if minhas:
        # Minhas = staff_username (user_pk é quem abriu).
        login = ctx.session.username.strip().lower()
        resultados = [o for o in resultados if str(o.get("staff_username") or "").strip().lower() == login]
        total = len(resultados)
    if ticket_pk is None and abertas:
        resultados = await _sem_finalizadas(ctx, resultados)
    elif ticket_pk is not None:
        # OS do chamado: marca a etapa (inclusive finalizada) para o app abrir a que está em andamento.
        await _marcar_etapas(ctx, resultados)

    return {"success": True, "results": resultados, "total": total, "total_controllr": total_controllr}


# Campo do cliente no where de os/list: o nome puro pode ser ambíguo (CONTROLLR_API_NOTES.md §1); vale o primeiro que
# devolver OS do próprio cliente.
_CAMPOS_CLIENTE_OS = ("support_ticket.client_pk", "support_op.client_pk", "client_pk")
_LIMITE_OS_CLIENTE = 200


async def os_do_cliente(ctx: AuthContext, client_pk: int) -> list[dict[str, Any]] | None:
    """OS do cliente que a sessão enxerga, mais novas primeiro; None se o Controllr recusar todos os filtros."""
    vazio = False
    for campo in _CAMPOS_CLIENTE_OS:
        where = where_and(
            {"field": campo, "oper": OPER_EQ, "value": client_pk},
            {"field": "op_deleted", "oper": _OPER_IGUAL_OU_NULO, "value": False},
        )
        try:
            resposta = await ctx.controllr.call_api_post(
                "/support_ctl/os/list", corpo(where, start=0, limit=_LIMITE_OS_CLIENTE + 1, sort="op_date_sched", dir="DESC"))
        except Exception:  # noqa: BLE001 — campo recusado: tenta o próximo
            continue
        if not resposta.success:
            continue
        # Campo ignorado devolve OS de outros clientes: só vale se todas forem deste.
        if not resposta.results:
            vazio = True
            continue
        if all(str(o.get("client_pk")) == str(client_pk) for o in resposta.results):
            return resposta.results
    return [] if vazio else None


@router.get("/cliente/{client_pk}")
async def ordens_do_cliente(client_pk: int, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    """Todas as OS do cliente (abertas, encerradas e canceladas), mais novas primeiro. Só o admin."""
    if not permissoes.eh_admin(ctx.session.username):
        raise HTTPException(status_code=403, detail="Só o admin vê todas as OS do cliente.")
    ordens = await os_do_cliente(ctx, client_pk)
    if ordens is None:
        raise HTTPException(status_code=400, detail="Não foi possível listar as OS do cliente.")
    mais, ordens = len(ordens) > _LIMITE_OS_CLIENTE, ordens[:_LIMITE_OS_CLIENTE]
    # Finalizada pelo técnico e ainda não fechada pelo escritório.
    await _marcar_etapas(ctx, [o for o in ordens if not o.get("op_date_close") and not o.get("op_date_cancel")])
    return {"success": True, "results": ordens, "total": len(ordens), "mais": mais}


async def _marcar_etapas(ctx: AuthContext, ordens: list[dict[str, Any]]) -> bool:
    """Marca a etapa (agendada, respondida, iniciada, finalizada) pelos eventos 3/4/5. False se não leu os eventos."""
    ultimo = await _ultimos_eventos(ctx, ordens)
    if ultimo is None:
        return False
    for ordem in ordens:
        if _etapa_marcada(ultimo, ordem, 5, "op_date_finish"):
            ordem["etapa"] = "finalizada"
        elif _etapa_marcada(ultimo, ordem, 4, "op_date_start"):
            ordem["etapa"] = "iniciada"
        elif _etapa_marcada(ultimo, ordem, 3, "op_date_answer"):
            ordem["etapa"] = "respondida"
        else:
            ordem["etapa"] = "agendada"
    return True


async def _sem_finalizadas(ctx: AuthContext, ordens: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Tira as finalizadas e marca a etapa das que ficam."""
    if not await _marcar_etapas(ctx, ordens):
        return ordens  # falha aqui não deve esconder OS: melhor mostrar demais do que a menos
    return [ordem for ordem in ordens if ordem["etapa"] != "finalizada"]


async def _ultimos_eventos(
    ctx: AuthContext, ordens: list[dict[str, Any]]
) -> dict[tuple[int, int], dict[str, Any]] | None:
    """Último evento de cada (OS, tipo 3/4/5), numa chamada. {} sem tickets; None se falhar."""
    tickets_pks = [o["ticket_pk"] for o in ordens if o.get("ticket_pk") is not None]
    if not tickets_pks:
        return {}

    resposta = await ctx.controllr.call_api_post(
        "/support_ctl/op/list",
        corpo(where_in("ticket_pk", tickets_pks), start=0, limit=_LIMITE_EVENTOS, sort="op_pk", dir="ASC"),
    )
    if not resposta.success:
        return None

    # Ordenado por op_pk ASC — o último write para cada (OS, tipo) vence.
    ultimo: dict[tuple[int, int], dict[str, Any]] = {}
    for evento in resposta.results:
        if evento.get("op_type") in (3, 4, 5) and evento.get("op_os_pk") is not None:
            ultimo[(evento["op_os_pk"], evento["op_type"])] = evento
    return ultimo


def _etapa_marcada(
    ultimo: dict[tuple[int, int], dict[str, Any]], ordem: dict[str, Any], op_type: int, campo: str
) -> bool:
    evento = ultimo.get((ordem.get("op_pk"), op_type))
    return bool((evento and evento.get(campo)) or ordem.get(campo))


_DATA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_PAGINA_RESUMO = 200
_TETO_RESUMO = 1000


@router.get("/resumo-dia")
async def resumo_do_dia(
    data: str = Query(max_length=32, description="Dia no formato AAAA-MM-DD (data do celular do técnico)"),
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    """Agendadas e concluídas do dia (finalizada ou fechada; cancelada não conta)."""
    if not _DATA.match(data):
        raise HTTPException(status_code=400, detail="Data inválida (use AAAA-MM-DD).")
    faixa = [
        {"field": "op_date_sched", "oper": OPER_GTE, "value": f"{data} 00:00:00"},
        {"field": "AND"},
        {"field": "op_date_sched", "oper": OPER_LTE, "value": f"{data} 23:59:59"},
    ]
    where = where_and(faixa, {"field": "op_deleted", "oper": _OPER_IGUAL_OU_NULO, "value": False})
    # O Controllr não filtra pelo técnico: lê o dia inteiro em páginas, até o teto.
    todas: list[dict[str, Any]] = []
    start = 0
    while True:
        resposta = await ctx.controllr.call_api_post(
            "/support_ctl/os/list",
            corpo(where, start=start, limit=_PAGINA_RESUMO, sort="op_date_sched", dir="ASC"),
        )
        if not resposta.success:
            raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível carregar o resumo do dia.", resposta))
        todas.extend(resposta.results)
        start += _PAGINA_RESUMO
        if len(resposta.results) < _PAGINA_RESUMO or start >= min(resposta.total, _TETO_RESUMO):
            break

    login = ctx.session.username.strip().lower()
    ordens = [
        o
        for o in todas
        if str(o.get("staff_username") or "").strip().lower() == login and not o.get("op_date_cancel")
    ]
    ultimo = await _ultimos_eventos(ctx, ordens) or {}
    concluidas = sum(
        1 for o in ordens if o.get("op_date_close") or _etapa_marcada(ultimo, o, 5, "op_date_finish")
    )
    return {"success": True, "total": len(ordens), "concluidas": concluidas}


class AcaoOSPayload(BaseModel):
    op_os_pk: int
    op_desc: str | None = None
    # Serial que o app tem da ONU; o servidor prefere a ONU achada pelo PPPoE da conexão da OS.
    onu_serial: str | None = None
    # No finalizar: itens do quadro "Antes de finalizar" ainda pendentes no app.
    pendencias: list[str] | None = Field(default=None, max_length=10)
    # Etapa feita sem internet e enviada depois: "AAAA-MM-DD HH:MM:SS" do celular.
    feito_em: str | None = Field(default=None, max_length=19)
    # Registro da OS no app (finalizar), ver campo_os.RegistroOs.
    registro: dict[str, Any] | None = None


def _sinal(valor: Any) -> float | None:
    """dBm lido; 0 é ONU sem leitura (offline), não sinal."""
    if not isinstance(valor, (int, float)) or isinstance(valor, bool) or valor == 0:
        return None
    return float(valor)


def _leitura(dados: dict[str, Any]) -> dict[str, Any]:
    leitura: dict[str, Any] = {"serial": str(dados.get("sn") or "").strip().upper()}
    rx_onu, rx_olt = _sinal(dados.get("omddm_rx_power")), _sinal(dados.get("olt_omddm_rx_power"))
    if rx_onu is not None:
        leitura["sinal_onu"] = rx_onu
    if rx_olt is not None:
        leitura["sinal_olt"] = rx_olt
    return {k: v for k, v in leitura.items() if v not in (None, "")}


async def _leitura_sinal_onu(ctx: AuthContext, serial: str | None, pppoe: str | None = None) -> dict[str, Any]:
    """Serial e sinal lidos pelo servidor: pela ONU do PPPoE da OS; sem ela, pelo serial do app. Falha não impede."""
    tentativas = []
    if pppoe and pppoe.strip():
        tentativas.append(("onu_wancfg_pppoe_username", pppoe.strip(), "onu_pk"))
    if serial and serial.strip():
        tentativas.append(("onu_serial", serial.strip().upper()[:40], "onu_ponid"))
    for campo, valor, ordem in tentativas:
        try:
            resposta = await ctx.controllr.onu_list(
                _corpo_busca_wizard(campo, valor, sort=ordem), model_return=True, model_extended=True
            )
        except Exception:  # noqa: BLE001 — leitura é complemento, não pode derrubar a etapa
            continue
        if not resposta.success:
            continue
        for onu in resposta.results:
            dados = onu.model_dump(mode="json")
            if campo == "onu_serial" and str(dados.get("sn") or "").strip().upper() != valor:
                continue
            if campo != "onu_serial" and not pppoe_igual(onu, valor):
                continue
            return _leitura(dados)
    return {"serial": serial.strip().upper()[:40]} if serial and serial.strip() else {}


async def _online(ctx: AuthContext, cpe_pk: int) -> bool | None:
    try:
        resposta = await ctx.controllr.session_online_list_wizard(search_term="cpe_pk", search_value=str(cpe_pk))
    except Exception:  # noqa: BLE001
        return None
    return len(resposta.results) > 0 if resposta.success else None


def _segundos_desde(quando: str | None, agora: float) -> int | None:
    try:
        return max(0, round(agora - time.mktime(time.strptime(str(quando), "%Y-%m-%d %H:%M:%S"))))
    except (TypeError, ValueError, OverflowError):
        return None


async def _contexto_etapa(
    ctx: AuthContext, linha: dict[str, Any], payload: "AcaoOSPayload", finalizar: bool
) -> tuple[dict[str, Any], tuple[float, float] | None]:
    """Sinal da ONU da conexão, conexão online (no finalizar) e coordenada do cliente para a distância.
    Roda depois da etapa gravada no Controllr: falha aqui só empobrece o registro."""
    try:
        return await _ler_contexto_etapa(ctx, linha, payload, finalizar)
    except Exception:  # noqa: BLE001 — a etapa já foi gravada
        logger.exception("Auditoria: contexto da OS não lido")
        serial = (payload.onu_serial or "").strip().upper()[:40]
        return ({"serial": serial} if serial else {}), None


async def _ler_contexto_etapa(
    ctx: AuthContext, linha: dict[str, Any], payload: "AcaoOSPayload", finalizar: bool
) -> tuple[dict[str, Any], tuple[float, float] | None]:
    cpe_pk, address_pk = linha.get("cpe_pk"), linha.get("address_pk")
    cpe, endereco, online = await asyncio.gather(
        contexto.cpe(ctx, int(cpe_pk)) if cpe_pk else asyncio.sleep(0, None),
        contexto.endereco(ctx, int(address_pk)) if address_pk else asyncio.sleep(0, None),
        _online(ctx, int(cpe_pk)) if finalizar and cpe_pk else asyncio.sleep(0, None),
    )
    extra = await _leitura_sinal_onu(ctx, payload.onu_serial, (cpe or {}).get("cpe_username"))
    if (cpe or {}).get("cpe_username"):
        extra["pppoe"] = cpe["cpe_username"]
    if online is not None:
        extra["conexao_online"] = online
    if finalizar:
        # Limite da época: o filtro "sinal crítico" da auditoria compara com ele.
        extra["sinal_critico_dbm"], _ = await limites_sinal.critico(ctx, (cpe or {}).get("plan_pk"))
    ref = contexto.coordenada((endereco or {}).get("address_latitude"), (endereco or {}).get("address_longitude"))
    return extra, ref


# Etapa guardada sem internet: mais velha que isto (ou no futuro) não vale.
_FEITO_MAXIMO_S = 3 * 86_400


def _feito_em(payload: AcaoOSPayload) -> float | None:
    """Instante em que o técnico confirmou a etapa sem internet; None = agora."""
    if not payload.feito_em:
        return None
    try:
        feito = time.mktime(time.strptime(payload.feito_em, "%Y-%m-%d %H:%M:%S"))
    except (ValueError, OverflowError):
        return None
    return feito if 0 < time.time() - feito <= _FEITO_MAXIMO_S else None


def _descricao(payload: AcaoOSPayload) -> str:
    """Texto para o Controllr: a hora dele é a do envio, então a hora real vai no texto."""
    texto, feito = payload.op_desc or "", _feito_em(payload)
    if feito is None:
        return texto
    nota = f"Feito às {time.strftime('%H:%M de %d/%m', time.localtime(feito))}, enviado depois (sem internet)."
    return f"{texto}\n{nota}" if texto.strip() else nota


def _tempos(ticket_pk: int, op_os_pk: int, agora: float | None = None) -> dict[str, int]:
    """No finalizar: duração (início → agora) e deslocamento (resposta → início), pela própria auditoria."""
    agora = agora or time.time()
    inicio = ultimo_evento("os.iniciar", ticket_pk=ticket_pk, op_os_pk=op_os_pk)
    resposta = ultimo_evento("os.responder", ticket_pk=ticket_pk, op_os_pk=op_os_pk)
    # Etapa feita sem internet: vale a hora do celular, não a do envio.
    quando_inicio, quando_resposta = (((ev or {}).get("alvo") or {}).get("feito_em") or (ev or {}).get("quando") for ev in (inicio, resposta))
    tempos: dict[str, int] = {}
    duracao = _segundos_desde(quando_inicio, agora)
    if duracao is not None:
        tempos["duracao_s"] = duracao
    if inicio and resposta and str(quando_resposta) <= str(quando_inicio):
        ate_inicio = _segundos_desde(quando_resposta, agora)
        if ate_inicio is not None and duracao is not None:
            tempos["deslocamento_s"] = ate_inicio - duracao
    return tempos


def _alvo_os(ticket_pk: int, payload: "AcaoOSPayload | DesfazerEtapaPayload") -> dict[str, Any]:
    alvo = {"ticket_pk": ticket_pk, "op_os_pk": payload.op_os_pk, "motivo": (payload.op_desc or "").strip()[:300]}
    if isinstance(payload, AcaoOSPayload) and (feito := _feito_em(payload)):
        alvo["feito_em"] = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(feito))
    return {k: v for k, v in alvo.items() if v not in (None, "")}


# Etapas da OS (set_answer/start/finish, sem doc). Cada chamada cria um evento; corpo op_os_pk + op_desc.
@router.post("/{ticket_pk}/responder")
async def responder_ordem_servico(
    ticket_pk: int, payload: AcaoOSPayload, request: Request, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    cliente = await contexto.cliente_da_os(ctx, ticket_pk, payload.op_os_pk)
    corpo_req = corpo(None, op_os_pk=payload.op_os_pk, op_desc=_descricao(payload))
    resposta = await ctx.controllr.call_api_post("/support_ctl/os/set_answer", corpo_req)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível marcar a OS como respondida.", resposta))
    registrar_auditoria(request, ctx.session, "os.responder", {**_alvo_os(ticket_pk, payload), **cliente})
    return {"success": True, "results": resposta.results}


@router.post("/{ticket_pk}/iniciar")
async def iniciar_ordem_servico(
    ticket_pk: int, payload: AcaoOSPayload, request: Request, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    cliente, linha = await contexto.os_do_chamado(ctx, ticket_pk, payload.op_os_pk)
    corpo_req = corpo(None, op_os_pk=payload.op_os_pk, op_desc=_descricao(payload))
    resposta = await ctx.controllr.call_api_post("/support_ctl/os/set_start", corpo_req)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível iniciar a OS.", resposta))
    extra, ref = await _contexto_etapa(ctx, linha, payload, finalizar=False)
    alvo = {**_alvo_os(ticket_pk, payload), **cliente, **extra}
    registrar_auditoria(request, ctx.session, "os.iniciar", alvo, referencia=ref)
    return {"success": True, "results": resposta.results}


@router.get("/{ticket_pk}/sinal-inicio")
async def sinal_no_inicio(
    ticket_pk: int,
    op_os_pk: int = Query(...),
    _sessao: TechnicianSession = Depends(get_current_session),
) -> dict[str, Any]:
    """Sinal lido no Controllr quando a OS foi iniciada (auditoria); null se não houve leitura."""
    ev = ultimo_evento("os.iniciar", ticket_pk=ticket_pk, op_os_pk=op_os_pk)
    alvo = (ev or {}).get("alvo") or {}
    if not ev or alvo.get("sinal_onu") is None:
        return {"success": True, "sinal": None}
    return {
        "success": True,
        "sinal": {"quando": ev.get("quando"), "sinal_onu": alvo["sinal_onu"], "sinal_olt": alvo.get("sinal_olt")},
    }


# Na retirada, a lista é dos equipamentos recolhidos.
_RETIRADA = re.compile(r"desinstala|recolh|retirad", re.IGNORECASE)


def _guardar_registro(ctx: AuthContext, ticket_pk: int, linha: dict[str, Any], payload: AcaoOSPayload) -> dict[str, Any]:
    """Causa, solução, material e roteiro no banco do app; devolve o que vai para a auditoria. A OS já foi finalizada:
    falha aqui não vira erro."""
    from .campo_os import RegistroOs, gravar_registro, texto_material

    try:
        dados = RegistroOs.model_validate({**(payload.registro or {}), "op_os_pk": payload.op_os_pk})
        quando = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(_feito_em(payload) or time.time()))
        gravar_registro(ctx.session.username, ticket_pk, linha, dados, finalizado_em=quando)
        rotulo = "recolhido" if _RETIRADA.search(str(linha.get("task_name") or "")) else "material"
        if rotulo == "material":
            estoque.registrar_baixas(ctx.session.username, ticket_pk, payload.op_os_pk, [m.model_dump() for m in dados.material or []], quando)
        extra = {"causa": dados.causa, "solucao": dados.solucao, rotulo: texto_material(dados.material)}
        return {k: v for k, v in extra.items() if v}
    except Exception:  # noqa: BLE001
        logger.exception("Registro da OS %s não gravado", payload.op_os_pk)
        return {}


@router.post("/{ticket_pk}/finalizar")
async def finalizar_ordem_servico(
    ticket_pk: int, payload: AcaoOSPayload, request: Request, depois: BackgroundTasks, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    cliente, linha = await contexto.os_do_chamado(ctx, ticket_pk, payload.op_os_pk)
    corpo_req = corpo(None, op_os_pk=payload.op_os_pk, op_desc=_descricao(payload))
    resposta = await ctx.controllr.call_api_post("/support_ctl/os/set_finish", corpo_req)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível finalizar a OS.", resposta))
    extra, ref = await _contexto_etapa(ctx, linha, payload, finalizar=True)
    await estoque.antes_de_baixar(ctx.controllr, ctx.session.username, payload.op_os_pk)
    alvo = {**_alvo_os(ticket_pk, payload), **cliente, **extra, **_tempos(ticket_pk, payload.op_os_pk, _feito_em(payload)),
            **_guardar_registro(ctx, ticket_pk, linha, payload)}
    pendencias = [str(p).strip()[:120] for p in payload.pendencias or [] if str(p).strip()]
    if pendencias:
        alvo["pendencias"] = pendencias
    registrar_auditoria(request, ctx.session, "os.finalizar", alvo, referencia=ref)
    depois.add_task(estoque.baixar_da_os, ctx.controllr, ctx.session.username, payload.op_os_pk)
    return {"success": True, "results": resposta.results}


class DesfazerEtapaPayload(BaseModel):
    op_os_pk: int
    op_desc: str


# undo_answer/start/finish (sem doc): evento do mesmo tipo com data nula. Etapa → (chamada, ação na auditoria, texto).
_DESFAZER = {
    "resposta": ("undo_answer", "os.desfazer_resposta", "a resposta"),
    "inicio": ("undo_start", "os.desfazer_inicio", "o início"),
    "finalizacao": ("undo_finish", "os.desfazer_finalizacao", "a finalização"),
}


@router.post("/{ticket_pk}/desfazer-{etapa}")
async def desfazer_etapa_ordem_servico(
    ticket_pk: int,
    etapa: Literal["resposta", "inicio", "finalizacao"],
    payload: DesfazerEtapaPayload,
    request: Request,
    depois: BackgroundTasks,
    ctx: AuthContext = Depends(exigir("os_desfazer")),
) -> dict[str, Any]:
    chamada, acao, texto = _DESFAZER[etapa]
    cliente = await contexto.cliente_da_os(ctx, ticket_pk, payload.op_os_pk)
    corpo_req = corpo(None, op_os_pk=payload.op_os_pk, op_desc=payload.op_desc)
    resposta = await ctx.controllr.call_api_post(f"/support_ctl/os/{chamada}", corpo_req)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro(f"Não foi possível desfazer {texto} da OS.", resposta))
    if etapa == "finalizacao":
        campo_db.executar("UPDATE registros_os SET finalizado_em = NULL WHERE op_pk = ?", payload.op_os_pk)
        if estoque.estornar_os(payload.op_os_pk):
            depois.add_task(estoque.processar, ctx.controllr)
    registrar_auditoria(request, ctx.session, acao, {**_alvo_os(ticket_pk, payload), **cliente})
    return {"success": True, "results": resposta.results}
