"""Faturas e pagamentos em observação. Permissão: ACL do Controllr (403 repassado). Campos em CONTROLLR_API_NOTES.md."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from .. import contexto_auditoria as contexto
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context
from .permissoes import exigir
from ..http_errors import detalhe_erro
from ..where import OPER_EQ, OPER_IS, corpo as montar_corpo, where_and

router = APIRouter(prefix="/financeiro", tags=["financeiro"])


@router.get("/faturas")
async def listar_faturas(
    client_pk: int = Query(...),
    start: int = Query(default=0, ge=0),
    limit: int = Query(default=30, ge=1, le=100),
    ctx: AuthContext = Depends(exigir("fin_ver")),
) -> dict[str, Any]:
    where = where_and(
        {"field": "client.client_pk", "oper": OPER_EQ, "value": client_pk},
        {"field": "invoice_deleted", "oper": OPER_IS, "value": False},
    )
    resposta = await ctx.controllr.invoice_list(
        montar_corpo(where, start=start, limit=limit, sort="invoice_date_due", dir="DESC")
    )
    if resposta.status == 403:
        raise HTTPException(status_code=403, detail="Técnico sem liberação de ACL para o módulo financeiro.")
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível listar as faturas.", resposta))
    return {"success": True, "results": resposta.results, "total": resposta.total}


class ObservacaoPayload(BaseModel):
    client_pk: int
    contract_pk: int
    invoice_pk: int
    obs_text: str
    # Exatamente um dos dois ("Liberar Tipo" do painel).
    obs_release_date: str | None = None
    obs_period_dias: int | None = None


@router.post("/observacoes")
async def criar_observacao(
    payload: ObservacaoPayload, request: Request, ctx: AuthContext = Depends(exigir("fin_liberar"))
) -> dict[str, Any]:
    if payload.obs_release_date:
        campos_liberacao: dict[str, Any] = {"obs_release_type": 0, "obs_date_end": payload.obs_release_date}
    elif payload.obs_period_dias:
        campos_liberacao = {"obs_release_type": 1, "obs_period": payload.obs_period_dias}
    else:
        raise HTTPException(status_code=400, detail="Informe a data de liberação ou o período em dias.")

    corpo = montar_corpo(
        None,
        client_pk=payload.client_pk,
        contract_pk=payload.contract_pk,
        invoice_pk=payload.invoice_pk,
        # 0 = habilitado; qualquer outro valor = desabilitado.
        obs_status=0,
        obs_text=payload.obs_text,
        **campos_liberacao,
    )
    resposta = await ctx.controllr.observation_create(corpo)
    if resposta.status == 403:
        raise HTTPException(status_code=403, detail="Técnico sem liberação de ACL para o módulo financeiro.")
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível registrar a observação.", resposta))
    liberacao = (f"até {payload.obs_release_date}" if payload.obs_release_date
                 else f"{payload.obs_period_dias} dia(s)")
    registrar_auditoria(request, ctx.session, "financeiro.liberacao", {
        k: v for k, v in {
            "client_pk": payload.client_pk,
            "cliente": await contexto.nome_cliente(ctx, payload.client_pk),
            "fatura": payload.invoice_pk,
            "liberacao": liberacao,
            "observacao": payload.obs_text.strip()[:300],
        }.items() if v not in (None, "")
    })
    return {"success": True, "results": resposta.results}
