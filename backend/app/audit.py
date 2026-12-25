"""Auditoria própria: técnico, IP real e ação, em JSON Lines (o Controllr só vê o IP do servidor)."""

import ipaddress
import json
import math
import re
import threading
import unicodedata
import time
from pathlib import Path
from typing import Any

from fastapi import Request

from .config import AUDIT_LOG_PATH, AUDITORIA_RETENCAO_MESES
from .sessions import TechnicianSession


def _ip_valido(valor: str | None) -> str | None:
    if not valor:
        return None
    valor = valor.strip()
    try:
        ipaddress.ip_address(valor)
    except ValueError:
        return None  # vazio, "(null)", "unknown"...
    return valor


def obter_ip_origem(request: Request) -> str:
    """IP real: X-Real-IP do proxy, senão o último do X-Forwarded-For, senão o da conexão. CF-Connecting-IP não é
    confiável."""
    real = _ip_valido(request.headers.get("x-real-ip"))
    if real:
        return real
    encaminhado = (request.headers.get("x-forwarded-for") or "").split(",")
    ultimo = _ip_valido(encaminhado[-1]) if encaminhado else None
    if ultimo:
        return ultimo
    return request.client.host if request.client else "desconhecido"


# ------------------------------------------------------------------ gravação

# Um arquivo por mês; os anteriores a AUDITORIA_RETENCAO_MESES são apagados na virada.
_lock = threading.Lock()
_ultimo_mes_limpo: str | None = None


def _pasta() -> Path:
    return Path(AUDIT_LOG_PATH).parent


def _arquivo_do_mes(mes: str) -> Path:
    return _pasta() / f"{Path(AUDIT_LOG_PATH).stem}-{mes}.jsonl"


def _mes_do_arquivo(arq: Path) -> str | None:
    """"auditoria-2026-10.jsonl" → "2026-10"; o arquivo único antigo → None."""
    partes = arq.stem.rsplit("-", 2)
    return "-".join(partes[-2:]) if len(partes) == 3 else None


def _limpar_antigos(mes_atual: str) -> None:
    ano, mes = map(int, mes_atual.split("-"))
    total = ano * 12 + (mes - 1) - AUDITORIA_RETENCAO_MESES
    limite = f"{total // 12:04d}-{total % 12 + 1:02d}"
    for arq in _pasta().glob(f"{Path(AUDIT_LOG_PATH).stem}-*.jsonl"):
        mes_arq = _mes_do_arquivo(arq)
        if mes_arq and mes_arq < limite:
            arq.unlink(missing_ok=True)


# Ações de campo gravam a localização do cabeçalho X-Localizacao ("lat;lng;precisão_m;idade_s").
PREFIXOS_ACAO_CAMPO = ("os.", "cpe.", "onu.", "endereco.", "cto.", "campo.")
# Motivo enviado pelo app quando a ação sai sem local (X-Localizacao-Motivo).
MOTIVOS_SEM_LOCAL = {"negada", "nao-permitida", "gps-indisponivel", "gps-sem-sinal", "sem-leitura", "sem-suporte"}


def ler_localizacao(request: Request) -> dict[str, Any] | None:
    """Localização do cabeçalho X-Localizacao, ou None se ausente/inválida."""
    bruto = (request.headers.get("x-localizacao") or "").strip()
    partes = bruto.split(";")
    if len(partes) != 4 or len(bruto) > 80:
        return None
    try:
        lat, lng, precisao = float(partes[0]), float(partes[1]), float(partes[2])
        idade = int(partes[3])
    except ValueError:
        return None
    if not (-90 <= lat <= 90 and -180 <= lng <= 180 and 0 <= precisao <= 100_000 and 0 <= idade <= 86_400):
        return None
    return {"lat": round(lat, 6), "lng": round(lng, 6), "precisao_m": round(precisao), "idade_s": idade}


