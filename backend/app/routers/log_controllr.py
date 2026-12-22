"""Log do sistema Controllr ([ACL] Logs do painel), geral ou de um cliente. Só o admin (ADMIN_USUARIOS)."""

from datetime import date
from typing import Any, Literal
from urllib.parse import parse_qsl

from fastapi import APIRouter, Depends, HTTPException, Query

from .. import permissoes
from ..deps import AuthContext, get_auth_context
from ..http_errors import detalhe_erro
from ..log_codigos import NOMES
from ..where import OPER_EQ, OPER_GTE, OPER_ILIKE, OPER_LTE, corpo, where_and

router = APIRouter(prefix="/log-controllr", tags=["log-controllr"])

# Começo da URL gravada no log.
AREAS: dict[str, tuple[str, ...]] = {
    "acesso": ("web_authd/", "web_auth/"),
    "cliente": ("controllrctl/client", "controllrctl/addresses", "controllrctl/phone"),
    "contrato": ("controllrctl/contract",),
    "financeiro": ("invoice_ctl/",),
    "conexao": ("aaa_ctl/",),
    "onu": ("fiber_ctl/",),
    "suporte": ("support_ctl/",),
}
Area = Literal["acesso", "cliente", "contrato", "financeiro", "conexao", "onu", "suporte"]
ORIGENS = {"sistema": 0, "usuario": 1}


def _admin(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
    if not permissoes.eh_admin(ctx.session.username):
        raise HTTPException(403, "Só o admin abre o log do Controllr.")
    return ctx


def campos_do_corpo(texto: Any) -> list[dict[str, str]]:
    """Corpo da requisição em campos, sem os vazios. Senhas aparecem como gravadas (decisão do admin, 22/12/2026)."""
    bruto = str(texto or "").strip()
    if not bruto:
        return []
    if "=" not in bruto or bruto[0] in "{[":
        return [{"nome": "corpo", "valor": bruto}]
    return [{"nome": nome, "valor": valor} for nome, valor in parse_qsl(bruto) if valor.strip()]


def _evento(linha: dict[str, Any]) -> dict[str, Any]:
    codigo = linha.get("log_code")
    # Só o caminho, sem a query string.
    url = str(linha.get("log_url") or "").split("?", 1)[0]
    return {
        "pk": linha.get("log_pk"),
        "quando": linha.get("log_date"),
        "falha": linha.get("log_type") == 2,
        "sistema": linha.get("log_svc") == ORIGENS["sistema"],
        "codigo": codigo,
        "acao": NOMES.get(codigo) or url or f"Código {codigo}",
        "url": url,
        "item": linha.get("log_item") or None,
        "ref": linha.get("log_ref") or None,
        "usuario": linha.get("user_username") or None,
        "ip": linha.get("user_ip") or None,
        "client_pk": linha.get("client_pk") or None,
        "campos": campos_do_corpo(linha.get("log_body")),
    }


def _contendo(campo: str, texto: str) -> dict[str, Any]:
    return {"field": campo, "oper": OPER_ILIKE, "value": f"%{texto}%"}


def _ou(condicoes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grupo: list[dict[str, Any]] = []
    for condicao in condicoes:
        if grupo:
            grupo.append({"field": "OR"})
        grupo.append(condicao)
    return grupo


@router.get("")
async def listar(
    client_pk: int | None = Query(default=None, ge=1),
    de: date | None = None,
    ate: date | None = None,
    usuario: str | None = Query(default=None, max_length=64),
    busca: str | None = Query(default=None, max_length=80),
    area: Area | None = None,
    origem: Literal["sistema", "usuario"] | None = None,
    inicio: int = Query(default=0, ge=0),
    limite: int = Query(default=50, ge=1, le=200),
    ctx: AuthContext = Depends(_admin),
) -> dict[str, Any]:
    # O log tem mais de 1 milhão de linhas: o geral exige data; o do cliente, não.
    if client_pk is None and de is None:
        de = date.today()
    condicoes: list[Any] = []
    if de:
        condicoes.append({"field": "log_date", "oper": OPER_GTE, "value": f"{de} 00:00:00"})
    if ate:
        condicoes.append({"field": "log_date", "oper": OPER_LTE, "value": f"{ate} 23:59:59"})
    if client_pk is not None:
        condicoes.append({"field": "client_pk", "oper": OPER_EQ, "value": client_pk})
    if usuario and usuario.strip():
        condicoes.append(_contendo("user_username", usuario.strip()))
    if origem:
        condicoes.append({"field": "log_svc", "oper": OPER_EQ, "value": ORIGENS[origem]})
    if area:
        condicoes.append(_ou([{"field": "log_url", "oper": OPER_ILIKE, "value": f"{p}%"} for p in AREAS[area]]))
    if busca and busca.strip():
        texto = busca.strip()
        condicoes.append(_ou([_contendo(c, texto) for c in ("log_ref", "log_url", "log_body")]))

    resposta = await ctx.controllr.call_api_post(
        "/web_auth/acl_log/list",
        corpo(where_and(*condicoes), page=inicio // limite + 1, start=inicio, limit=limite, sort="log_pk", dir="DESC"),
    )
    if not resposta.success:
        raise HTTPException(502, detalhe_erro("Não foi possível ler o log do Controllr.", resposta))
    linhas = resposta.results
    # Se o Controllr ignorar o filtro, não mostra log de outro cliente.
    if client_pk is not None:
        linhas = [linha for linha in linhas if linha.get("client_pk") == client_pk]
    return {
        "eventos": [_evento(linha) for linha in linhas],
        "total": resposta.total,
        "mais": inicio + len(resposta.results) < resposta.total and bool(resposta.results),
    }
