"""Leitura diária do sinal de todas as conexões (Controllr) e das quedas (Coletor), e a tendência por CTO."""

import asyncio
import logging
import time
from collections import defaultdict
from datetime import date, datetime, timedelta
from statistics import median
from typing import Any

from . import campo_db, coletor
from .brbyteapi.controllr import AsyncControllr
from .brbyteapi.controllr.login import ControllrLogin
from .config import CONTROLLR_CONSULTA_SENHA, CONTROLLR_CONSULTA_USUARIO, CONTROLLR_URL
from .deps import encerrar_sessao_controllr
from .where import OPER_IN, corpo, where_and

logger = logging.getLogger(__name__)

HORA = 5
_NOVA_TENTATIVA_S = 1800
_GUARDAR_DIAS = 120
_POR_PAGINA = 1000
_MAX_PAGINAS = 20
# Consultas simultâneas ao Coletor.
_PARALELO = 3
_DIAS_QUEDAS = 7
_DIAS_COLETOR = 30

# Tendência: piora mínima, em dB, da conexão e da CTO.
PIORA_CLIENTE_DB = 2.5
PIORA_CTO_DB = 2.0
PARTE_DA_CTO = 0.6
MINIMO_CLIENTES_CTO = 3
MINIMO_DIAS = 4


def configurado() -> bool:
    return bool(CONTROLLR_CONSULTA_USUARIO and CONTROLLR_CONSULTA_SENHA)


def _sinal(valor: Any) -> float | None:
    """0 dBm é ONU sem leitura."""
    if not isinstance(valor, (int, float)) or isinstance(valor, bool) or not -60 < valor < 0:
        return None
    return round(float(valor), 2)


def _chave(usuario: Any) -> str:
    return str(usuario or "").strip().lower()


async def _paginas(controllr: AsyncControllr, caminho: str, where: str | None, ordem: str) -> list[dict[str, Any]]:
    itens: list[dict[str, Any]] = []
    for pagina in range(_MAX_PAGINAS):
        resposta = await controllr.call_api_post(
            caminho, corpo(where, start=pagina * _POR_PAGINA, limit=_POR_PAGINA, sort=ordem, dir="ASC"))
        if not resposta.success:
            raise RuntimeError(f"{caminho} recusado")
        itens.extend(resposta.results)
        if len(resposta.results) < _POR_PAGINA:
            break
    return itens