def distancia_m(lat1: float, lng1: float, lat2: float, lng2: float) -> int:
    """Distância em metros (haversine)."""
    f1, f2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((f2 - f1) / 2) ** 2 + math.cos(f1) * math.cos(f2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return round(2 * 6_371_000 * math.asin(math.sqrt(a)))


_VERSAO_APP = re.compile(r"^[0-9A-Za-z.\-]{1,20}$")


def ler_app(request: Request) -> dict[str, str]:
    """Versão e modo do app (cabeçalho X-App "1.45.0;instalado") e resumo do aparelho pelo User-Agent."""
    info: dict[str, str] = {}
    versao, _, modo = (request.headers.get("x-app") or "").partition(";")
    if _VERSAO_APP.match(versao.strip()):
        info["app"] = versao.strip()
        if modo.strip() in ("instalado", "navegador"):
            info["app_modo"] = modo.strip()
    ua = request.headers.get("user-agent") or ""
    # Modelo e versão reais do Android (Client Hints, cabeçalho X-Aparelho); o User-Agent diz sempre "Android 10".
    modelo, _, versao = (request.headers.get("x-aparelho") or "").partition(";")
    modelo, versao = modelo.strip(), versao.strip()
    if (modelo or versao) and _MODELO.match(modelo or "x") and (not versao or versao.isdigit()):
        aparelho = " · ".join(p for p in (modelo, f"Android {versao}" if versao else None, navegador_do_ua(ua)) if p)
    else:
        aparelho = resumo_aparelho(ua)
    if aparelho:
        info["aparelho"] = aparelho
    return info


_MODELO = re.compile(r"^[\w .()\-]{1,40}$")
_NAVEGADORES = ((r"SamsungBrowser/(\d+)", "Samsung Internet"), (r"Edg[A-Z]?/(\d+)", "Edge"), (r"OPR/(\d+)", "Opera"),
                (r"Firefox/(\d+)", "Firefox"), (r"FxiOS/(\d+)", "Firefox"), (r"CriOS/(\d+)", "Chrome"),
                (r"Chrome/(\d+)", "Chrome"), (r"Version/(\d+).*Safari", "Safari"))


def navegador_do_ua(ua: str) -> str | None:
    for padrao, nome in _NAVEGADORES:
        if m := re.search(padrao, ua):
            return f"{nome} {m.group(1)}"
    return None


def resumo_aparelho(ua: str) -> str | None:
    """"Android 14 · Chrome 131", "iPhone · iOS 17.2 · Safari", "Windows · Edge 131"."""
    if not ua:
        return None
    sistema = None
    if m := re.search(r"Android (\d+(?:\.\d+)?)", ua):
        sistema = f"Android {m.group(1)}"
    elif m := re.search(r"(iPhone|iPad).*? OS (\d+(?:_\d+)?)", ua):
        sistema = f"{m.group(1)} · iOS {m.group(2).replace('_', '.')}"
    elif "Windows" in ua:
        sistema = "Windows"
    elif "Macintosh" in ua:
        sistema = "Mac"
    elif "Linux" in ua:
        sistema = "Linux"
    navegador = navegador_do_ua(ua)
    partes = [p for p in (sistema, navegador) if p]
    return " · ".join(partes)[:60] if partes else None


def registrar_auditoria(
    request: Request,
    session: TechnicianSession,
    acao: str,
    alvo: dict[str, Any] | None = None,
    referencia: tuple[float, float] | None = None,
) -> None:
    """`referencia`: coordenada do cliente; com local, grava a distância do técnico até ela."""
    global _ultimo_mes_limpo
    evento = {
        "quando": time.strftime("%Y-%m-%d %H:%M:%S"),
        "tecnico": session.username,
        "ip": obter_ip_origem(request),
        "acao": acao,
        "alvo": alvo or {},
        **ler_app(request),
    }
    if acao.startswith(PREFIXOS_ACAO_CAMPO):
        evento["local"] = ler_localizacao(request)
        motivo = (request.headers.get("x-localizacao-motivo") or "").strip()
        if evento["local"] is None and motivo in MOTIVOS_SEM_LOCAL:
            evento["local_motivo"] = motivo
        if evento["local"] and referencia:
            evento["distancia_cliente_m"] = distancia_m(evento["local"]["lat"], evento["local"]["lng"], *referencia)
    mes = evento["quando"][:7]
    with _lock:
        _pasta().mkdir(parents=True, exist_ok=True)
        if _ultimo_mes_limpo != mes:
            _limpar_antigos(mes)
            _ultimo_mes_limpo = mes
        with _arquivo_do_mes(mes).open("a", encoding="utf-8") as arquivo:
            arquivo.write(json.dumps(evento, ensure_ascii=False) + "\n")


# Ações recusadas (erro do Controllr ou validação): só rotas que alteram algo; consultas por POST ficam de fora.
_ROTAS_ACAO = re.compile(r"^(os|backup|campo|cpe|onu|dp|enderecos|telefones|financeiro|permissoes|suporte/tickets/\d+/mensagens/\d+)(/|$)")
_ROTAS_CONSULTA = re.compile(r"^(cpe/offline/motivos|onu/portas-lan/atualizar|onu/historico/atualizar|onu/\d+/atualizar)$")


def registrar_falha(request: Request, session: TechnicianSession, status: int, erro: Any) -> None:
    rota = request.url.path.strip("/")
    rota = rota[4:] if rota.startswith("api/") else rota
    if request.method not in ("POST", "PUT", "DELETE") or not _ROTAS_ACAO.match(rota) or _ROTAS_CONSULTA.match(rota):
        return
    alvo: dict[str, Any] = {"rota": rota[:120], "metodo": request.method, "status": status,
                            "erro": str(erro if isinstance(erro, str) else erro or "")[:300]}
    if m := re.match(r"^(?:os|suporte/tickets)/(\d+)/", rota):
        alvo["ticket_pk"] = int(m.group(1))
    registrar_auditoria(request, session, "falha", alvo)


# ------------------------------------------------------------------ consulta


def normalizar(texto: Any) -> str:
    """Minúsculas e sem acento: "João" → "joao"."""
    decomposto = unicodedata.normalize("NFKD", str(texto))
    return "".join(c for c in decomposto if not unicodedata.combining(c)).lower().strip()


def _valores(valor: Any) -> list[str]:
    """Só os valores do alvo (nunca os nomes dos campos), inclusive dentro de listas."""
    if isinstance(valor, dict):
        return [v for item in valor.values() for v in _valores(item)]
    if isinstance(valor, list):
        return [v for item in valor for v in _valores(item)]
    return [] if valor is None or isinstance(valor, bool) else [normalizar(valor)]


# Campos que o toque num cartão usa como filtro exato.
CAMPOS_FILTRO = {"ticket_pk", "client_pk", "cliente", "serial", "pppoe", "cto"}
# Distância do cliente acima da qual a ação aparece em "Longe do cliente".
LONGE_DO_CLIENTE_M = 500
# Filtro "Finalizada com sinal crítico": ONU abaixo do limite gravado na finalização; registro sem ele, este.
SINAL_CRITICO_DBM = -25
PROBLEMAS = {"sem_local", "longe", "sinal_ruim", "offline"}


def tem_problema(ev: dict[str, Any], problema: str) -> bool:
    alvo = ev.get("alvo") or {}
    finalizou = ev.get("acao") == "os.finalizar"
    if problema == "sem_local":
        return str(ev.get("acao", "")).startswith(PREFIXOS_ACAO_CAMPO) and "local" in ev and ev["local"] is None
    if problema == "longe":
        return (ev.get("distancia_cliente_m") or 0) > LONGE_DO_CLIENTE_M
    if problema == "sinal_ruim":
        sinal = alvo.get("sinal_onu")
        limite = alvo.get("sinal_critico_dbm")
        limite = limite if isinstance(limite, (int, float)) else SINAL_CRITICO_DBM
        return finalizou and isinstance(sinal, (int, float)) and sinal < limite
    if problema == "offline":
        return finalizou and alvo.get("conexao_online") is False
    return True


def consultar(
    tecnico: str | None = None,
    acao: str | None = None,
    de: str | None = None,
    ate: str | None = None,
    limite: int = 200,
    busca: str | None = None,
    campo: str | None = None,
    valor: str | None = None,
    problema: str | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    """Eventos mais recentes primeiro. Datas AAAA-MM-DD inclusivas. Busca: cada palavra em algum valor do alvo,
    sem acento ("#123" ou "123"). campo/valor: igualdade exata num campo do alvo."""
    arquivos = sorted(_pasta().glob(f"{Path(AUDIT_LOG_PATH).stem}-*.jsonl"), reverse=True)
    antigo = Path(AUDIT_LOG_PATH)
    if antigo.exists():
        arquivos.append(antigo)
    t = (tecnico or "").strip().lower()
    a = (acao or "").strip().lower()
    palavras = [p.lstrip("#") for p in normalizar(busca or "").split()]
    palavras = [p for p in palavras if p]
    exato = normalizar(valor) if campo in CAMPOS_FILTRO and valor not in (None, "") else None
    out: list[dict[str, Any]] = []
    for arq in arquivos:
        mes_arq = _mes_do_arquivo(arq)
        if mes_arq and ((de and mes_arq < de[:7]) or (ate and mes_arq > ate[:7])):
            continue
        try:
            linhas = arq.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for linha in reversed(linhas):
            try:
                ev = json.loads(linha)
            except ValueError:
                continue
            dia = str(ev.get("quando", ""))[:10]
            if (de and dia < de) or (ate and dia > ate):
                continue
            if t and t not in str(ev.get("tecnico", "")).lower():
                continue
            if a and not str(ev.get("acao", "")).lower().startswith(a):
                continue
            alvo = ev.get("alvo") or {}
            if exato is not None and normalizar(alvo.get(campo, "")) != exato:
                continue
            if problema and not tem_problema(ev, problema):
                continue
            if palavras:
                textos = _valores(alvo)
                if not all(any(p in t for t in textos) for p in palavras):
                    continue
            out.append(ev)
            if len(out) > limite:
                break
        if len(out) > limite:
            break
    out.sort(key=lambda e: str(e.get("quando", "")), reverse=True)
    return out[:limite], len(out) > limite


def ultimo_evento(acao: str, meses: int = 2, **campos: Any) -> dict[str, Any] | None:
    """Evento mais recente da ação cujo alvo tem esses valores, nos últimos `meses` arquivos."""
    arquivos = sorted(_pasta().glob(f"{Path(AUDIT_LOG_PATH).stem}-*.jsonl"), reverse=True)[:meses]
    for arq in arquivos:
        try:
            linhas = arq.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for linha in reversed(linhas):
            try:
                ev = json.loads(linha)
            except ValueError:
                continue
            alvo = ev.get("alvo") or {}
            if ev.get("acao") == acao and all(alvo.get(k) == v for k, v in campos.items()):
                return ev
    return None
