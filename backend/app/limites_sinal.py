"""Limite de sinal crítico da ONU: o configurado no Coletor de OLTs; sem ele, o RX mínimo do plano no Controllr;
sem os dois, PADRAO_CRITICO. Em cache por 10 min."""

import logging
import time
from typing import Any

import aiohttp

from . import coletor
from .config import COLETOR_SERVICO_TOKEN, COLETOR_URL
from .where import corpo, where_eq

logger = logging.getLogger(__name__)

PADRAO_CRITICO = -25.0
# Faixa boa da ONU no app (formatacao.SINAL_BOM_ONU): o crítico tem de ficar abaixo dela.
SINAL_BOM = -22
_VALIDADE_S = 600
_coletor: tuple[float, float | None] | None = None
_planos: dict[int, tuple[float, float | None]] = {}


def _valido(valor: Any) -> float | None:
    """dBm plausível para limite crítico de ONU: de -40 até abaixo da faixa boa (-22), como no app."""
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        return None
    return float(valor) if -40 <= valor < SINAL_BOM else None


async def do_coletor() -> float | None:
    global _coletor
    if _coletor and time.monotonic() - _coletor[0] < _VALIDADE_S:
        return _coletor[1]
    valor = None
    if coletor.configurado():
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=5)) as http:
                async with http.get(f"{COLETOR_URL}/api/integracao/limites",
                                    headers={"X-Servico-Token": COLETOR_SERVICO_TOKEN}) as resposta:
                    if resposta.status == 200:
                        valor = _valido((await resposta.json()).get("rx_onu_critico"))
        except (aiohttp.ClientError, TimeoutError, ValueError, AttributeError):
            valor = None
    _coletor = (time.monotonic(), valor)
    return valor


async def do_plano(ctx: Any, plan_pk: Any) -> float | None:
    try:
        pk = int(plan_pk)
    except (TypeError, ValueError):
        return None
    guardado = _planos.get(pk)
    if guardado and time.monotonic() - guardado[0] < _VALIDADE_S:
        return guardado[1]
    valor = None
    try:
        resposta = await ctx.controllr.plan_list(corpo(where_eq("plan_pk", pk), limit=50))
        if resposta.success:
            linha = next((r for r in resposta.results if str(r.get("plan_pk")) == str(pk)), None)
            valor = _valido((linha or {}).get("plan_rx_min"))
    except Exception:  # noqa: BLE001 — limite é complemento
        logger.exception("Limite de sinal: não foi possível ler o plano %s", pk)
    _planos[pk] = (time.monotonic(), valor)
    return valor


async def critico(ctx: Any = None, plan_pk: Any = None) -> tuple[float, str]:
    """(limite em dBm, origem: "coletor", "controllr" ou "padrao")."""
    valor = await do_coletor()
    if valor is not None:
        return valor, "coletor"
    if ctx is not None and plan_pk:
        valor = await do_plano(ctx, plan_pk)
        if valor is not None:
            return valor, "controllr"
    return PADRAO_CRITICO, "padrao"
