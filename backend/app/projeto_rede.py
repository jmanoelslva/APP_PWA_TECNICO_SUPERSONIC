"""Projeto da rede no servidor: gravação com trava, conferência, cópia de cada alteração e desfazer."""

import json
import logging
import os
import shutil
import threading
import uuid
import zipfile
from collections import Counter
from collections.abc import Callable
from datetime import datetime
from hashlib import sha256
from typing import Any
from xml.etree import ElementTree

from . import config, projeto_kmz
from .projeto_leitura import ler_projeto

logger = logging.getLogger(__name__)

COPIAS_MAX = 30
ERROS_LEITURA = (zipfile.BadZipFile, ElementTree.ParseError, ValueError, NotImplementedError, RuntimeError)
_trava = threading.RLock()
_cache: dict[str, Any] = {"chave": None, "itens": [], "versao": None}


class ErroProjeto(Exception):
    def __init__(self, mensagem: str, status: int = 409) -> None:
        super().__init__(mensagem)
        self.status = status


def existe() -> bool:
    return bool(config.MAPA_PROJETO_PATH) and os.path.isfile(config.MAPA_PROJETO_PATH)


def versao_de(conteudo: bytes) -> str:
    return sha256(conteudo).hexdigest()[:16]


def ler() -> dict[str, Any]:
    """Itens, versão e data do projeto; lido uma vez por versão do arquivo."""
    caminho = config.MAPA_PROJETO_PATH
    with _trava:
        estado = os.stat(caminho)
        chave = (caminho, estado.st_mtime_ns, estado.st_size)
        if _cache["chave"] != chave:
            with open(caminho, "rb") as arquivo:
                conteudo = arquivo.read()
            _cache.update(itens=ler_projeto(conteudo), versao=versao_de(conteudo), chave=chave)
        return {"itens": _cache["itens"], "versao": _cache["versao"], "data": datetime.fromtimestamp(estado.st_mtime)}


def conteudo() -> bytes:
    with open(config.MAPA_PROJETO_PATH, "rb") as arquivo:
        return arquivo.read()


def cores_das_ctos(itens: list[dict[str, Any]]) -> dict[str, str | None]:
    return {i["nome"]: i["cor"] for i in itens if i["pasta"].upper() == "CTO"}


# ------------------------------------------------------------------ histórico

def _pasta() -> str:
    return f"{config.MAPA_PROJETO_PATH}.historico"


def _ler_historico() -> dict[str, Any]:
    """alteracoes = da mais antiga para a mais nova; base = versão que cada admin tem no computador."""
    try:
        with open(os.path.join(_pasta(), "historico.json"), encoding="utf-8") as f:
            dados = json.load(f)
        return {"alteracoes": list(dados["alteracoes"]), "base": dict(dados["base"])}
    except FileNotFoundError:
        pass
    except (OSError, ValueError, KeyError, TypeError):
        logger.exception("Projeto da rede: histórico ilegível")
    return {"alteracoes": [], "base": {}}


