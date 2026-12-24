import asyncio
import time
from typing import Any
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from .. import coletor
from .. import contexto_auditoria as contexto
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context
from .onu import _corpo_busca_wizard, pppoe_igual
from .permissoes import exigir
from ..http_errors import detalhe_erro
from ..where import OPER_EQ, OPER_GTE, OPER_ILIKE, OPER_IN, OPER_IS_NOT, OPER_LTE, corpo, where_and, where_eq

router = APIRouter(prefix="/cpe", tags=["conexao"])


@router.get("/offline")
async def listar_cpe_offline(
    start: int = Query(default=0, ge=0),
    # Até 500: a tela carrega a lista inteira.
    limit: int = Query(default=20, ge=1, le=500),
    ctx: AuthContext = Depends(exigir("tela_offline")),
) -> dict[str, Any]:
    """Contrato ativo, CPE habilitada e sem sessão RADIUS (CONTROLLR_API_NOTES.md, seção 6)."""
    where = where_and(
        {"field": "contract_status", "oper": OPER_IN, "value": [1]},
        {"field": "cpe_status", "oper": OPER_EQ, "value": 1},
        {"field": "cpe_sessions", "oper": OPER_EQ, "value": 0},
    )
    resposta = await ctx.controllr.cpe_list(
        corpo(where, start=start, limit=limit, sort="cpe_username", dir="ASC"),
        model_return=True,
        model_extended=True,
    )
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível listar os clientes offline.", resposta))
    return {"success": True, "results": [cpe.model_dump(mode="json") for cpe in resposta.results], "total": resposta.total}


class PedidoMotivos(BaseModel):
    usernames: list[str]


# Consultas simultâneas ao Controllr e ao Coletor por pedido.
_MOTIVOS_PARALELO = 6
_MOTIVOS_MAX = 500
# Início, Clientes Offline e OS pedem os mesmos PPPoE em seguida: 60 s de cache.
_MOTIVOS_TTL = 60.0
_motivos_cache: dict[str, tuple[float, dict[str, Any]]] = {}


async def _motivo_offline(ctx: AuthContext, username: str) -> dict[str, Any]:
    """ONU do PPPoE no Controllr (estado, sinal, última queda) e, se houver, a leitura do Coletor."""
    resposta = await ctx.controllr.onu_list(
        _corpo_busca_wizard("onu_wancfg_pppoe_username", username, sort="onu_pk"),
        model_return=True,
        model_extended=True,
    )
    if not resposta.success:
        return {"username": username, "erro": True}
    onu = next((o for o in resposta.results if pppoe_igual(o, username)), None)
    if onu is None:
        return {"username": username, "onu": None}
    dados = onu.model_dump(mode="json")
    sn = dados.get("sn")
    leitura = await coletor.consultar_onu(str(sn).strip().upper(), 1) if sn else None
    onu_coletor = (leitura or {}).get("onu") or {}
    pon = (leitura or {}).get("pon") or {}
    return {
        "username": username,
        "onu": {
            "state": dados.get("state"),
            "rx": dados.get("omddm_rx_power"),
            "last_down_reason": dados.get("last_down_reason"),
            "last_down_time": dados.get("last_down_time"),
        },
        "coletor": (
            {
                "online": onu_coletor.get("run_state") == "online",
                "causa": onu_coletor.get("last_down_cause"),
                "em": onu_coletor.get("last_down"),
                "pon": {
                    "olt": ((leitura or {}).get("olt") or {}).get("nome"),
                    "porta": pon.get("porta"),
                    "total": pon.get("total"),
                    "online": pon.get("online"),
                    "caidas15min": pon.get("caidas_15min"),
                },
            }
            if leitura
            else None
        ),
    }


