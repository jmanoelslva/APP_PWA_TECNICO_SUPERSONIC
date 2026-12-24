"""Registros da OS que o Controllr não guarda: vizinhos da CTO, OS anteriores, causa, material, roteiro, conferência
e pedido de apoio."""

import asyncio
import json
import logging
import re
import time
from datetime import datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .. import audit, avisos, campo_db, config, permissoes
from .. import contexto_auditoria as contexto
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context, get_current_session
from ..http_errors import detalhe_erro
from ..sessions import TechnicianSession
from ..where import corpo, where_and, where_eq
from .clientes import _equipamentos_por_contrato
from .onu import _corpo_busca_wizard, pppoe_igual
from .ordens_servico import _condicoes_abertas, _sinal, _ultimos_eventos, os_do_cliente

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/campo", tags=["campo"])

_PARALELO = 6
_CONTRATOS_NA_CTO = {1, 2, 3, 4}


async def _os_do_tecnico(ctx: AuthContext, ticket_pk: int, op_os_pk: int) -> tuple[dict[str, Any], dict[str, Any]]:
    """Cliente e linha da OS lidos no Controllr com a sessão do técnico; sem acesso a ela, 404."""
    cliente, linha = await contexto.os_do_chamado(ctx, ticket_pk, op_os_pk)
    if not linha:
        raise HTTPException(404, "OS não encontrada.")
    return cliente, linha


# ------------------------------------------------------------------ vizinhos da CTO


