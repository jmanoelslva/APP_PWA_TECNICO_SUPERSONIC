"""Edição do KMZ do projeto em memória: CTOs com os dados do Controllr e caixas de emenda. Gravar é em projeto_rede.py."""

import copy
import io
import math
import re
import zipfile
from collections import Counter
from typing import Any
from xml.etree import ElementTree

from .projeto_leitura import LINHA_SENSIVEL, coordenadas, limpar_descricao

_KML = "http://www.opengis.net/kml/2.2"
_POSICAO_DIFERENTE_M = 1
_CTO = re.compile(r"^([A-Z]+-CTO-?\d+)\.\d+$", re.IGNORECASE)
_PORTAS = re.compile(r"(SPL\s*1:)(\d+)", re.IGNORECASE)

ElementTree.register_namespace("", _KML)
ElementTree.register_namespace("gx", "http://www.google.com/kml/ext/2.2")
ElementTree.register_namespace("atom", "http://www.w3.org/2005/Atom")


def chave(nome: str | None) -> str:
    return re.sub(r"[\s\-_.]", "", nome or "").lower()


def metros(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    return math.hypot((lat1 - lat2) * 111320, (lng1 - lng2) * 111320 * math.cos(math.radians(lat1)))


def _cor_kml(cor: str | None) -> str | None:
    """#rrggbb do Controllr -> aabbggrr do KML."""
    m = re.fullmatch(r"#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})", (cor or "").strip().lower())
    return f"ff{m[3]}{m[2]}{m[1]}" if m else None


class _Kml:
    def __init__(self, conteudo: bytes, cores: dict[str, str | None]) -> None:
        self.raiz = ElementTree.fromstring(conteudo)
        self.ns = self.raiz.tag[: self.raiz.tag.index("}") + 1] if self.raiz.tag.startswith("{") else ""
        self.estilos = {e.get("id") for e in self.raiz.iter() if e.get("id")}
        self.cores = cores
        self.resumo: Counter[str] = Counter()

    def texto(self, item: ElementTree.Element, campo: str) -> str:
        return (item.findtext(f"{self.ns}{campo}") or "").strip()

    def ctos(self) -> list[tuple[ElementTree.Element, ElementTree.Element]]:
        """(pasta, CTO) de cada ponto das pastas CTO."""
        return [
            (pasta, item)
            for pasta in self.raiz.iter(f"{self.ns}Folder")
            if self.texto(pasta, "name").upper() == "CTO"
            for item in pasta.findall(f"{self.ns}Placemark")
            if item.find(f"{self.ns}Point") is not None
        ]

    def mover(self, item: ElementTree.Element, lat: float, lng: float) -> bool:
        coordenadas = item.find(f"{self.ns}Point/{self.ns}coordinates")
        try:
            lng0, lat0 = (float(v) for v in (coordenadas.text or "").strip().split(",")[:2])
        except (AttributeError, ValueError):
            return False
        if metros(lat0, lng0, lat, lng) <= _POSICAO_DIFERENTE_M:
            return False
        coordenadas.text = f"{lng},{lat},0"
        # Câmera salva apontaria para o lugar antigo.
        for camera in item.findall(f"{self.ns}LookAt"):
            item.remove(camera)
        return True

    def ajustar_portas(self, item: ElementTree.Element, limite: int | None) -> bool:
        descricao = item.find(f"{self.ns}description")
        achados = _PORTAS.findall(descricao.text or "") if descricao is not None else []
        # Dois splitters na mesma caixa: a soma não diz qual mudou.
        if not limite or len(achados) != 1 or int(achados[0][1]) == limite:
            return False
        descricao.text = _PORTAS.sub(rf"\g<1>{limite}", descricao.text)
        return True

    def pintar(self, item: ElementTree.Element, atual: str, cor: str | None) -> bool:
        kml = _cor_kml(cor)
        # Sem cor no KMZ = branco (ícone sem tinta).
        if not kml or (_cor_kml(self.cores.get(atual)) or "ffffffff") == kml:
            return False
        for antigo in item.findall(f"{self.ns}Style"):
            item.remove(antigo)
        pronto = f"cto_fibra_{kml}"
        url = item.find(f"{self.ns}styleUrl")
        if pronto in self.estilos and url is not None:
            url.text = f"#{pronto}"
            return True
        estilo = ElementTree.Element(f"{self.ns}Style")
        ElementTree.SubElement(ElementTree.SubElement(estilo, f"{self.ns}IconStyle"), f"{self.ns}color").text = kml
        # Ordem do KML: Style vem antes da geometria.
        item.insert(list(item).index(item.find(f"{self.ns}Point")), estilo)
        return True


def _abrir(conteudo: bytes, cores: dict[str, str | None]) -> tuple[_Kml, str, list[tuple[str, bytes]]]:
    outros: list[tuple[str, bytes]] = []
    principal = "doc.kml"
    if conteudo[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(conteudo)) as kmz:
            nomes = [n for n in kmz.namelist() if n.lower().endswith(".kml")]
            principal = next((n for n in nomes if n.lower().endswith("doc.kml")), nomes[0])
            outros = [(n, kmz.read(n)) for n in kmz.namelist() if n != principal]
            conteudo = kmz.read(principal)
    return _Kml(conteudo, cores), principal, outros


def _fechar(kml: _Kml, principal: str, outros: list[tuple[str, bytes]]) -> bytes:
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as kmz:
        kmz.writestr(principal, ElementTree.tostring(kml.raiz, encoding="utf-8", xml_declaration=True))
        for nome, dados in outros:
            kmz.writestr(nome, dados)
    return saida.getvalue()


def com_controllr(
    conteudo: bytes,
    dps: list[dict[str, Any]],
    cores: dict[str, str | None],
    renomear: dict[str, str] | None = None,
    remover: list[str] | None = None,
) -> tuple[bytes, dict[str, int]]:
    """KMZ pronto para o Google Earth e quantas CTOs mudaram em cada campo. `cores` = cor atual de cada CTO no projeto."""
    kml, principal, outros = _abrir(conteudo, cores)
    novos_nomes = {chave(de): para for de, para in (renomear or {}).items()}
    fora_do_projeto = {chave(n) for n in remover or []}
    for pasta, item in kml.ctos():
        nome = kml.texto(item, "name")
        if chave(nome) in fora_do_projeto:
            pasta.remove(item)
            kml.resumo["removida"] += 1
        elif para := novos_nomes.get(chave(nome)):
            item.find(f"{kml.ns}name").text = para
            cores[para] = cores.get(nome)
            kml.resumo["renomeada"] += 1
    por_nome: dict[str, list[tuple[ElementTree.Element, ElementTree.Element]]] = {}
    por_ramal: dict[str, tuple[ElementTree.Element, ElementTree.Element]] = {}
    for pasta, item in kml.ctos():
        nome = kml.texto(item, "name")
        por_nome.setdefault(chave(nome), []).append((pasta, item))
        if ramal := _CTO.match(nome):
            por_ramal[ramal[1].upper()] = (pasta, item)
    for dp in dps:
        achados = por_nome.get(chave(dp["name"]), [])
        # Nome repetido no projeto: não dá para saber qual é.
        if len(achados) > 1:
            continue
        tem_posicao = dp.get("lat") is not None and dp.get("lng") is not None
        if achados:
            item = achados[0][1]
            modelo = kml.texto(item, "name")
        else:
            ramal = _CTO.match(dp["name"])
            vizinha = por_ramal.get(ramal[1].upper()) if ramal else None
            if vizinha is None or not tem_posicao:
                kml.resumo["fora"] += 1
                continue
            # Cópia da CTO vizinha: herda o ícone e a cor dela até ser pintada.
            item = copy.deepcopy(vizinha[1])
            modelo = kml.texto(item, "name")
            cores[dp["name"]] = dp.get("cor") or cores.get(modelo)
            item.find(f"{kml.ns}name").text = dp["name"]
            descricao = item.find(f"{kml.ns}description")
            if descricao is not None:
                descricao.text = f"SPL 1:{dp['limite']}" if dp.get("limite") else ""
            vizinha[0].insert(list(vizinha[0]).index(vizinha[1]) + 1, item)
            por_ramal[ramal[1].upper()] = (vizinha[0], item)
        mudou = {
            "posicao": tem_posicao and kml.mover(item, dp["lat"], dp["lng"]),
            "portas": kml.ajustar_portas(item, dp.get("limite")),
            "cor": kml.pintar(item, modelo, dp.get("cor")),
        }
        if achados:
            kml.resumo.update(k for k, v in mudou.items() if v)
        else:
            kml.resumo["nova"] += 1
    return _fechar(kml, principal, outros), {
        k: kml.resumo[k] for k in ("posicao", "portas", "cor", "nova", "fora", "renomeada", "removida")
    }


# ------------------------------------------------------------------ caixas de emenda

_PASTAS_CEO = {"CEO", "CAIXA_DE_EMENDA"}
NOME_CEO = re.compile(r"^([A-Z]{2,6})-CEO-(\d{1,3})$")
_CONTROLE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\ufffe\uffff]")