def _gravar_historico(dados: dict[str, Any]) -> None:
    os.makedirs(_pasta(), exist_ok=True)
    caminho = os.path.join(_pasta(), "historico.json")
    with open(f"{caminho}.parcial", "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    os.replace(f"{caminho}.parcial", caminho)


def _apagar_copia(entrada: dict[str, Any]) -> None:
    try:
        os.remove(os.path.join(_pasta(), os.path.basename(entrada["arquivo"])))
    except OSError:
        pass


def _trocar(novo: bytes) -> None:
    caminho = config.MAPA_PROJETO_PATH
    with open(f"{caminho}.parcial", "wb") as saida:
        saida.write(novo)
    if os.path.isfile(caminho):
        shutil.copyfile(caminho, f"{caminho}.anterior")
    os.replace(f"{caminho}.parcial", caminho)
    _cache["chave"] = None


def _gravar(novo: bytes, usuario: str, texto: str) -> None:
    historico = _ler_historico()
    antes = json.loads(json.dumps(historico))
    agora = datetime.now()
    descartadas: list[dict[str, Any]] = []
    if existe():
        entrada = {
            "id": uuid.uuid4().hex,
            "quando": agora.strftime("%Y-%m-%d %H:%M:%S"),
            "usuario": usuario,
            "texto": texto,
            "arquivo": f"{agora:%Y%m%d-%H%M%S-%f}.kmz",
            # Só desfaz se o projeto ainda for este.
            "versao": versao_de(novo),
        }
        os.makedirs(_pasta(), exist_ok=True)
        shutil.copyfile(config.MAPA_PROJETO_PATH, os.path.join(_pasta(), entrada["arquivo"]))
        historico["alteracoes"].append(entrada)
        descartadas = historico["alteracoes"][:-COPIAS_MAX]
        historico["alteracoes"] = historico["alteracoes"][-COPIAS_MAX:]
    _gravar_historico(historico)
    try:
        _trocar(novo)
    except OSError:
        _gravar_historico(antes)
        raise
    for velha in descartadas:
        _apagar_copia(velha)


def ultima_alteracao() -> dict[str, Any] | None:
    """A que pode ser desfeita; None se o arquivo mudou por fora do app."""
    with _trava:
        alteracoes = _ler_historico()["alteracoes"]
        if not alteracoes or not existe() or alteracoes[-1]["versao"] != ler()["versao"]:
            return None
        return {k: alteracoes[-1][k] for k in ("id", "quando", "usuario", "texto")}


def desfazer(id_alteracao: str) -> str:
    with _trava:
        ultima = ultima_alteracao()
        if ultima is None or ultima["id"] != id_alteracao:
            raise ErroProjeto("O projeto mudou depois dessa alteração. Abra as camadas novamente.")
        historico = _ler_historico()
        entrada = historico["alteracoes"].pop()
        with open(os.path.join(_pasta(), os.path.basename(entrada["arquivo"])), "rb") as f:
            anterior = f.read()
        ler_projeto(anterior)
        _trocar(anterior)
        _gravar_historico(historico)
        _apagar_copia(entrada)
        return entrada["texto"]


# ------------------------------------------------------------------ arquivo do admin

def registrar_download(usuario: str, versao: str) -> None:
    with _trava:
        historico = _ler_historico()
        historico["base"][usuario] = versao
        _gravar_historico(historico)


def substituir(novo: bytes, usuario: str) -> int:
    """Troca o arquivo inteiro. Recusa se o projeto mudou depois do último download (ou envio) deste admin."""
    itens = ler_projeto(novo)
    if not itens:
        raise ErroProjeto("O arquivo não tem cabos nem caixas.", 400)
    with _trava:
        historico = _ler_historico()
        base = historico["base"].get(usuario)
        if existe() and (base != ler()["versao"] if base else historico["alteracoes"]):
            raise ErroProjeto("O projeto mudou no app desde o seu último download. Baixe o KMZ, refaça a edição nele e envie.")
        _gravar(novo, usuario, "KMZ enviado")
        historico = _ler_historico()
        historico["base"][usuario] = versao_de(novo)
        _gravar_historico(historico)
    return len(itens)


# ------------------------------------------------------------------ edição de itens

Edicao = tuple[bytes, int, int]


def alterar(usuario: str, texto: str, editar: Callable[[bytes, list[dict[str, Any]]], Edicao | None]) -> bool:
    """`editar` devolve (arquivo novo, itens mexidos, itens a mais) ou None sem mudança. Só grava se o resto ficou igual."""
    with _trava:
        if not existe():
            raise ErroProjeto("Projeto da rede não configurado neste servidor.", 404)
        original = conteudo()
        itens = ler_projeto(original)
        feito = editar(original, itens)
        if feito is None:
            return False
        novo, mexidos, a_mais = feito
        depois = ler_projeto(novo)
        chave = lambda i: json.dumps(i, sort_keys=True)  # noqa: E731
        sumiram = Counter(map(chave, itens)) - Counter(map(chave, depois))
        if len(depois) != len(itens) + a_mais or sumiram.total() > mexidos:
            raise ErroProjeto("A alteração mexeria em outros itens do projeto. Nada foi gravado.", 500)
        _gravar(novo, usuario, texto)
        return True


def aplicar_ctos(
    usuario: str, texto: str, dps: list[dict[str, Any]], renomear: dict[str, str] | None = None, remover: list[str] | None = None
) -> dict[str, int]:
    resumo: dict[str, int] = {}

    def editar(original: bytes, itens: list[dict[str, Any]]) -> Edicao | None:
        novo, r = projeto_kmz.com_controllr(original, dps, cores_das_ctos(itens), renomear, remover)
        resumo.update(r)
        mexidos = sum(v for k, v in r.items() if k not in ("nova", "fora"))
        if not mexidos and not r["nova"]:
            return None
        return novo, mexidos, r["nova"] - r["removida"]

    alterar(usuario, texto, editar)
    return resumo


def cto_editada(usuario: str, dp: dict[str, Any], campos: set[str], nome_antes: str | None = None) -> str | None:
    """CTO gravada no Controllr pelo app -> projeto. Só os campos desta edição; CTO fora do projeto entra se tem posição.

    Nunca levanta erro: o Controllr já gravou. None = servidor sem projeto."""
    if not existe():
        return None
    antigo = nome_antes or dp["name"]
    try:
        nomes = Counter(projeto_kmz.chave(i["nome"]) for i in ler()["itens"] if i["pasta"].upper() == "CTO")
        quantas = nomes[projeto_kmz.chave(antigo)]
        if quantas > 1 or (quantas == 0 and "posicao" not in campos):
            return "fora"
        renomear = {antigo: dp["name"]} if quantas and antigo != dp["name"] else None
        if renomear and nomes[projeto_kmz.chave(dp["name"])]:
            return "fora"
        if quantas:
            dp = {
                "name": dp["name"],
                "lat": dp["lat"] if "posicao" in campos else None,
                "lng": dp["lng"] if "posicao" in campos else None,
                "limite": dp["limite"] if "limite" in campos else None,
                "cor": dp["cor"] if "cor" in campos else None,
            }
        resumo = aplicar_ctos(usuario, f"{dp['name']} {'editada' if quantas else 'cadastrada'}", [dp], renomear)
        if resumo["fora"]:
            return "fora"
        return "atualizado" if any(resumo.values()) else "igual"
    except Exception:
        logger.exception("Projeto da rede: CTO %s não gravada", dp["name"])
        return "falhou"


def cto_excluida(usuario: str, nome: str) -> str | None:
    if not existe():
        return None
    try:
        return "atualizado" if aplicar_ctos(usuario, f"{nome} excluída", [], None, [nome])["removida"] else "fora"
    except Exception:
        logger.exception("Projeto da rede: CTO %s não removida", nome)
        return "falhou"


def ceo(usuario: str, acao: str, alvo: dict[str, Any] | None, dados: dict[str, Any]) -> dict[str, Any]:
    """Cadastra, edita ou exclui uma CEO. Devolve como estava antes (vazio no cadastro)."""
    antes: dict[str, Any] = {}

    def editar(original: bytes, itens: list[dict[str, Any]]) -> Edicao | None:
        try:
            novo, anterior = projeto_kmz.com_ceo(original, acao, alvo, dados)
        except LookupError as erro:
            raise ErroProjeto(str(erro.args[0])) from None
        antes.update(anterior)
        return novo, 0 if acao == "criar" else 1, {"criar": 1, "excluir": -1}.get(acao, 0)

    nome = dados.get("nome") or (alvo or {}).get("nome")
    alterar(usuario, f"{nome} {({'criar': 'cadastrada', 'editar': 'editada', 'excluir': 'excluída'})[acao]}", editar)
    return antes


def cabo(usuario: str, alvo: dict[str, Any], dados: dict[str, Any]) -> dict[str, Any]:
    """Edita um cabo. Devolve como estava antes."""
    antes: dict[str, Any] = {}

    def editar(original: bytes, itens: list[dict[str, Any]]) -> Edicao | None:
        try:
            novo, anterior = projeto_kmz.com_cabo(original, alvo, dados)
        except LookupError as erro:
            raise ErroProjeto(str(erro.args[0])) from None
        antes.update(anterior)
        return novo, 1, 0

    alterar(usuario, f"{dados.get('nome') or alvo['nome']} editado", editar)
    return antes


def nomes_dos_cabos() -> Counter[str]:
    return Counter(i["nome"] for i in ler()["itens"] if i["tipo"] == "linha")
