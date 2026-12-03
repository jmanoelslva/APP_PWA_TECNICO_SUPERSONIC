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


class ErroLeitura(Exception):
    """Leitura na OLT recusada; a mensagem vai para a tela."""

    def __init__(self, status: int, mensagem: str) -> None:
        super().__init__(mensagem)
        self.status = status


# Mensagens por status do coletor em /api/integracao/onu/atualizar.
_ERROS_LEITURA = {
    404: "O Coletor de OLTs não conhece esta ONU.",
    409: "Coleta desta OLT pausada ou fabricante não suportado.",
    502: "Sem resposta da OLT. Tente novamente.",
    504: "A OLT ainda está processando a leitura. Tente novamente em 1 minuto.",
}


async def _detalhe(resposta: aiohttp.ClientResponse) -> str:
    try:
        detalhe = (await resposta.json()).get("detail")
    except (aiohttp.ClientError, ValueError, AttributeError):
        return ""
    return detalhe.strip() if isinstance(detalhe, str) else ""


def mensagem_leitura(status: int, detalhe: str) -> str:
    """Texto do coletor quando explica a falha (ONU trocada, erro da OLT); senão a mensagem fixa."""
    if detalhe and (status == 502 or "não existe mais" in detalhe):
        texto = detalhe[0].upper() + detalhe[1:]
        return texto if texto.endswith(".") else texto + "."
    return _ERROS_LEITURA.get(status, "O Coletor de OLTs recusou a leitura.")


async def ler_agora(sn: str, horas: int) -> dict[str, Any]:
    """"Ler agora" do coletor: lê só esta ONU na OLT (espera até 90 s) e devolve a resposta crua."""
    return await _ler_na_olt("/api/integracao/onu/atualizar", {"sn": sn, "horas": horas}, 100)


async def ler_portas(sn: str) -> dict[str, Any]:
    """Portas LAN da ONU (um comando na OLT; offline devolve a última leitura)."""
    return await _ler_na_olt("/api/integracao/onu/portas", {"sn": sn}, 55)


async def _ler_na_olt(caminho: str, params: dict[str, Any], segundos: float) -> dict[str, Any]:
    if not configurado():
        raise ErroLeitura(400, "Coletor de OLTs não configurado.")
    try:
        timeout = aiohttp.ClientTimeout(total=segundos)
        async with aiohttp.ClientSession(timeout=timeout) as http:
            async with http.post(
                f"{COLETOR_URL}{caminho}",
                params=params,
                headers={"X-Servico-Token": COLETOR_SERVICO_TOKEN},
            ) as resposta:
                if resposta.status != 200:
                    raise ErroLeitura(resposta.status, mensagem_leitura(resposta.status, await _detalhe(resposta)))
                return await resposta.json()
    except (aiohttp.ClientError, TimeoutError, ValueError):
        raise ErroLeitura(504, _ERROS_LEITURA[504]) from None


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


# Fabricantes cujas portas LAN o coletor lê.
FABRICANTES_PORTAS = {"cdata", "datacom", "zte", "vsol"}


def portas_lan(portas: Any) -> list[dict[str, Any]] | None:
    """Portas LAN do coletor; linha sem tipo nem link (porta que a ONU não informa) sai."""
    if not isinstance(portas, list):
        return None
    return [
        {"porta": p.get("porta"), "tipo": p.get("tipo"), "velocidade_mbps": p.get("velocidade_mbps"),
         "duplex": p.get("duplex"), "link": p.get("link")}
        for p in portas
        if isinstance(p, dict) and (p.get("link") or p.get("tipo"))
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
        # Última queda registrada pela própria OLT (vale mesmo antes de o coletor ver a ONU).
        "ultima_queda": (
            {"em": onu.get("last_down"), "causa": onu.get("last_down_cause")}
            if (onu := dados.get("onu") or {}).get("last_down") or onu.get("last_down_cause")
            else None
        ),
        # Horários no relógio da OLT, sem fuso.
        "identificacao": {
            "online": onu.get("run_state") == "online",
            "last_down_cause": onu.get("last_down_cause"),
            "last_down": onu.get("last_down"),
            "last_up": onu.get("last_up"),
            "last_dying_gasp": onu.get("last_dying_gasp"),
            "online_seg": onu.get("online_seg"),
            "distancia_m": onu.get("distancia_m"),
            # Entradas/saídas guardadas pela OLT (ZTE: 10), mais recente primeiro.
            "historico_olt": [
                {"entrou": h.get("entrou"), "saiu": h.get("saiu"), "causa": h.get("causa")}
                for h in onu.get("historico_olt") or []
            ],
        },
        "portas_lan_suportadas": (dados.get("olt") or {}).get("fabricante") in FABRICANTES_PORTAS,
        "portas_lan": portas_lan((dados.get("onu") or {}).get("portas_eth")),
        "portas_lan_em": (dados.get("onu") or {}).get("portas_eth_em"),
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
            "tx": pon.get("tx") if isinstance(pon.get("tx"), (int, float)) else None,
        },
    }
