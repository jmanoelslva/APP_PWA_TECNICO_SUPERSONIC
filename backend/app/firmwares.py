"""Firmwares para os técnicos baixarem: pastas (fabricante/modelo) e arquivos em FIRMWARES_DIR."""
from __future__ import annotations

import json
import os
import re
import shutil
from pathlib import Path
from typing import Any

from . import config

# Sem barra, sem controle e sem começar com ponto (oculto/".."); o resto é livre (ex.: "V3.2.0 (PPPoE).bin").
_NOME_VALIDO = re.compile(r"^[^/\\\x00-\x1f\x7f<>:\"|?*]{1,120}$")
SUFIXO_PARCIAL = ".parcial"
# {caminho: texto}; começa com ponto, então fica fora da lista e do download.
ARQUIVO_OBSERVACOES = ".observacoes.json"
OBSERVACAO_MAX = 200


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


def _ler_observacoes(para_gravar: bool = False) -> dict[str, str]:
    try:
        dados = json.loads((raiz() / ARQUIVO_OBSERVACOES).read_text(encoding="utf-8"))
        if not isinstance(dados, dict):
            raise ValueError("formato inesperado")
        return {str(k): str(v) for k, v in dados.items()}
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as e:
        # Ilegível: a lista segue sem observações, mas nada grava por cima.
        if para_gravar:
            raise ErroFirmware(500, "Arquivo de observações ilegível no servidor. Avise o administrador.") from e
        return {}


def _gravar_observacoes(dados: dict[str, str]) -> None:
    destino = raiz() / ARQUIVO_OBSERVACOES
    parcial = destino.with_name(destino.name + SUFIXO_PARCIAL)
    parcial.write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(parcial, destino)


def _trocar_caminho(observacoes: dict[str, str], antigo: str, novo: str) -> dict[str, str]:
    """Item (ou pasta com tudo dentro) mudou de caminho: a observação vai junto."""
    return {
        novo + c[len(antigo):] if c == antigo or c.startswith(antigo + "/") else c: texto
        for c, texto in observacoes.items()
    }


def _levar_observacoes(alvo: Path, destino: Path) -> None:
    antigo, novo = relativo(alvo), relativo(destino)
    observacoes = _ler_observacoes(para_gravar=True)
    alvo.rename(destino)
    trocadas = _trocar_caminho(observacoes, antigo, novo)
    if trocadas != observacoes:
        _gravar_observacoes(trocadas)


def listar() -> list[dict[str, Any]]:
    """Tudo de uma vez (a busca é no app): pastas e arquivos, ordenados pelo caminho."""
    base = raiz()
    observacoes = _ler_observacoes()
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
            caminho = relativo(dir_atual / a)
            itens.append({
                "caminho": caminho,
                "pasta": False,
                "tamanho": info.st_size,
                "modificado": int(info.st_mtime),
                "observacao": observacoes.get(caminho, ""),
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
    _levar_observacoes(alvo, destino)
    return relativo(destino)


def mover(caminho: str, pasta: str) -> str:
    alvo = resolver(caminho)
    if alvo == raiz():
        raise ErroFirmware(400, "Caminho inválido.")
    nova = resolver(pasta)
    if not nova.is_dir():
        raise ErroFirmware(400, "Destino não é uma pasta.")
    if nova == alvo or alvo in nova.parents:
        raise ErroFirmware(400, "Uma pasta não pode ir para dentro dela mesma.")
    if nova == alvo.parent:
        raise ErroFirmware(400, "O item já está nesta pasta.")
    destino = nova / alvo.name
    if destino.exists():
        raise ErroFirmware(409, "Já existe um item com esse nome na pasta de destino.")
    _levar_observacoes(alvo, destino)
    return relativo(destino)


def definir_observacao(caminho: str, texto: str) -> str:
    alvo = resolver(caminho)
    if not alvo.is_file():
        raise ErroFirmware(400, "Só arquivos têm observação.")
    texto = " ".join(texto.split())
    if len(texto) > OBSERVACAO_MAX:
        raise ErroFirmware(400, f"Observação com mais de {OBSERVACAO_MAX} caracteres.")
    observacoes = _ler_observacoes(para_gravar=True)
    if texto:
        observacoes[relativo(alvo)] = texto
    else:
        observacoes.pop(relativo(alvo), None)
    _gravar_observacoes(observacoes)
    return texto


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
        observacoes = _ler_observacoes(para_gravar=True)
        chave = relativo(alvo)
        alvo.unlink()
        # Um arquivo novo com o mesmo nome não herda a observação do antigo.
        if observacoes.pop(chave, None) is not None:
            _gravar_observacoes(observacoes)


def espaco_livre() -> int:
    return shutil.disk_usage(raiz()).free
