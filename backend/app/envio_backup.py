"""Pedidos da tela Backup ao serviço de envio (envio/painel_backup.py), que guarda as contas do MEGA, do Drive e do FTP."""
import json
import os
import socket
from typing import Any

SOQUETE = os.environ.get("BACKUP_SOQUETE", "/run/supersonic-tecnico/backup.sock")


class FalhaEnvio(ValueError):
    """Erro com mensagem para a tela."""


def instalado() -> bool:
    return os.path.exists(SOQUETE)


def pedir(acao: str, limite_s: float = 110, **dados: Any) -> dict[str, Any]:
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(limite_s)
            s.connect(SOQUETE)
            s.sendall(json.dumps({**dados, "acao": acao}).encode() + b"\n")
            with s.makefile("rb") as f:
                resposta = json.loads(f.readline(1024 * 1024))
    except (OSError, ValueError, AttributeError) as e:
        raise FalhaEnvio("O serviço de backup não respondeu. Tente de novo ou veja o registro do supersonic-tecnico-backup.") from e
    if "erro" in resposta:
        raise FalhaEnvio(str(resposta["erro"]))
    return resposta