def limpar_texto_ceo(texto: str) -> str:
    """Texto digitado: sem HTML nem caractere que quebre o KML; as linhas ficam."""
    linhas = _CONTROLE.sub("", re.sub(r"<[^>]*>", "", texto.replace("\r\n", "\n"))).split("\n")
    return re.sub(r"\n{3,}", "\n\n", "\n".join(" ".join(linha.split()) for linha in linhas)).strip()


def _ceos(kml: _Kml) -> list[tuple[ElementTree.Element, ElementTree.Element]]:
    return [
        (pasta, item)
        for pasta in kml.raiz.iter(f"{kml.ns}Folder")
        if kml.texto(pasta, "name").upper() in _PASTAS_CEO
        for item in pasta.findall(f"{kml.ns}Placemark")
        if item.find(f"{kml.ns}Point") is not None
    ]


def _ponto(kml: _Kml, item: ElementTree.Element) -> list[float]:
    return (coordenadas(item.findtext(f"{kml.ns}Point/{kml.ns}coordinates")) or [[0.0, 0.0]])[0]


def _descrever(kml: _Kml, item: ElementTree.Element, texto: str) -> None:
    descricao = item.find(f"{kml.ns}description")
    if descricao is None:
        descricao = ElementTree.Element(f"{kml.ns}description")
        item.insert(list(item).index(item.find(f"{kml.ns}name")) + 1, descricao)
    # Linha escondida do app (acesso a equipamento) continua no arquivo.
    escondidas = [linha for linha in re.sub(r"<[^>]+>", "\n", descricao.text or "").splitlines() if LINHA_SENSIVEL.search(linha)]
    descricao.text = "\n".join([texto, *escondidas]).strip()


