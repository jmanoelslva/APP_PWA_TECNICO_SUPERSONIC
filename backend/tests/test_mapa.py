"""Projeto da rede (KMZ/KML) do mapa do bloco CTO."""

import io
import zipfile

from fastapi.testclient import TestClient

from app import config
from app.deps import get_current_session
from app.main import app
from app.routers import mapa

KML = b"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Style id="azul"><LineStyle><color>ffff0000</color></LineStyle></Style>
  <Style id="verm"><IconStyle><color>ff0000ff</color></IconStyle></Style>
  <StyleMap id="cabo"><Pair><key>normal</key><styleUrl>#azul</styleUrl></Pair>
    <Pair><key>highlight</key><styleUrl>#verm</styleUrl></Pair></StyleMap>
  <Folder><name>Cabos</name>
    <Placemark><name>Cabo 12F</name><styleUrl>#cabo</styleUrl>
      <LineString><coordinates>-36.60,-9.66,0 -36.61,-9.67,0</coordinates></LineString></Placemark>
  </Folder>
  <Folder><name>CTOs</name>
    <Placemark><name>CTO-1</name><styleUrl>#verm</styleUrl>
      <Point><coordinates>-36.6001,-9.6601,0</coordinates></Point></Placemark>
    <Placemark><name>Longe</name><Point><coordinates>-35.0,-8.0</coordinates></Point></Placemark>
  </Folder>
</Document></kml>"""


def kmz(conteudo: bytes = KML) -> bytes:
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w") as arquivo:
        arquivo.writestr("doc.kml", conteudo)
    return saida.getvalue()


def test_cor_kml_aabbggrr_para_rrggbb():
    assert mapa.cor_kml("ff0000ff") == "#ff0000"
    assert mapa.cor_kml("80ff8800") == "#0088ff"
    assert mapa.cor_kml("xyz") is None


def test_le_kmz_com_pasta_e_cor_do_stylemap():
    itens = mapa.ler_projeto(kmz())
    cabo = next(i for i in itens if i["nome"] == "Cabo 12F")
    assert cabo["tipo"] == "linha"
    assert cabo["pasta"] == "Cabos"
    assert cabo["cor"] == "#0000ff"
    assert cabo["coords"][0] == [-9.66, -36.6]
    cto = next(i for i in itens if i["nome"] == "CTO-1")
    assert cto["tipo"] == "ponto"
    assert cto["cor"] == "#ff0000"


def test_kml_sem_namespace_e_kml_puro():
    itens = mapa.ler_projeto(KML.replace(b' xmlns="http://www.opengis.net/kml/2.2"', b""))
    assert {i["nome"] for i in itens} == {"Cabo 12F", "CTO-1", "Longe"}


def test_rota_sem_arquivo_responde_404(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(tmp_path / "nao-existe.kmz"))
    cliente = _como("chefe")
    try:
        resposta = cliente.get("/mapa/projeto")
    finally:
        app.dependency_overrides.clear()
    assert resposta.status_code == 404


def test_rota_devolve_o_projeto_inteiro(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    arquivo = tmp_path / "projeto.kmz"
    arquivo.write_bytes(kmz())
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(arquivo))
    cliente = _como("chefe")
    try:
        resposta = cliente.get("/mapa/projeto")
    finally:
        app.dependency_overrides.clear()
    assert resposta.status_code == 200
    assert {i["nome"] for i in resposta.json()["results"]} == {"Cabo 12F", "CTO-1", "Longe"}


KML_DESCRICAO = b"""<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Folder><name>POP</name><Placemark><name>OLT</name>
    <description>GERENCIA 172.16.0.34/30</description><Point><coordinates>-36.6,-9.6</coordinates></Point></Placemark></Folder>
  <Folder><name>BACKBONE</name><Placemark><name>SPE-BKB-06FO-30M</name>
    <description>ref: X | 6FO

05 VEMELHO - LIVRE
VLAN 100 da OLT
IP 10.0.0.1</description>
    <LineString><coordinates>-36.60,-9.66 -36.61,-9.67</coordinates></LineString></Placemark></Folder>
</Document></kml>"""


def test_descricao_sem_dados_da_olt_e_com_grafia_corrigida():
    itens = {i["nome"]: i for i in mapa.ler_projeto(KML_DESCRICAO)}
    assert "descricao" not in itens["OLT"]
    assert itens["SPE-BKB-06FO-30M"]["descricao"] == "ref: X\n6FO\n\n05 VERMELHO - LIVRE"


def _como(nome):
    from app.sessions import TechnicianSession

    app.dependency_overrides[get_current_session] = lambda: TechnicianSession(
        session_id="s", username=nome, controllr_cookie="c", created_at=0
    )
    return TestClient(app)


def test_so_o_admin_troca_o_projeto_e_o_anterior_fica_guardado(tmp_path, monkeypatch):
    arquivo = tmp_path / "projeto.kmz"
    # Gerado uma vez: o zip leva a hora, e outra chamada pode dar bytes diferentes.
    original = kmz()
    arquivo.write_bytes(original)
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(arquivo))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    eventos = []
    monkeypatch.setattr(mapa, "registrar_auditoria", lambda req, s, acao, alvo=None: eventos.append((acao, alvo["itens"])))
    try:
        assert _como("joao").put("/mapa/projeto", content=kmz(KML_DESCRICAO)).status_code == 403
        admin = _como("chefe")
        for ruim in (b"", b"PK quebrado", b"<kml/>", b"<!DOCTYPE x [<!ENTITY a 'b'>]><kml/>"):
            assert admin.put("/mapa/projeto", content=ruim).status_code == 400
        assert arquivo.read_bytes() == original
        assert admin.put("/mapa/projeto", content=kmz(KML_DESCRICAO)).json() == {"success": True, "itens": 2}
        lido = admin.get("/mapa/projeto").json()
    finally:
        app.dependency_overrides.clear()
    assert {i["nome"] for i in lido["results"]} == {"OLT", "SPE-BKB-06FO-30M"} and lido["atualizado_em"]
    assert (tmp_path / "projeto.kmz.anterior").read_bytes() == original
    assert eventos == [("mapa.projeto", 2)]


def test_projeto_acima_do_limite_e_recusado(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(tmp_path / "projeto.kmz"))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    monkeypatch.setattr(mapa, "TAMANHO_MAXIMO", 10)
    try:
        assert _como("chefe").put("/mapa/projeto", content=kmz()).status_code == 413
    finally:
        app.dependency_overrides.clear()


def test_projeto_exige_a_permissao_rede_optica(tmp_path, monkeypatch):
    arquivo = tmp_path / "projeto.kmz"
    arquivo.write_bytes(kmz(KML_DESCRICAO))
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(arquivo))
    monkeypatch.setattr(mapa.permissoes, "pode", lambda usuario, acao: usuario == "infra" and acao == "tela_rede")
    try:
        assert _como("joao").get("/mapa/projeto").status_code == 403
        completo = _como("infra").get("/mapa/projeto").json()["results"]
    finally:
        app.dependency_overrides.clear()
    assert any("descricao" in i for i in completo)


def test_rede_optica_comeca_bloqueada():
    assert "tela_rede" in mapa.permissoes.FECHADAS and "tela_rede" in mapa.permissoes.CHAVES
