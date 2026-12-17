"""Firmwares para os técnicos baixarem: pastas (fabricante/modelo) e arquivos em FIRMWARES_DIR."""
from __future__ import annotations

import os
import re
import shutil
from pathlib import Path
from typing import Any

from . import config

# Sem barra, sem controle e sem começar com ponto (oculto/".."); o resto é livre (ex.: "V3.2.0 (PPPoE).bin").
_NOME_VALIDO = re.compile(r"^[^/\\\x00-\x1f\x7f<>:\"|?*]{1,120}$")
SUFIXO_PARCIAL = ".parcial"


class ErroFirmware(Exception):
    def __init__(self, status: int, mensagem: str):
        super().__init__(mensagem)
        self.status = status


def raiz() -> Path:
    pasta = Path(config.FIRMWARES_DIR)
    pasta.mkdir(parents=True, exist_ok=True)
    return pasta.resolve()


def validar_nome(nome: str) -> str:
    nome = (nome or "").strip()
    if not _NOME_VALIDO.match(nome) or nome.startswith(".") or nome.endswith(SUFIXO_PARCIAL):
        raise ErroFirmware(400, "Nome inválido. Não use / \\ : * ? \" < > | nem ponto no início.")
    return nome


def resolver(caminho: str, existir: bool = True) -> Path:
    """Caminho relativo à raiz ("" = raiz); recusa qualquer coisa fora dela."""
    partes = [p for p in (caminho or "").replace("\\", "/").split("/") if p]
    for p in partes:
        validar_nome(p)
    base = raiz()
    alvo = base.joinpath(*partes).resolve()
    if alvo != base and base not in alvo.parents:
        raise ErroFirmware(400, "Caminho inválido.")
    if existir and not alvo.exists():
        raise ErroFirmware(404, "Arquivo ou pasta não encontrado.")
    return alvo


def relativo(alvo: Path) -> str:
    return alvo.relative_to(raiz()).as_posix()


def listar() -> list[dict[str, Any]]:
    """Tudo de uma vez (a busca é no app): pastas e arquivos, ordenados pelo caminho."""
    base = raiz()
    itens: list[dict[str, Any]] = []
    for atual, pastas, arquivos in os.walk(base):
        pastas[:] = sorted(p for p in pastas if not p.startswith("."))
        dir_atual = Path(atual)
        for p in pastas:
            itens.append({"caminho": relativo(dir_atual / p), "pasta": True})
        for a in sorted(arquivos):
            if a.startswith(".") or a.endswith(SUFIXO_PARCIAL):
                continue
            info = (dir_atual / a).stat()
            itens.append({
                "caminho": relativo(dir_atual / a),
                "pasta": False,
                "tamanho": info.st_size,
                "modificado": int(info.st_mtime),
            })
    itens.sort(key=lambda i: i["caminho"].lower())
    return itens


def criar_pasta(pai: str, nome: str) -> str:
    destino = resolver(pai) / validar_nome(nome)
    if destino.exists():
        raise ErroFirmware(409, "Já existe um item com esse nome.")
    destino.mkdir()
    return relativo(destino)


def destino_envio(pasta: str, nome: str) -> Path:
    base = resolver(pasta)
    if not base.is_dir():
        raise ErroFirmware(400, "Destino não é uma pasta.")
    destino = base / validar_nome(nome)
    if destino.exists():
        raise ErroFirmware(409, "Já existe um arquivo com esse nome nesta pasta.")
    return destino


def renomear(caminho: str, novo_nome: str) -> str:
    alvo = resolver(caminho)
    if alvo == raiz():
        raise ErroFirmware(400, "Caminho inválido.")
    destino = alvo.parent / validar_nome(novo_nome)
    if destino.exists():
        raise ErroFirmware(409, "Já existe um item com esse nome.")
    alvo.rename(destino)
    return relativo(destino)


def excluir(caminho: str) -> None:
    """Pasta só vazia: evita apagar um modelo inteiro por engano."""
    alvo = resolver(caminho)
    if alvo == raiz():
        raise ErroFirmware(400, "Caminho inválido.")
    if alvo.is_dir():
        if any(alvo.iterdir()):
            raise ErroFirmware(409, "A pasta não está vazia. Exclua os arquivos antes.")
        alvo.rmdir()
    else:
        alvo.unlink()


def espaco_livre() -> int:
    return shutil.disk_usage(raiz()).free
