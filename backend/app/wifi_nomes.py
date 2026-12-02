"""Nome da rede Wi-Fi (SSID) do roteador por conexão (cpe_pk). O Controllr não tem esse campo; fica no app."""

from __future__ import annotations

import json
import logging
import os
import threading

from . import config

logger = logging.getLogger(__name__)

TAMANHO_MAXIMO = 32  # SSID: até 32 bytes no padrão 802.11
_trava = threading.Lock()


def _ler() -> dict[str, str]:
    try:
        with open(config.WIFI_NOMES_PATH, encoding="utf-8") as f:
            dados = json.load(f)
        return {str(k): str(v) for k, v in dados.items()} if isinstance(dados, dict) else {}
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        logger.exception("Nomes de Wi-Fi: não foi possível ler %s", config.WIFI_NOMES_PATH)
        return {}


def obter(cpe_pk: int) -> str | None:
    with _trava:
        return _ler().get(str(cpe_pk))


def gravar(cpe_pk: int, nome: str | None) -> str | None:
    """Grava (ou apaga, com vazio) e devolve o nome anterior."""
    nome = (nome or "").strip()[:TAMANHO_MAXIMO]
    with _trava:
        dados = _ler()
        anterior = dados.get(str(cpe_pk))
        if nome:
            dados[str(cpe_pk)] = nome
        else:
            dados.pop(str(cpe_pk), None)
        caminho = config.WIFI_NOMES_PATH
        os.makedirs(os.path.dirname(caminho) or ".", exist_ok=True)
        temporario = f"{caminho}.tmp"
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False, indent=1)
        os.replace(temporario, caminho)
    return anterior
