"""Coletor de OLTs: histórico de sinal, quedas e PON. A leitura atual é a do Controllr."""

from datetime import datetime
from typing import Any

import aiohttp

from .config import COLETOR_SERVICO_TOKEN, COLETOR_URL

# Pontos por série no celular (o coletor manda um a cada ~12 min).
MAX_PONTOS = 240


def configurado() -> bool:
    return bool(COLETOR_URL and COLETOR_SERVICO_TOKEN)


async def consultar_onu(sn: str, horas: int) -> dict[str, Any] | None:
    """Resposta crua de /api/integracao/onu; None se o coletor não conhece a ONU ou não respondeu."""
    if not configurado():
        return None
    try:
        timeout = aiohttp.ClientTimeout(total=10)
        async with aiohttp.ClientSession(timeout=timeout) as http:
            async with http.get(
                f"{COLETOR_URL}/api/integracao/onu",
                params={"sn": sn, "horas": horas},
                headers={"X-Servico-Token": COLETOR_SERVICO_TOKEN},
            ) as resposta:
                if resposta.status != 200:
                    return None
                return await resposta.json()
    except (aiohttp.ClientError, TimeoutError, ValueError):
        return None


def _instante(iso: str) -> float | None:
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return None


def reduzir(pontos: list[dict[str, Any]], campo: str, horas: int, maximo: int = MAX_PONTOS) -> list[list[Any]]:
    """[[iso, valor], ...] com até `maximo` pontos: média por fatia de tempo; fatia vazia some."""
    validos = [
        (t, float(p[campo]), p["coletado_em"])
        for p in pontos
        if isinstance(p.get(campo), (int, float)) and not isinstance(p.get(campo), bool)
        and (t := _instante(str(p.get("coletado_em") or ""))) is not None
    ]
    if len(validos) <= maximo:
        return [[iso, round(v, 2)] for _, v, iso in validos]
    largura = horas * 3600 / maximo
    inicio = validos[0][0]
    fatias: dict[int, list[tuple[float, str]]] = {}
    for t, v, iso in validos:
        fatias.setdefault(int((t - inicio) // largura), []).append((v, iso))
    return [
        [itens[0][1], round(sum(v for v, _ in itens) / len(itens), 2)]
        for _, itens in sorted(fatias.items())
    ]


def resumir(dados: dict[str, Any], horas: int) -> dict[str, Any]:
    """Só o que a tela usa: séries reduzidas, quedas e a PON."""
    sinais = dados.get("sinais") or {}
    pon = dados.get("pon") or {}
    return {
        "success": True,
        "olt": (dados.get("olt") or {}).get("nome"),
        "historico_desde": dados.get("historico_desde"),
        "ultima_queda_causa": (dados.get("onu") or {}).get("last_down_cause"),
        "onu": reduzir(sinais.get("onu") or [], "rx", horas),
        "olt_rx": reduzir(sinais.get("olt") or [], "rx_olt", horas),
        "quedas": [
            {
                "caiu_em": q.get("caiu_em"),
                "hora_estimada": bool(q.get("hora_estimada")),
                "motivo": q.get("motivo"),
                "codigos": [str(c) for c in q.get("codigos") or []],
                "voltou_em": q.get("voltou_em"),
                "duracao_s": q.get("duracao_s"),
            }
            for q in dados.get("quedas") or []
        ],
        "pon": {
            "porta": pon.get("porta"),
            "total": pon.get("total") or 0,
            "online": pon.get("online") or 0,
            "caidas_15min": pon.get("caidas_15min") or 0,
        },
    }