def com_ceo(conteudo: bytes, acao: str, alvo: dict[str, Any] | None, dados: dict[str, Any]) -> tuple[bytes, dict[str, Any]]:
    """acao = criar, editar ou excluir. alvo = nome e posição que o app mostrava. LookupError com o motivo da recusa."""
    kml, principal, outros = _abrir(conteudo, {})
    ceos = _ceos(kml)
    antes: dict[str, Any] = {}
    item = pasta = None
    if alvo is not None:
        achados = [
            (p, i)
            for p, i in ceos
            if kml.texto(i, "name") == alvo["nome"]
            and all(abs(a - b) < 1e-6 for a, b in zip(_ponto(kml, i), (alvo["lat"], alvo["lng"])))
        ]
        if len(achados) != 1:
            raise LookupError("A caixa mudou no projeto. Atualize a tela e tente novamente.")
        pasta, item = achados[0]
        lat, lng = _ponto(kml, item)
        antes = {"nome": alvo["nome"], "lat": lat, "lng": lng, "descricao": limpar_descricao(item.findtext(f"{kml.ns}description"))}
    if acao == "excluir":
        pasta.remove(item)
        return _fechar(kml, principal, outros), antes

    nome = dados.get("nome")
    if nome and nome != antes.get("nome"):
        if any(chave(kml.texto(i, "name")) == chave(nome) for i in kml.raiz.iter(f"{kml.ns}Placemark")):
            raise LookupError(f"Já existe {nome} no projeto.")
        sigla = nome.split("-")[0]
        da_sigla = [(p, i) for p, i in ceos if kml.texto(i, "name").upper().startswith(f"{sigla}-CEO-")]
        if acao == "criar":
            if not da_sigla:
                raise LookupError(f"Nenhuma CEO {sigla} no projeto. Cadastre a primeira pelo Google Earth.")
            # Cópia da última da localidade: herda o ícone.
            pasta, modelo = da_sigla[-1]
            item = copy.deepcopy(modelo)
            item.attrib.pop("id", None)
            for extra in ("LookAt", "Camera", "description"):
                for no in item.findall(f"{kml.ns}{extra}"):
                    item.remove(no)
            pasta.insert(list(pasta).index(modelo) + 1, item)
        item.find(f"{kml.ns}name").text = nome
    if dados.get("descricao") is not None:
        _descrever(kml, item, dados["descricao"])
    if dados.get("lat") is not None:
        item.find(f"{kml.ns}Point/{kml.ns}coordinates").text = f"{dados['lng']},{dados['lat']},0"
        for camera in item.findall(f"{kml.ns}LookAt"):
            item.remove(camera)
    return _fechar(kml, principal, outros), antes


