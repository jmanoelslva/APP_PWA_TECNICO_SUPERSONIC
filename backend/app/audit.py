"""Auditoria própria: técnico, IP real e ação, em JSON Lines (o Controllr só vê o IP do servidor)."""

import ipaddress
import json
import threading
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
PREFIXOS_ACAO_CAMPO = ("os.", "cpe.", "onu.", "endereco.", "cto.")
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


def registrar_auditoria(
    request: Request,
    session: TechnicianSession,
    acao: str,
    alvo: dict[str, Any] | None = None,
) -> None:
    global _ultimo_mes_limpo
    evento = {
        "quando": time.strftime("%Y-%m-%d %H:%M:%S"),
        "tecnico": session.username,
        "ip": obter_ip_origem(request),
        "acao": acao,
        "alvo": alvo or {},
    }
    if acao.startswith(PREFIXOS_ACAO_CAMPO):
        evento["local"] = ler_localizacao(request)
        motivo = (request.headers.get("x-localizacao-motivo") or "").strip()
        if evento["local"] is None and motivo in MOTIVOS_SEM_LOCAL:
            evento["local_motivo"] = motivo
    mes = evento["quando"][:7]
    with _lock:
        _pasta().mkdir(parents=True, exist_ok=True)
        if _ultimo_mes_limpo != mes:
            _limpar_antigos(mes)
            _ultimo_mes_limpo = mes
        with _arquivo_do_mes(mes).open("a", encoding="utf-8") as arquivo:
            arquivo.write(json.dumps(evento, ensure_ascii=False) + "\n")


# ------------------------------------------------------------------ consulta


def consultar(
    tecnico: str | None = None,
    acao: str | None = None,
    de: str | None = None,
    ate: str | None = None,
    limite: int = 200,
    busca: str | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    """Eventos mais recentes primeiro. Datas AAAA-MM-DD inclusivas; busca em qualquer campo do alvo ("#123" ou "123")."""
    arquivos = sorted(_pasta().glob(f"{Path(AUDIT_LOG_PATH).stem}-*.jsonl"), reverse=True)
    antigo = Path(AUDIT_LOG_PATH)
    if antigo.exists():
        arquivos.append(antigo)
    t = (tecnico or "").strip().lower()
    a = (acao or "").strip().lower()
    b = (busca or "").strip().lower().lstrip("#")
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
            if b and b not in json.dumps(ev.get("alvo") or {}, ensure_ascii=False).lower():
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