def juntar(cpes: list[dict[str, Any]], onus: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Conexão com a ONU dela pelo PPPoE. PPPoE em duas ONUs: vale a que tem sinal."""
    por_usuario: dict[str, dict[str, Any]] = {}
    for onu in onus:
        usuario = _chave(onu.get("onu_wancfg_pppoe_username")) or _chave(onu.get("cpe_username"))
        if usuario and (usuario not in por_usuario or _sinal(onu.get("onu_omddm_rx_power")) is not None):
            por_usuario[usuario] = onu
    saida = []
    for cpe in cpes:
        if cpe.get("cpe_pk") is None:
            continue
        onu = por_usuario.get(_chave(cpe.get("cpe_username"))) or {}
        # ONU fora do ar guarda o último sinal: não é leitura de hoje.
        no_ar = str(onu.get("onu_state") or "").lower() in ("online", "up")
        saida.append({
            "cpe_pk": cpe["cpe_pk"], "client_pk": cpe.get("client_pk"), "cliente": cpe.get("client_complete_name"),
            "pppoe": cpe.get("cpe_username"), "sn": str(onu.get("onu_serial") or "").strip().upper() or None,
            "dp_pk": cpe.get("dp_pk") or None, "dp_nome": cpe.get("dp_name") or None, "porta": cpe.get("cpe_dp_port") or None,
            "rx": _sinal(onu.get("onu_omddm_rx_power")) if no_ar else None,
        })
    return saida


def gravar(dia: str, conexoes: list[dict[str, Any]], do_coletor: dict[int, dict[str, Any]]) -> None:
    limite = (date.fromisoformat(dia) - timedelta(days=_GUARDAR_DIAS)).isoformat()
    with campo_db.conexao() as db:
        db.executemany(
            "INSERT OR REPLACE INTO conexoes (cpe_pk, client_pk, cliente, pppoe, sn, dp_pk, dp_nome, porta, visto_em) "
            "VALUES (:cpe_pk, :client_pk, :cliente, :pppoe, :sn, :dp_pk, :dp_nome, :porta, :visto_em)",
            [{**c, "visto_em": dia} for c in conexoes])
        # Cancelada: sai da lista de conexões.
        db.execute("DELETE FROM conexoes WHERE visto_em < ?", (dia,))
        # Dias anteriores pelo Coletor não trocam leitura já gravada.
        db.executemany("INSERT OR IGNORE INTO sinais (dia, cpe_pk, rx) VALUES (?, ?, ?)",
                       [(d, pk, rx) for pk, dados in do_coletor.items() for d, rx in dados["dias"].items() if d < dia])
        db.executemany("INSERT OR REPLACE INTO sinais (dia, cpe_pk, rx, quedas) VALUES (?, ?, ?, ?)",
                       [(dia, c["cpe_pk"], c["rx"], (do_coletor.get(c["cpe_pk"]) or {}).get("quedas")) for c in conexoes])
        db.execute("DELETE FROM sinais WHERE dia < ?", (limite,))


def resumo_coletor(dados: dict[str, Any], agora: float) -> dict[str, Any]:
    """Média do sinal por dia e quedas dos últimos 7 dias."""
    por_dia: dict[str, list[float]] = defaultdict(list)
    for ponto in (dados.get("sinais") or {}).get("onu") or []:
        instante, rx = coletor._instante(str(ponto.get("coletado_em") or "")), _sinal(ponto.get("rx"))
        if instante is not None and rx is not None:
            por_dia[time.strftime("%Y-%m-%d", time.localtime(instante))].append(rx)
    quedas = sum(
        1 for q in dados.get("quedas") or []
        if (coletor._instante(str(q.get("caiu_em") or "")) or 0) >= agora - _DIAS_QUEDAS * 86_400)
    return {"dias": {d: round(sum(v) / len(v), 2) for d, v in por_dia.items()}, "quedas": quedas}


async def _do_coletor(conexoes: list[dict[str, Any]], dias: int) -> dict[int, dict[str, Any]]:
    if not coletor.configurado():
        return {}
    limite, saida = asyncio.Semaphore(_PARALELO), {}

    async def um(c: dict[str, Any]) -> None:
        async with limite:
            dados = await coletor.consultar_onu(c["sn"], dias * 24)
            if dados:
                saida[c["cpe_pk"]] = resumo_coletor(dados, time.time())

    await asyncio.gather(*(um(c) for c in conexoes if c["sn"]))
    return saida


async def coletar(dia: str | None = None) -> int:
    """Lê tudo com o usuário de consulta e grava o dia. Devolve quantas conexões têm sinal."""
    dia = dia or date.today().isoformat()
    login = await ControllrLogin.login(CONTROLLR_URL, CONTROLLR_CONSULTA_USUARIO, CONTROLLR_CONSULTA_SENHA)
    if not login.success or not login.cookie_header:
        raise RuntimeError("login do usuário de consulta recusado")
    try:
        controllr = AsyncControllr(cookie=login.cookie_header, server_url=CONTROLLR_URL)
        # Ativo, em observação e bloqueado: ainda têm fibra na CTO.
        ativos = where_and({"field": "contract_status", "oper": OPER_IN, "value": [1, 2, 3, 4]})
        cpes = await _paginas(controllr, "/aaa_ctl/cpe/list", ativos, "cpe_pk")
        onus = await _paginas(controllr, "/fiber_ctl/onu/list", None, "onu_pk") if cpes else []
    finally:
        await encerrar_sessao_controllr(CONTROLLR_CONSULTA_USUARIO, login.cookie_header)
    conexoes = juntar(cpes, onus)
    if not conexoes:
        raise RuntimeError("nenhuma conexão lida")
    primeira = campo_db.linha("SELECT 1 FROM sinais LIMIT 1") is None
    extra = await _do_coletor(conexoes, _DIAS_COLETOR if primeira else _DIAS_QUEDAS)
    await asyncio.to_thread(gravar, dia, conexoes, extra)
    return sum(1 for c in conexoes if c["rx"] is not None)


def _ate_a_proxima(agora: datetime, lido_hoje: bool) -> float:
    alvo = agora.replace(hour=HORA, minute=0, second=0, microsecond=0)
    if agora >= alvo and not lido_hoje:
        return 60
    return ((alvo if agora < alvo else alvo + timedelta(days=1)) - agora).total_seconds()


async def rodar() -> None:
    """Laço da leitura diária, até o serviço parar."""
    logger.info("Leitura diária do sinal ligada: às %sh", HORA)
    while True:
        hoje = date.today().isoformat()
        lido = await asyncio.to_thread(campo_db.linha, "SELECT 1 FROM conexoes WHERE visto_em = ? LIMIT 1", hoje)
        await asyncio.sleep(_ate_a_proxima(datetime.now(), lido is not None))
        try:
            logger.info("Leitura diária do sinal: %s conexões com sinal", await coletar())
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Leitura diária do sinal falhou; nova tentativa em %s min", _NOVA_TENTATIVA_S // 60)
            await asyncio.sleep(_NOVA_TENTATIVA_S)


# ------------------------------------------------------------------ tendência


def _variacao(pontos: list[tuple[str, float]]) -> dict[str, Any] | None:
    """De (3 primeiras leituras) para (3 últimas), pela mediana; None com poucos dias."""
    if len(pontos) < MINIMO_DIAS:
        return None
    n = min(3, len(pontos) // 2)
    de, para = median(v for _, v in pontos[:n]), median(v for _, v in pontos[-n:])
    return {"de": round(de, 1), "para": round(para, 1), "db": round(para - de, 1)}


def _reduzir(pontos: list[tuple[str, float]], maximo: int = 12) -> list[float]:
    passo = max(1, len(pontos) / maximo)
    return [pontos[int(i * passo)][1] for i in range(min(maximo, len(pontos)) - 1)] + [pontos[-1][1]] if pontos else []


def tendencia(dias: int, hoje: str | None = None) -> dict[str, Any]:
    """CTOs em que a maioria piorou e, fora delas, as conexões que pioraram sozinhas."""
    inicio = (date.fromisoformat(hoje or date.today().isoformat()) - timedelta(days=dias)).isoformat()
    conexoes = {c["cpe_pk"]: c for c in campo_db.linhas("SELECT * FROM conexoes WHERE dp_pk IS NOT NULL")}
    series: dict[int, list[tuple[str, float]]] = defaultdict(list)
    for s in campo_db.linhas("SELECT dia, cpe_pk, rx FROM sinais WHERE dia >= ? AND rx IS NOT NULL ORDER BY dia", inicio):
        if s["cpe_pk"] in conexoes:
            series[s["cpe_pk"]].append((s["dia"], s["rx"]))
    por_cto: dict[int, list[tuple[dict[str, Any], dict[str, Any]]]] = defaultdict(list)
    for pk, pontos in series.items():
        if variacao := _variacao(pontos):
            por_cto[conexoes[pk]["dp_pk"]].append((conexoes[pk], variacao))

    ctos, clientes = [], []
    for dp_pk, itens in por_cto.items():
        piores = [(c, v) for c, v in itens if v["db"] <= -PIORA_CTO_DB]
        nome = itens[0][0]["dp_nome"]
        if len(piores) >= MINIMO_CLIENTES_CTO and len(piores) >= len(itens) * PARTE_DA_CTO:
            por_dia: dict[str, list[float]] = defaultdict(list)
            for c, _ in piores:
                for dia, rx in series[c["cpe_pk"]]:
                    por_dia[dia].append(rx)
            pontos = [(d, round(median(v), 1)) for d, v in sorted(por_dia.items())]
            de, para = median(v["de"] for _, v in piores), median(v["para"] for _, v in piores)
            ctos.append({"dp_pk": dp_pk, "nome": nome, "piores": len(piores), "total": len(itens), "de": round(de, 1),
                         "para": round(para, 1), "db": round(para - de, 1), "pontos": _reduzir(pontos)})
            continue
        for c, v in piores:
            if v["db"] <= -PIORA_CLIENTE_DB:
                clientes.append({"dp_pk": dp_pk, "nome": nome, "cpe_pk": c["cpe_pk"], "client_pk": c["client_pk"],
                                 "cliente": c["cliente"], "porta": c["porta"], **v, "pontos": _reduzir(series[c["cpe_pk"]])})
    desde = campo_db.linha("SELECT MIN(dia) AS dia FROM sinais WHERE rx IS NOT NULL")
    return {"ctos": sorted(ctos, key=lambda i: i["db"]), "clientes": sorted(clientes, key=lambda i: i["db"]),
            "desde": (desde or {}).get("dia")}


def clientes_da_cto(dp_pk: int) -> list[dict[str, Any]]:
    """Conexões da CTO com o sinal em 30 dias e as quedas da semana, da pior para a melhor."""
    inicio = (date.today() - timedelta(days=30)).isoformat()
    series: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for s in campo_db.linhas("SELECT s.dia, s.cpe_pk, s.rx, s.quedas FROM sinais s JOIN conexoes c ON c.cpe_pk = s.cpe_pk "
                             "WHERE c.dp_pk = ? AND s.dia >= ? ORDER BY s.dia", dp_pk, inicio):
        series[s["cpe_pk"]].append(s)
    saida = []
    for c in campo_db.linhas("SELECT cpe_pk, cliente, porta FROM conexoes WHERE dp_pk = ?", dp_pk):
        pontos = [(s["dia"], s["rx"]) for s in series[c["cpe_pk"]] if s["rx"] is not None]
        variacao = _variacao(pontos) or {"de": None, "para": pontos[-1][1] if pontos else None, "db": None}
        quedas = next((s["quedas"] for s in reversed(series[c["cpe_pk"]]) if s["quedas"] is not None), None)
        saida.append({**c, **variacao, "quedas": quedas})
    return sorted(saida, key=lambda c: (c["para"] is None, c["para"] or 0))


# Preventiva "Muitas quedas": clientes da mesma CTO com quedas demais na semana.
QUEDAS_NA_SEMANA = 5
MINIMO_CLIENTES_QUEDAS = 3


def ctos_com_quedas() -> list[dict[str, Any]]:
    ultimo = campo_db.linha("SELECT MAX(dia) AS dia FROM sinais WHERE quedas IS NOT NULL")
    if not ultimo or not ultimo["dia"]:
        return []
    return campo_db.linhas(
        "SELECT c.dp_pk, c.dp_nome AS nome, COUNT(*) AS clientes, MIN(s.quedas) AS quedas FROM sinais s "
        "JOIN conexoes c ON c.cpe_pk = s.cpe_pk WHERE s.dia = ? AND s.quedas >= ? AND c.dp_pk IS NOT NULL "
        "GROUP BY c.dp_pk HAVING COUNT(*) >= ? ORDER BY COUNT(*) DESC, MIN(s.quedas) DESC",
        ultimo["dia"], QUEDAS_NA_SEMANA, MINIMO_CLIENTES_QUEDAS)