@router.get("/vizinhos")
async def vizinhos(cpe_pk: int = Query(...), ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    """Conexões da mesma CTO, com a situação e o sinal de agora."""
    cpe = await contexto.cpe(ctx, cpe_pk)
    if not cpe:
        raise HTTPException(404, "Conexão não encontrada.")
    if not cpe.get("dp_pk"):
        return {"success": True, "dp_pk": None, "cto": None, "results": []}
    resposta = await ctx.controllr.cpe_list(
        corpo(where_eq("aaa_cpe.dp_pk", cpe["dp_pk"]), limit=200, sort="cpe_dp_port", dir="ASC"),
        model_return=True, model_extended=True)
    if not resposta.success:
        raise HTTPException(400, detalhe_erro("Não foi possível consultar os vizinhos.", resposta))
    conexoes = [c for c in (r.model_dump(mode="json") for r in resposta.results)
                if c.get("contract_status") in _CONTRATOS_NA_CTO and c.get("status") == 1]
    limite = asyncio.Semaphore(_PARALELO)

    async def rx(c: dict[str, Any]) -> float | None:
        usuario = str(c.get("username") or "").strip()
        if not usuario or not c.get("sessions"):
            return None
        async with limite:
            try:
                r = await ctx.controllr.onu_list(
                    _corpo_busca_wizard("onu_wancfg_pppoe_username", usuario, sort="onu_pk"), model_return=True, model_extended=True)
            except Exception:  # noqa: BLE001 — sem o sinal, a situação já ajuda
                return None
        onu = next((o for o in r.results if pppoe_igual(o, usuario)), None) if r.success else None
        return _sinal(onu.model_dump(mode="json").get("omddm_rx_power")) if onu else None

    sinais = await asyncio.gather(*(rx(c) for c in conexoes))
    return {"success": True, "dp_pk": cpe["dp_pk"], "cto": cpe.get("dp_name"), "results": [
        {"cpe_pk": c.get("pk"), "cliente": c.get("client_complete_name"), "porta": c.get("dp_port") or None,
         "online": bool(c.get("sessions")), "rx": sinal}
        for c, sinal in zip(conexoes, sinais, strict=True)]}


# ------------------------------------------------------------------ OS anteriores

_DIAS_ANTERIORES = 90
_DIAS_REINCIDENTE = 60
_MAX_ANTERIORES = 5
# Não são defeito: não contam para o reincidente.
_SEM_DEFEITO = re.compile(r"viabilidade|desinstala|recolh|retirad", re.I)


def _dia_da_os(os_: dict[str, Any]) -> str:
    return str(os_.get("op_date_finish") or os_.get("op_date_close") or os_.get("op_date_sched") or "")


@router.get("/os/{ticket_pk}/anteriores")
async def anteriores(
    ticket_pk: int, op_os_pk: int = Query(...), ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    """OS recentes do cliente desta OS (só dele, lido pelo servidor)."""
    cliente, atual = await _os_do_tecnico(ctx, ticket_pk, op_os_pk)
    client_pk = cliente.get("client_pk")
    if not client_pk:
        return {"success": True, "results": [], "em_60_dias": 0}
    ordens = await os_do_cliente(ctx, int(client_pk))
    if ordens is None:
        raise HTTPException(400, "Não foi possível consultar as OS anteriores.")
    hoje = datetime.now()
    corte = (hoje - timedelta(days=_DIAS_ANTERIORES)).strftime("%Y-%m-%d")
    corte_reincidente = (hoje - timedelta(days=_DIAS_REINCIDENTE)).strftime("%Y-%m-%d")
    antes_desta = str(atual.get("op_date_create") or "9999")
    velhas = [o for o in ordens
              if o.get("op_pk") != op_os_pk and not o.get("op_date_cancel")
              and (o.get("op_date_finish") or o.get("op_date_close")) and _dia_da_os(o) >= corte
              and str(o.get("op_date_create") or "") <= antes_desta
              and not _SEM_DEFEITO.search(str(o.get("task_name") or ""))]
    velhas.sort(key=_dia_da_os, reverse=True)
    eventos, _ = audit.consultar(acao="os.finalizar", campo="client_pk", valor=str(client_pk), de=corte, limite=50)
    por_os = {(e.get("alvo") or {}).get("op_os_pk"): e for e in reversed(eventos)}
    registros = {r["op_pk"]: r for r in campo_db.linhas("SELECT * FROM registros_os WHERE client_pk = ?", client_pk)}
    itens = []
    for o in velhas[:_MAX_ANTERIORES]:
        evento, registro = por_os.get(o.get("op_pk")) or {}, registros.get(o.get("op_pk")) or {}
        alvo = evento.get("alvo") or {}
        itens.append({
            "op_pk": o.get("op_pk"), "ticket_pk": o.get("ticket_pk"), "servico": o.get("task_name"),
            "quando": evento.get("quando") or _dia_da_os(o), "tecnico": o.get("staff_username"),
            "causa": registro.get("causa"), "solucao": registro.get("solucao"), "texto": alvo.get("motivo"),
            "sinal_onu": alvo.get("sinal_onu"),
        })
    return {"success": True, "results": itens, "em_60_dias": sum(1 for o in velhas if _dia_da_os(o) >= corte_reincidente)}


# ------------------------------------------------------------------ registro da OS

_CURTO = Field(default=None, max_length=60)


class ItemMaterial(BaseModel):
    # Nome e unidade do estoque vêm do Controllr: limite folgado, ou o registro inteiro seria recusado.
    nome: str = Field(min_length=1, max_length=200)
    quantidade: float = Field(gt=0, le=10_000)
    unidade: str = Field(default="", max_length=20)
    codigo: str | None = Field(default=None, max_length=60)
    # Produto do estoque do Controllr; None = item digitado.
    product_pk: int | None = Field(default=None, gt=0)


class PassoRoteiro(BaseModel):
    em: str = Field(max_length=20)
    # Mensagem do chamado com a foto.
    anexo: int | None = None


class Conferido(BaseModel):
    ok: bool
    detalhe: str | None = Field(default=None, max_length=120)


class RegistroOs(BaseModel):
    # None = não altera.
    op_os_pk: int
    causa: str | None = _CURTO
    solucao: str | None = _CURTO
    material: list[ItemMaterial] | None = Field(default=None, max_length=100)
    roteiro: dict[str, PassoRoteiro] | None = Field(default=None, max_length=20)
    conferencia: dict[str, Conferido] | None = Field(default=None, max_length=10)


def _texto(v: Any) -> str | None:
    return None if v is None else str(v).strip() or None


def gravar_registro(tecnico: str, ticket_pk: int, linha: dict[str, Any], dados: RegistroOs, finalizado_em: str | None = None) -> None:
    """Inclui ou completa o registro da OS; campo None mantém o que estava."""
    material = None if dados.material is None else json.dumps([m.model_dump() for m in dados.material], ensure_ascii=False)
    roteiro = None if dados.roteiro is None else json.dumps({k[:30]: v.model_dump(exclude_none=True) for k, v in dados.roteiro.items()})
    conferencia = None if dados.conferencia is None else json.dumps(
        {k[:30]: v.model_dump() for k, v in dados.conferencia.items()}, ensure_ascii=False)
    campo_db.executar(
        "INSERT INTO registros_os (op_pk, ticket_pk, client_pk, cliente, servico, dp_pk, dp_nome, tecnico, causa, solucao, "
        "material, roteiro, conferencia, atualizado_em, finalizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
        "ON CONFLICT(op_pk) DO UPDATE SET dp_pk = COALESCE(excluded.dp_pk, dp_pk), dp_nome = COALESCE(excluded.dp_nome, dp_nome), "
        "tecnico = excluded.tecnico, causa = COALESCE(excluded.causa, causa), solucao = COALESCE(excluded.solucao, solucao), "
        "material = COALESCE(excluded.material, material), roteiro = COALESCE(excluded.roteiro, roteiro), "
        "conferencia = COALESCE(excluded.conferencia, conferencia), atualizado_em = excluded.atualizado_em, "
        "finalizado_em = COALESCE(excluded.finalizado_em, finalizado_em)",
        dados.op_os_pk, ticket_pk, linha.get("client_pk"), linha.get("client_complete_name"), _texto(linha.get("task_name")),
        linha.get("dp_pk") or None, linha.get("dp_name") or None, tecnico, dados.causa, dados.solucao, material, roteiro,
        conferencia, campo_db.agora(), finalizado_em)


def texto_material(material: list[ItemMaterial] | None) -> str | None:
    if not material:
        return None
    return ", ".join(f"{m.quantidade:g}{f' {m.unidade}' if m.unidade else ''} {m.nome}{f' ({m.codigo})' if m.codigo else ''}"
                     for m in material)[:300]


@router.get("/os/{ticket_pk}/registro")
async def ler_registro(
    ticket_pk: int, op_os_pk: int = Query(...), ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    await _os_do_tecnico(ctx, ticket_pk, op_os_pk)
    r = campo_db.linha("SELECT * FROM registros_os WHERE op_pk = ? AND ticket_pk = ?", op_os_pk, ticket_pk) or {}
    return {"success": True, "registro": {
        "causa": r.get("causa"), "solucao": r.get("solucao"), "material": campo_db.de_json(r.get("material"), []),
        "roteiro": campo_db.de_json(r.get("roteiro"), {}), "conferencia": campo_db.de_json(r.get("conferencia"), {})}}


@router.get("/os/{ticket_pk}/equipamentos")
async def equipamentos_da_os(
    ticket_pk: int, op_os_pk: int = Query(...), ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    """Equipamentos do contrato da OS, mesmo com a conexão desabilitada."""
    _, linha = await _os_do_tecnico(ctx, ticket_pk, op_os_pk)
    pk = linha.get("contract_pk")
    return {"success": True, "results": (await _equipamentos_por_contrato(ctx, [pk])).get(pk, []) if pk else []}


@router.put("/os/{ticket_pk}/registro")
async def salvar_registro(
    ticket_pk: int, dados: RegistroOs, request: Request, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    cliente, linha = await _os_do_tecnico(ctx, ticket_pk, dados.op_os_pk)
    gravar_registro(ctx.session.username, ticket_pk, linha, dados)
    # Causa, material e roteiro vão para a auditoria na finalização.
    if dados.conferencia:
        faltam = [k for k, v in dados.conferencia.items() if not v.ok]
        registrar_auditoria(request, ctx.session, "campo.conferencia", {
            "ticket_pk": ticket_pk, "op_os_pk": dados.op_os_pk, **cliente,
            "alteracoes": [{"rotulo": "Cadastro", "depois": f"{len(dados.conferencia) - len(faltam)} de {len(dados.conferencia)} itens conferidos"}],
            **({"pendencias": faltam} if faltam else {})})
    return {"success": True}


# ------------------------------------------------------------------ pedido de apoio

MotivoApoio = Literal["Fusão", "Escada", "OTDR", "Material", "Segurança", "Outro"]
_POR_PAGINA = 500


def _hora(quando: Any) -> str | None:
    """"14:00" de hoje; outro dia não serve para o pedido."""
    texto = str(quando or "")
    return texto[11:16] or None if texto[:10] == time.strftime("%Y-%m-%d") else None


@router.get("/apoio/tecnicos")
async def tecnicos_para_apoio(ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    """Técnicos com a situação de agora, pelas OS em aberto que o Controllr mostra a quem pede."""
    resposta = await ctx.controllr.call_api_post("/support_ctl/os/list", corpo(
        where_and(*_condicoes_abertas()), start=0, limit=_POR_PAGINA, sort="op_date_sched", dir="ASC"))
    ordens = resposta.results if resposta.success else []
    ultimo = await _ultimos_eventos(ctx, ordens) or {}
    eu = ctx.session.username.strip().lower()
    saida = []
    for t in permissoes.estado()["usuarios"]:
        if t["usuario"] == eu or t["nunca_entrou"] or t["admin"]:
            continue
        minhas = [o for o in ordens if str(o.get("staff_username") or "").strip().lower() == t["usuario"]]
        desde = proxima = None
        for o in minhas:
            inicio, fim = ultimo.get((o.get("op_pk"), 4)) or {}, ultimo.get((o.get("op_pk"), 5)) or {}
            if fim.get("op_date_finish"):
                continue
            if inicio.get("op_date_start"):
                desde = desde or _hora(inicio["op_date_start"])
            else:
                proxima = proxima or _hora(o.get("op_date_sched"))
        saida.append({"usuario": t["usuario"], "nome": t["nome"] or t["usuario"], "atendendo_desde": desde, "proxima": proxima,
                      "avisos": bool(avisos.inscricoes_de(t["usuario"]))})
    # Livre e com aviso ligado primeiro.
    saida.sort(key=lambda t: (not t["avisos"], bool(t["atendendo_desde"]), t["nome"].lower()))
    escritorio = any(avisos.inscricoes_de(a) for a in config.ADMIN_USUARIOS if a != eu)
    return {"success": True, "results": saida, "escritorio": escritorio}


class PedidoApoio(BaseModel):
    para: list[str] = Field(default_factory=list, max_length=10)
    escritorio: bool = False
    motivo: MotivoApoio
    mensagem: str = Field(min_length=1, max_length=500)
    ticket_pk: int
    op_os_pk: int


@router.post("/apoio")
async def pedir_apoio(dados: PedidoApoio, request: Request, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    cliente, linha = await _os_do_tecnico(ctx, dados.ticket_pk, dados.op_os_pk)
    eu = ctx.session.username.strip().lower()
    conhecidos = {t["usuario"]: t for t in permissoes.estado()["usuarios"]}
    escolhidos = {p.strip().lower() for p in dados.para} - {eu}
    if escolhidos - set(conhecidos):
        raise HTTPException(422, "Técnico não encontrado.")
    destinos = escolhidos | ({a for a in config.ADMIN_USUARIOS if a != eu} if dados.escritorio else set())
    if not destinos:
        raise HTTPException(422, "Escolha para quem enviar.")
    ref = contexto.coordenada(linha.get("address_latitude"), linha.get("address_longitude"))
    mensagem = dados.mensagem.strip()
    pedido = campo_db.executar(
        "INSERT INTO apoios (criado_em, de, para, motivo, mensagem, ticket_pk, op_pk, cliente, cto, lat, lng) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        campo_db.agora(), eu, json.dumps(sorted(destinos)), dados.motivo, mensagem, dados.ticket_pk, dados.op_os_pk,
        cliente.get("cliente"), linha.get("dp_name") or None, *(ref or (None, None)))
    quem = (conhecidos.get(eu) or {}).get("nome") or eu
    # Sem o nome do cliente: aparece na tela bloqueada.
    aviso = {"titulo": f"Pedido de apoio: {dados.motivo}", "corpo": f"{quem}: {mensagem}"[:180], "url": f"/apoio/{pedido}",
             "tag": f"apoio-{pedido}"}
    enviados = await asyncio.gather(*(avisos.enviar_para(d, aviso) for d in sorted(destinos))) if avisos.configurado() else []
    if not any(enviados):
        campo_db.executar("DELETE FROM apoios WHERE id = ?", pedido)
        raise HTTPException(409, "Nenhum destinatário está com os avisos ligados. Verificar por telefone.")
    registrar_auditoria(request, ctx.session, "campo.apoio", {
        "ticket_pk": dados.ticket_pk, "op_os_pk": dados.op_os_pk, **cliente, "motivo": f"{dados.motivo}: {mensagem}"[:300],
        "alteracoes": [{"rotulo": "Enviado para", "depois": ", ".join(sorted(destinos))}]}, referencia=ref)
    return {"success": True, "enviados": sum(1 for e in enviados if e)}


@router.get("/apoio/{pedido}")
async def ver_apoio(pedido: int, sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    """Só quem pediu e quem recebeu."""
    r = campo_db.linha("SELECT * FROM apoios WHERE id = ?", pedido)
    eu = sessao.username.strip().lower()
    if not r or eu not in {r["de"], *campo_db.de_json(r["para"], [])}:
        raise HTTPException(404, "Pedido de apoio não encontrado.")
    nome = next((t["nome"] for t in permissoes.estado()["usuarios"] if t["usuario"] == r["de"]), None)
    return {"success": True, "apoio": {k: r[k] for k in ("id", "criado_em", "motivo", "mensagem", "ticket_pk", "op_pk", "cliente",
                                                         "cto", "lat", "lng")} | {"de": nome or r["de"]}}