@router.post("/offline/motivos")
async def motivos_offline(
    pedido: PedidoMotivos,
    # Também lido pela OS (situação da ONU), sem exigir a tela de offline.
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    """Por que cada PPPoE offline está sem sessão: estado da ONU (Controllr) e última queda (Coletor)."""
    usernames = list(dict.fromkeys(u.strip() for u in pedido.usernames if u and u.strip()))[:_MOTIVOS_MAX]
    limite = asyncio.Semaphore(_MOTIVOS_PARALELO)

    async def um(username: str) -> dict[str, Any]:
        async with limite:
            guardado = _motivos_cache.get(username)
            if guardado and time.monotonic() - guardado[0] < _MOTIVOS_TTL:
                return guardado[1]
            try:
                resultado = await _motivo_offline(ctx, username)
                if not resultado.get("erro"):
                    _motivos_cache[username] = (time.monotonic(), resultado)
                return resultado
            except Exception:  # noqa: BLE001 — um PPPoE com falha não derruba os outros.
                return {"username": username, "erro": True}

    resultados = await asyncio.gather(*(um(u) for u in usernames))
    agora = time.monotonic()
    for chave in [k for k, (t, _) in _motivos_cache.items() if agora - t >= _MOTIVOS_TTL]:
        _motivos_cache.pop(chave, None)
    return {"success": True, "results": resultados}


# Busca por usuário: acima disso o app avisa que há mais.
_LIMITE_USUARIO = 15


@router.get("/busca")
async def buscar_cpe(
    client_pk: int | None = Query(default=None),
    contract_pk: int | None = Query(default=None),
    cpe_pk: int | None = Query(default=None),
    username: str | None = Query(default=None, max_length=120, description="Usuário PPPoE do CPE — mesma busca que sai da tela do cliente"),
    exato: bool = Query(default=False, description="Com username: só o usuário idêntico, sem diferenciar maiúsculas"),
    dp_pk: int | None = Query(default=None, description="CTO — conexões cadastradas nela (portas ocupadas)"),
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    if not client_pk and not contract_pk and not cpe_pk and not username and not dp_pk:
        raise HTTPException(status_code=400, detail="Informe client_pk, contract_pk, cpe_pk, username ou dp_pk.")

    limite: int | None = None
    # Prefixo "aaa_cpe." obrigatório para client_pk/contract_pk. username por ILIKE.
    if cpe_pk:
        where = where_eq("cpe_pk", cpe_pk)
        resposta = await ctx.controllr.cpe_list(corpo(where, limit=20), model_return=True, model_extended=True)
    elif dp_pk:
        # "dp_pk" sem prefixo dá erro 42702.
        where = where_eq("aaa_cpe.dp_pk", dp_pk)
        resposta = await ctx.controllr.cpe_list(
            corpo(where, limit=200, sort="cpe_dp_port", dir="ASC"), model_return=True, model_extended=True
        )
    elif contract_pk:
        where = where_eq("aaa_cpe.contract_pk", contract_pk)
        resposta = await ctx.controllr.cpe_list(corpo(where, limit=20), model_return=True, model_extended=True)
    elif username:
        limite = _LIMITE_USUARIO
        # Só clientes ativos.
        where = where_and(
            {"field": "client_status", "oper": OPER_EQ, "value": 0},
            {"field": "cpe_username", "oper": OPER_ILIKE, "value": username.strip() if exato else f"%{username.strip()}%"},
        )
        resposta = await ctx.controllr.cpe_list(
            corpo(where, page=1, start=0, limit=limite + 1, sort="cpe_username", dir="ASC"),
            model_return=True,
            model_extended=True,
        )
    else:
        where = where_eq("aaa_cpe.client_pk", client_pk)
        resposta = await ctx.controllr.cpe_list(corpo(where, limit=20), model_return=True, model_extended=True)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível buscar os CPEs.", resposta))
    resultados = [cpe.model_dump(mode="json") for cpe in resposta.results]
    if exato and username:
        # "_" é curinga no ILIKE.
        resultados = [c for c in resultados if str(c.get("username") or "").strip().lower() == username.strip().lower()]
    mais = limite is not None and len(resultados) > limite
    return {"success": True, "results": resultados[:limite], "mais": mais}


@router.get("/{cpe_pk}/sessao")
async def sessao_online_cpe(cpe_pk: int, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    resposta = await ctx.controllr.session_online_list_wizard(search_term="cpe_pk", search_value=str(cpe_pk))
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível consultar a sessão online.", resposta))
    return {"success": True, "results": resposta.results}


# session_history/list (sem doc): cpe_pk, username e faixa de session_date_close; sem período, IS NOT NULL.
@router.get("/{cpe_pk}/historico-sessoes")
async def historico_sessoes_cpe(
    cpe_pk: int,
    username: str | None = Query(default=None, max_length=120, description="Filtra pelo usuário PPPoE (contém, mesmo comportamento do painel)"),
    data_inicio: str | None = Query(default=None, max_length=32, description="'YYYY-MM-DD HH:MM:SS' — início do período (inclusive)"),
    data_fim: str | None = Query(default=None, max_length=32, description="'YYYY-MM-DD HH:MM:SS' — fim do período (inclusive)"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    ctx: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    condicoes: list[Any] = [{"field": "cpe_pk", "oper": OPER_EQ, "value": cpe_pk}]
    if username:
        condicoes.append({"field": "session_username", "oper": OPER_ILIKE, "value": f"%{username.strip()}%"})
    if data_inicio and data_fim:
        condicoes.append(
            [
                {"field": "session_date_close", "oper": OPER_GTE, "value": data_inicio},
                {"field": "AND"},
                {"field": "session_date_close", "oper": OPER_LTE, "value": data_fim},
            ]
        )
    else:
        condicoes.append({"field": "session_date_close", "oper": OPER_IS_NOT, "value": None})

    resposta = await ctx.controllr.call_api_post(
        "/aaa_ctl/session_history/list",
        corpo(
            where_and(*condicoes),
            start=(page - 1) * limit,
            limit=limit,
            page=page,
            sort="session_date_close",
            dir="DESC",
        ),
    )
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível consultar o histórico de conexão.", resposta))
    # total = sessões do período inteiro.
    return {"success": True, "results": resposta.results, "total": resposta.total}


def _alvo_cpe(cpe_pk: int, antes: dict[str, Any] | None, **campos: Any) -> dict[str, Any]:
    """Cliente e PPPoE lidos no Controllr antes de salvar; senhas gravadas por decisão do provedor."""
    a = antes or {}
    alvo = {"cpe_pk": cpe_pk, "client_pk": a.get("client_pk"), "cliente": a.get("client_complete_name"), "pppoe": a.get("cpe_username"), **campos}
    return {k: v for k, v in alvo.items() if v not in (None, "")}


def _texto(v: Any) -> str:
    return "" if v is None else str(v)


CAMPOS_CTO = {"dp_name": "CTO", "cpe_dp_port": "Porta da CTO", "cpe_obs": "Observação"}


def _alteracoes_cpe(antes: dict[str, Any] | None, enviado: dict[str, Any]) -> list[dict[str, Any]]:
    """Antes → depois de CTO, porta e observação."""
    depois = {k: v for k, v in enviado.items() if v is not None}
    if antes:
        lista = contexto.alteracoes(antes, depois, CAMPOS_CTO)
    else:
        lista = [{"rotulo": CAMPOS_CTO[k], "depois": v} for k, v in depois.items()]
    return [{**item, "depois": item["depois"] if item["depois"] != "" else "(vazia)"} for item in lista]


class WifiCpePayload(BaseModel):
    wifi_encryption_type: int | None = None
    # "SSID | SENHA": o Controllr não tem campo para o nome da rede.
    wifi_encryption_password: str | None = None


@router.put("/{cpe_pk}/wifi")
async def atualizar_wifi_cpe(
    cpe_pk: int, payload: WifiCpePayload, request: Request, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    # Tipo de criptografia sem enum documentado: vai cru.
    campos: dict[str, Any] = {"cpe_pk": cpe_pk}
    if payload.wifi_encryption_type is not None:
        campos["cpe_wifi_encryption_type"] = payload.wifi_encryption_type
    if payload.wifi_encryption_password is not None:
        campos["cpe_wifi_encryption_password"] = payload.wifi_encryption_password
    antes = await contexto.cpe(ctx, cpe_pk)
    resposta = await ctx.controllr.cpe_update(urlencode(campos))
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível atualizar o Wi-Fi.", resposta))
    # Senha anterior e nova na auditoria; sem mudança, sem registro; sem "antes", registra.
    a = antes or {}
    senha_alterada = payload.wifi_encryption_password is not None and \
        payload.wifi_encryption_password != _texto(a.get("cpe_wifi_encryption_password"))
    tipo_alterado = payload.wifi_encryption_type is not None and \
        _texto(payload.wifi_encryption_type) != _texto(a.get("cpe_wifi_encryption_type"))
    if antes is None or senha_alterada or tipo_alterado:
        registrar_auditoria(request, ctx.session, "cpe.editar_wifi",
                            _alvo_cpe(cpe_pk, antes,
                                      wifi_tipo_anterior=a.get("cpe_wifi_encryption_type"),
                                      senha_wifi_alterada=senha_alterada if antes else None,
                                      senha_wifi_anterior=a.get("cpe_wifi_encryption_password"),
                                      wifi_tipo=payload.wifi_encryption_type,
                                      wifi_senha=payload.wifi_encryption_password))
    return {"success": True, "results": resposta.results}


class CpeDetalhesPayload(BaseModel):
    # None = não altera; "" limpa.
    cpe_obs: str | None = None
    dp_pk: int | None = None
    cpe_dp_port: int | None = None
    cpe_access_login: str | None = None
    cpe_access_password: str | None = None
    cpe_access_port: int | None = None


@router.put("/{cpe_pk}/detalhes")
async def atualizar_detalhes_cpe(
    cpe_pk: int, payload: CpeDetalhesPayload, request: Request, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    campos: dict[str, Any] = {"cpe_pk": cpe_pk, **payload.model_dump(exclude_none=True)}
    muda_cto = payload.dp_pk is not None or payload.cpe_dp_port is not None
    muda_obs = payload.cpe_obs is not None
    muda_acesso = any(v is not None for v in (payload.cpe_access_login, payload.cpe_access_password, payload.cpe_access_port))
    # O "antes" vem do Controllr, nunca da tela.
    antes = await contexto.cpe(ctx, cpe_pk) if muda_cto or muda_obs or muda_acesso else None
    resposta = await ctx.controllr.cpe_update(urlencode(campos))
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível atualizar o CPE.", resposta))
    if muda_cto or muda_obs:
        # Relê para ter o nome da CTO nova; sem resposta, fica o que foi enviado.
        depois = await contexto.cpe(ctx, cpe_pk) or {}
        enviado = {
            # dp_pk 0 tira a CTO da conexão.
            "dp_name": "" if payload.dp_pk == 0 else depois.get("dp_name") or payload.dp_pk,
            "cpe_dp_port": payload.cpe_dp_port,
            "cpe_obs": payload.cpe_obs,
        }
        if payload.dp_pk is None:
            enviado.pop("dp_name")
        base = antes or depois
        lista = _alteracoes_cpe(antes, enviado)
        # Sem mudança, sem registro; sem "antes", registra.
        if lista or not antes:
            registrar_auditoria(request, ctx.session, "cpe.editar_cto" if muda_cto else "cpe.editar_observacao", {
                k: v for k, v in {
                    "cpe_pk": cpe_pk,
                    "client_pk": base.get("client_pk"),
                    "cliente": base.get("client_complete_name"),
                    "pppoe": base.get("cpe_username"),
                    "alteracoes": lista,
                }.items() if v not in (None, "", [])
            })
    if muda_acesso:
        a = antes or {}
        senha_alterada = payload.cpe_access_password is not None and \
            payload.cpe_access_password != _texto(a.get("cpe_access_password"))
        mudou = (
            senha_alterada
            or (payload.cpe_access_login is not None and payload.cpe_access_login != _texto(a.get("cpe_access_login")))
            or (payload.cpe_access_port is not None and _texto(payload.cpe_access_port) != _texto(a.get("cpe_access_port")))
        )
        # Sem mudança, sem registro; sem "antes", registra.
        if antes is None or mudou:
            registrar_auditoria(request, ctx.session, "cpe.editar_acesso_roteador", _alvo_cpe(
                cpe_pk, antes, login_anterior=a.get("cpe_access_login"), porta_anterior=a.get("cpe_access_port"),
                senha_acesso_alterada=senha_alterada if antes else None, senha_acesso_anterior=a.get("cpe_access_password"),
                cpe_access_login=payload.cpe_access_login, cpe_access_port=payload.cpe_access_port,
                cpe_access_password=payload.cpe_access_password))
    return {"success": True, "results": resposta.results}
