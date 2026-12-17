"""Contexto da auditoria lido no Controllr (cliente, estado anterior), nunca o que o app manda.
Falha de leitura não bloqueia a ação."""

import logging
from typing import Any

from fastapi import HTTPException

from .deps import AuthContext
from .where import corpo, where_eq

logger = logging.getLogger(__name__)


def _mesmo(valor: Any, esperado: int) -> bool:
    try:
        return int(valor) == esperado
    except (TypeError, ValueError):
        return False


async def _linha(ctx: AuthContext, caminho: str, campo_where: str, campo_pk: str, pk: int, **extra: Any) -> dict[str, Any] | None:
    try:
        resposta = await ctx.controllr.call_api_post(caminho, corpo(where_eq(campo_where, pk), **extra))
        if resposta.success:
            return next((r for r in resposta.results if _mesmo(r.get(campo_pk), pk)), None)
    except Exception:
        logger.exception("Auditoria: não foi possível ler %s=%s em %s", campo_pk, pk, caminho)
    return None


async def nome_cliente(ctx: AuthContext, client_pk: int | None) -> str | None:
    if not client_pk:
        return None
    linha = await _linha(ctx, "/controllrctl/client/list", "client.client_pk", "client_pk", client_pk,
                         action="list", start=0, limit=5)
    return (linha or {}).get("client_complete_name") or None


async def cliente_da_os(ctx: AuthContext, ticket_pk: int, op_os_pk: int | None = None) -> dict[str, Any]:
    """Cliente do chamado, lido antes da etapa. OS de outro chamado: 400 (a auditoria gravaria o chamado errado).
    Falha de leitura não bloqueia."""
    alvo, _ = await os_do_chamado(ctx, ticket_pk, op_os_pk)
    return alvo


async def os_do_chamado(ctx: AuthContext, ticket_pk: int, op_os_pk: int | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    """(cliente e tipo de serviço para o alvo, linha da OS no Controllr ou {})."""
    try:
        resposta = await ctx.controllr.call_api_post(
            "/support_ctl/os/list", corpo(where_eq("ticket_pk", ticket_pk), start=0, limit=50))
    except Exception:
        logger.exception("Auditoria: não foi possível ler as OS do chamado %s", ticket_pk)
        return {}, {}
    linhas = [r for r in resposta.results if _mesmo(r.get("ticket_pk"), ticket_pk)] if resposta.success else []
    oss = [r for r in linhas if r.get("op_pk") is not None]
    if op_os_pk is not None and oss and not any(_mesmo(r.get("op_pk"), op_os_pk) for r in oss):
        raise HTTPException(status_code=400, detail="Esta OS não pertence a este chamado. Atualize a tela.")
    linha = linhas[0] if linhas else {}
    da_os = next((r for r in oss if _mesmo(r.get("op_pk"), op_os_pk)), {}) if op_os_pk is not None else {}
    alvo = {"cliente": linha.get("client_complete_name"), "client_pk": linha.get("client_pk"),
            "servico": str(da_os.get("task_name") or "").strip()}
    return {k: v for k, v in alvo.items() if v not in (None, "")}, da_os


async def endereco(ctx: AuthContext, address_pk: int) -> dict[str, Any] | None:
    return await _linha(ctx, "/controllrctl/addresses/list", "addresses.address_pk", "address_pk", address_pk,
                        action="list", start=0)


async def telefone(ctx: AuthContext, phone_pk: int) -> dict[str, Any] | None:
    return await _linha(ctx, "/controllrctl/phone/list", "client_phone.phone_pk", "phone_pk", phone_pk)


async def cpe(ctx: AuthContext, cpe_pk: int) -> dict[str, Any] | None:
    """Conexão com CTO (dp_name), porta, observação, cliente e PPPoE."""
    return await _linha(ctx, "/aaa_ctl/cpe/list", "cpe_pk", "cpe_pk", cpe_pk, limit=20)


# ------------------------------------------------------------------ texto


def texto_endereco(e: dict[str, Any] | None) -> str | None:
    """"Rua X, 12 - Centro, Teresina/PI" a partir dos campos do Controllr."""
    if not e:
        return None
    rua = ", ".join(str(v) for v in (e.get("address"), e.get("address_number")) if v not in (None, ""))
    cidade = "/".join(str(v) for v in (e.get("address_province"), e.get("address_state")) if v not in (None, ""))
    partes = [p for p in (rua, e.get("address_neighborhood"), cidade) if p not in (None, "")]
    return " - ".join(str(p) for p in partes) or None


def texto_telefone(t: dict[str, Any] | None) -> str | None:
    if not t or not t.get("phone_number"):
        return None
    rotulo = t.get("phone_identification")
    return f"{rotulo}: {t['phone_number']}" if rotulo else str(t["phone_number"])


# Campos do endereço que aparecem como "antes → depois" na auditoria.
CAMPOS_ENDERECO = {
    "address": "Logradouro",
    "address_number": "Número",
    "address_neighborhood": "Bairro",
    "address_zipcode": "CEP",
    "address_province": "Cidade",
    "address_state": "UF",
    "address_completation": "Complemento",
    "address_identification": "Identificação",
}


def _igual(a: Any, b: Any) -> bool:
    return str(a if a is not None else "").strip() == str(b if b is not None else "").strip()


def alteracoes(antes: dict[str, Any] | None, depois: dict[str, Any], campos: dict[str, str]) -> list[dict[str, Any]]:
    """Campos que mudaram, no formato da tela de auditoria. Sem "antes", vazio."""
    if not antes:
        return []
    lista = []
    for campo, rotulo in campos.items():
        if campo not in depois or depois[campo] is None:
            continue
        if _igual(antes.get(campo), depois[campo]):
            continue
        item = {"rotulo": rotulo, "depois": depois[campo]}
        if antes.get(campo) not in (None, ""):
            item["antes"] = antes[campo]
        lista.append(item)
    return lista


def coordenada(lat: Any, lon: Any) -> tuple[float, float] | None:
    """(lat, lng) válida do Controllr; 0,0 e vazio contam como sem coordenada."""
    try:
        la, lo = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    if (la == 0 and lo == 0) or not (-90 <= la <= 90 and -180 <= lo <= 180):
        return None
    return la, lo


def localizacao(lat: Any, lon: Any) -> str | None:
    return f"{lat}, {lon}" if lat not in (None, "") and lon not in (None, "") else None
