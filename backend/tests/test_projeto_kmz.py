"""KMZ baixado pelo admin: CTOs com os dados do Controllr, resto do projeto intacto."""

import io
import json
import zipfile

from app import config, projeto_kmz
from app.deps import get_auth_context
from app.main import app
from app.routers import mapa
from fastapi.testclient import TestClient

KML = """<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document>
<Style id="cto_fibra_ff00ff00"><IconStyle><color>ff00ff00</color></IconStyle></Style>
<Folder><name>DERIVACAO</name><Placemark><name>X-H01-06FO-100M</name><description>6FO &amp; obs</description>
<LineString><coordinates>-36.1,-9.1,0 -36.2,-9.2,0</coordinates></LineString></Placemark></Folder>
<Folder><name>CTO</name>
<Placemark><name>X-CTO-1.1</name><description>SPL 1:16</description><LookAt><longitude>-36.1</longitude></LookAt><styleUrl>#cto_fibra_ff00ff00</styleUrl>
<Point><gx:drawOrder>1</gx:drawOrder><coordinates>-36.1,-9.1,0</coordinates></Point></Placemark>
<Placemark><name>X-CTO-1.2</name><description>2x SPL 1:8 | SPL 1:8</description><styleUrl>#cto_fibra_ff00ff00</styleUrl>
<Point><coordinates>-36.2,-9.2,0</coordinates></Point></Placemark></Folder></Document></kml>""".encode()


def kmz() -> bytes:
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w") as z:
        z.writestr("doc.kml", KML)
        z.writestr("files/icone.png", b"png")
    return saida.getvalue()


def dp(nome, lat, lng, limite=16, cor="#00ff00"):
    return {"name": nome, "lat": lat, "lng": lng, "limite": limite, "cor": cor}


def ajustar(dps):
    original = kmz()
    cores = {i["nome"]: i["cor"] for i in mapa.ler_projeto(original) if i["pasta"] == "CTO"}
    saida, resumo = projeto_kmz.com_controllr(original, dps, cores)
    return {i["nome"]: i for i in mapa.ler_projeto(saida)}, {k: v for k, v in resumo.items() if v}, saida


def test_igual_ao_controllr_nao_muda_nada():
    itens, resumo, saida = ajustar([dp("X-CTO-1.1", -9.1, -36.1), dp("X-CTO-1.2", -9.2, -36.2, 99)])
    assert resumo == {}
    assert list(itens.values()) == mapa.ler_projeto(kmz())
    with zipfile.ZipFile(io.BytesIO(saida)) as z:
        assert z.read("files/icone.png") == b"png" and b"ns0:" not in z.read("doc.kml") and b"gx:drawOrder" in z.read("doc.kml")


def test_posicao_portas_e_cor_do_controllr():
    itens, resumo, saida = ajustar([dp("x cto 1.1", -9.15, -36.15, 8, "#FFFF00")])
    assert resumo == {"posicao": 1, "portas": 1, "cor": 1}
    cto = itens["X-CTO-1.1"]
    assert (cto["coords"], cto["descricao"], cto["cor"]) == ([[-9.15, -36.15]], "SPL 1:8", "#ffff00")
    assert itens["X-CTO-1.2"]["cor"] == "#00ff00" and b"LookAt" not in zipfile.ZipFile(io.BytesIO(saida)).read("doc.kml")


def test_cto_nova_entra_no_ramal_e_sem_ramal_fica_de_fora():
    itens, resumo, _ = ajustar([dp("X-CTO-1.3", -9.3, -36.3, 8, "#ffffff"), dp("Y-CTO-9.1", -9.4, -36.4), dp("X-CTO-1.4", None, None)])
    assert resumo == {"nova": 1, "fora": 2} and "Y-CTO-9.1" not in itens
    nova = itens["X-CTO-1.3"]
    assert (nova["pasta"], nova["coords"], nova["descricao"], nova["cor"]) == ("CTO", [[-9.3, -36.3]], "SPL 1:8", "#ffffff")


def test_so_o_admin_baixa(tmp_path, monkeypatch):
    arquivo = tmp_path / "projeto.kmz"
    antes = kmz()
    arquivo.write_bytes(antes)
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(arquivo))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    monkeypatch.setattr(mapa, "registrar_auditoria", lambda *a, **k: None)

    async def lista(_ctx):
        return {"results": [dp("X-CTO-1.1", -9.15, -36.15)]}

    monkeypatch.setattr(mapa, "listar_dps", lista)

    def como(usuario):
        sessao = type("S", (), {"username": usuario})()
        app.dependency_overrides[get_auth_context] = lambda: type("C", (), {"session": sessao})()
        return TestClient(app).get("/mapa/projeto/arquivo")

    try:
        assert como("infra").status_code == 403
        resposta = como("chefe")
    finally:
        app.dependency_overrides.clear()
    assert resposta.status_code == 200 and json.loads(resposta.headers["X-Ajustes"])["posicao"] == 1
    assert len(mapa.ler_projeto(resposta.content)) == 3
    assert arquivo.read_bytes() == antes