# ------------------------------------------------------------------ cabos

NOME_CABO = re.compile(r"^[A-Z]{2,6}-(BKB|H\d{2})-\d{2}FO-[1-9]\d{0,4}M(?:-[A-Z])?$")
_TIPO_DA_PASTA = {"BACKBONE": "BKB", "DERIVACAO": "H"}


def com_cabo(conteudo: bytes, alvo: dict[str, Any], dados: dict[str, Any]) -> tuple[bytes, dict[str, Any]]:
    """Edita um cabo. alvo = nome e traçado que o app mostrava. LookupError com o motivo da recusa."""
    kml, principal, outros = _abrir(conteudo, {})
    linha = f"{kml.ns}LineString/{kml.ns}coordinates"
    achados = [
        (pasta, item)
        for pasta in kml.raiz.iter(f"{kml.ns}Folder")
        for item in pasta.findall(f"{kml.ns}Placemark")
        if kml.texto(item, "name") == alvo["nome"] and coordenadas(item.findtext(linha)) == alvo["coords"]
    ]
    if len(achados) != 1:
        raise LookupError("O cabo mudou no projeto. Atualize a tela e tente novamente.")
    pasta, item = achados[0]
    antes = {"nome": alvo["nome"], "coords": alvo["coords"], "descricao": limpar_descricao(item.findtext(f"{kml.ns}description"))}
    nome = dados.get("nome")
    if nome and nome != alvo["nome"]:
        tipo = _TIPO_DA_PASTA.get(kml.texto(pasta, "name").upper())
        if tipo and not NOME_CABO.fullmatch(nome)[1].startswith(tipo):
            raise LookupError("Cabo de backbone usa BKB no nome; cabo de derivação usa H e o número.")
        if any(i is not item and chave(kml.texto(i, "name")) == chave(nome) for i in kml.raiz.iter(f"{kml.ns}Placemark")):
            raise LookupError(f"Já existe {nome} no projeto.")
        item.find(f"{kml.ns}name").text = nome
    if dados.get("descricao") is not None:
        _descrever(kml, item, dados["descricao"])
    if dados.get("coords"):
        item.find(linha).text = " ".join(f"{lng},{lat},0" for lat, lng in dados["coords"])
        for camera in item.findall(f"{kml.ns}LookAt"):
            item.remove(camera)
    return _fechar(kml, principal, outros), antes
