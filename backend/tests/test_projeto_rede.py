"""Projeto da rede no servidor: CTO gravada pelo app, conferência, CEO, desfazer e envio do KMZ."""

import io
import zipfile

import pytest
from fastapi.testclient import TestClient

from app import audit, config, permissoes, projeto_leitura, projeto_rede
from app.deps import get_auth_context, get_current_session
from app.main import app
from app.routers import mapa

PONTO = "<Placemark><name>{}</name><description>{}</description><LookAt><longitude>-36</longitude></LookAt><Point><coordinates>{},{},0</coordinates></Point></Placemark>"
KML = (
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Folder><name>CTO</name>'
    + PONTO.format("X-CTO-1.1", "SPL 1:16", -36.1, -9.1) + PONTO.format("X-CTO-1.2", "SPL 1:16", -36.2, -9.2)
    + "</Folder><Folder><name>CEO</name>"
    + PONTO.format("XX-CEO-01", "BANDEJA 1\n01 VERDE - H01\nVLAN 300", -36.1, -9.1) + PONTO.format("XX-CEO-02", "", -36.2, -9.2)
    + "</Folder></Document></kml>"
)


def kmz(kml: str = KML) -> bytes:
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w") as z:
        z.writestr("doc.kml", kml)
    return saida.getvalue()


def dp(nome, lat=-9.1, lng=-36.1, limite=16, cor="#ffffff"):
    return {"name": nome, "lat": lat, "lng": lng, "limite": limite, "cor": cor}


@pytest.fixture
def rede(tmp_path, monkeypatch):
    arquivo = tmp_path / "projeto.kmz"
    arquivo.write_bytes(kmz())
    monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(arquivo))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(tmp_path / "auditoria.jsonl"))
    no_controllr = [dp("X-CTO-1.1"), dp("X-CTO-1.2", -9.2, -36.2)]

    async def lista(_ctx):
        return {"results": no_controllr}

    monkeypatch.setattr(mapa, "listar_dps", lista)

    def como(usuario):
        sessao = type("S", (), {"username": usuario})()
        app.dependency_overrides[get_current_session] = lambda: sessao
        app.dependency_overrides[get_auth_context] = lambda: type("C", (), {"session": sessao})()
        return TestClient(app)

    yield type("R", (), {"arquivo": arquivo, "dps": no_controllr, "como": staticmethod(como)})
    app.dependency_overrides.clear()


def itens():
    return {i["nome"]: i for i in projeto_rede.ler()["itens"]}


def test_cto_do_app_muda_so_o_campo_editado(rede):
    # Posição velha do Controllr não entra de carona na troca de capacidade.
    assert projeto_rede.cto_editada("ana", dp("X-CTO-1.1", -9.5, -36.5, 8), {"limite"}) == "atualizado"
    cto = itens()["X-CTO-1.1"]
    assert cto["coords"] == [[-9.1, -36.1]] and cto["descricao"] == "SPL 1:8"
    assert projeto_rede.cto_editada("ana", dp("X-CTO-1.1", limite=8), {"limite"}) == "igual"


def test_cto_nova_renomeada_e_excluida(rede):
    assert projeto_rede.cto_editada("ana", dp("X-CTO-1.3", -9.3, -36.3), {"posicao", "cor", "limite"}) == "atualizado"
    assert projeto_rede.cto_editada("ana", dp("Z-CTO-1.3", -9.3, -36.3), {"posicao"}) == "fora"
    assert projeto_rede.cto_editada("ana", dp("X-CTO-1.4"), set(), "X-CTO-1.2") == "atualizado"
    assert projeto_rede.cto_editada("ana", dp("X-CTO-1.1"), set(), "X-CTO-1.4") == "fora"
    assert projeto_rede.cto_excluida("ana", "X-CTO-1.1") == "atualizado"
    assert {n for n in itens() if "CTO" in n} == {"X-CTO-1.4", "X-CTO-1.3"}


def test_falha_no_projeto_nao_derruba_a_edicao(rede, monkeypatch):
    def cheio(*_a):
        raise OSError("disco cheio")

    monkeypatch.setattr(projeto_rede.os, "replace", cheio)
    assert projeto_rede.cto_editada("ana", dp("X-CTO-1.1", limite=8), {"limite"}) == "falhou"
    monkeypatch.undo()


def test_conferencia_aplica_so_o_que_o_admin_viu(rede):
    rede.dps[:] = [dp("X-CTO-1.1", -9.15, -36.1), dp("X-CTO-1.5", -9.2, -36.2), dp("X-CTO-1.6", -9.6, -36.6)]
    corpo = {"ctos": ["X-CTO-1.1"], "renomear": [{"de": "X-CTO-1.2", "para": "X-CTO-1.5"}]}
    assert rede.como("ana").post("/mapa/projeto/controllr", json=corpo).status_code == 403
    chefe = rede.como("chefe")
    ajustes = chefe.post("/mapa/projeto/controllr", json=corpo).json()["ajustes"]
    assert (ajustes["posicao"], ajustes["renomeada"], ajustes["nova"]) == (1, 1, 0)
    assert "X-CTO-1.6" not in itens() and itens()["X-CTO-1.5"]["coords"] == [[-9.2, -36.2]]
    # CTO que existe no Controllr não sai do projeto por aqui.
    assert chefe.post("/mapa/projeto/controllr", json={"remover": ["X-CTO-1.1"]}).status_code == 409
    rede.dps[:] = [dp("X-CTO-1.5")]
    assert chefe.post("/mapa/projeto/controllr", json={"remover": ["X-CTO-1.1"]}).json()["ajustes"]["removida"] == 1
    rede.dps[:] = []
    assert chefe.post("/mapa/projeto/controllr", json={"remover": ["X-CTO-1.5"]}).status_code == 409


def test_ceo_cadastro_edicao_e_exclusao(rede, monkeypatch):
    c = rede.como("ana")
    nova = {"nome": "xx-ceo-03", "descricao": "BANDEJA 1\n01 VERDE -> H02 <b>x</b>", "lat": -9.3, "lng": -36.3, "origem": "mapa"}
    assert c.post("/mapa/ceo/criar", json=nova).status_code == 403
    monkeypatch.setattr(permissoes, "pode", lambda _u, _a: True)
    assert c.post("/mapa/ceo/criar", json=nova).status_code == 200
    assert itens()["XX-CEO-03"]["descricao"] == "BANDEJA 1\n01 VERDE -> H02 x"
    assert c.post("/mapa/ceo/criar", json=nova).status_code == 409
    assert c.post("/mapa/ceo/criar", json={**nova, "nome": "YY-CEO-01"}).status_code == 409
    assert c.post("/mapa/ceo/criar", json={**nova, "nome": "caixa"}).status_code == 400
    alvo = {"nome": "XX-CEO-01", "lat": -9.1, "lng": -36.1}
    assert c.post("/mapa/ceo/editar", json={"alvo": alvo, "descricao": "gerência 10.0.0.1"}).status_code == 400
    assert c.post("/mapa/ceo/editar", json={"alvo": alvo, "descricao": "BANDEJA 2", "lat": -9.4, "lng": -36.4}).status_code == 200
    ceo = itens()["XX-CEO-01"]
    assert ceo["descricao"] == "BANDEJA 2" and ceo["coords"] == [[-9.4, -36.4]]
    # Linha escondida do app continua no arquivo.
    assert b"VLAN 300" in zipfile.ZipFile(rede.arquivo).read("doc.kml")
    # Posição antiga: outra pessoa já mudou.
    assert c.post("/mapa/ceo/excluir", json={"alvo": alvo}).status_code == 409
    assert c.post("/mapa/ceo/excluir", json={"alvo": {**alvo, "lat": -9.4, "lng": -36.4}}).status_code == 200
    assert "XX-CEO-01" not in itens() and len(itens()) == 4


def test_desfazer_volta_o_arquivo_e_recusa_id_antigo(rede):
    antes = rede.arquivo.read_bytes()
    projeto_rede.cto_editada("ana", dp("X-CTO-1.1", limite=8), {"limite"})
    c = rede.como("chefe")
    ultima = c.get("/mapa/projeto/ultima").json()["ultima"]
    assert (ultima["usuario"], ultima["texto"]) == ("ana", "X-CTO-1.1 editada")
    assert rede.como("ana").get("/mapa/projeto/ultima").status_code == 403
    c = rede.como("chefe")
    assert c.post("/mapa/projeto/desfazer", json={"id": ultima["id"]}).status_code == 200
    assert rede.arquivo.read_bytes() == antes
    assert c.post("/mapa/projeto/desfazer", json={"id": ultima["id"]}).status_code == 409
    # Arquivo trocado por fora do app: nada para desfazer.
    projeto_rede.cto_editada("ana", dp("X-CTO-1.1", limite=8), {"limite"})
    rede.arquivo.write_bytes(kmz(KML.replace("BANDEJA 1", "BANDEJA 7")))
    assert c.get("/mapa/projeto/ultima").json()["ultima"] is None


def test_envio_recusado_se_o_projeto_mudou_depois_do_download(rede):
    c = rede.como("chefe")
    assert c.put("/mapa/projeto", content=kmz()).status_code == 200
    projeto_rede.cto_editada("ana", dp("X-CTO-1.1", limite=8), {"limite"})
    assert c.put("/mapa/projeto", content=kmz()).status_code == 409
    baixado = c.get("/mapa/projeto/arquivo").content
    assert c.put("/mapa/projeto", content=baixado).status_code == 200
    assert projeto_leitura.ler_projeto(baixado) == projeto_rede.ler()["itens"]


def test_historico_guarda_no_maximo_as_ultimas(rede, monkeypatch):
    monkeypatch.setattr(projeto_rede, "COPIAS_MAX", 2)
    for limite in (8, 16, 8, 16):
        projeto_rede.cto_editada("ana", dp("X-CTO-1.1", limite=limite), {"limite"})
    assert len(list((rede.arquivo.parent / "projeto.kmz.historico").glob("*.kmz"))) == 2


def test_cabo_nome_tracado_e_desfazer(rede, monkeypatch, tmp_path):
    linha = "<Placemark><name>{}</name><description>6FO\n01 VERDE\nVLAN 9</description><LineString><coordinates>-36.1,-9.1,5 -36.2,-9.2,5</coordinates></LineString></Placemark>"
    rede.arquivo.write_bytes(kmz(KML.replace("</Document>", "<Folder><name>DERIVACAO</name>" + linha.format("XX-H01-06FO-100M") + linha.format("XX-H01-06FO-200M") + "</Folder></Document>")))
    renomeados = []
    monkeypatch.setattr(mapa.campo_db, "cabo_renomeado", lambda de, para: renomeados.append((de, para)))
    c = rede.como("chefe")
    alvo = {"nome": "XX-H01-06FO-100M", "coords": [[-9.1, -36.1], [-9.2, -36.2]]}

    def editar(**dados):
        return c.post("/mapa/cabo/editar", json={"alvo": alvo, **dados}).status_code

    monkeypatch.setattr(permissoes, "pode", lambda _u, a: a != "cabo_editar")
    assert editar(nome="XX-H01-12FO-150M") == 403
    monkeypatch.setattr(permissoes, "pode", lambda _u, _a: True)
    assert editar(nome="cabo") == 400 and editar() == 400 and editar(coords=[[-9.1, -36.1]]) == 422
    assert editar(descricao="senha 1") == 400
    assert editar(nome="XX-H01-06FO-200M") == 409  # já existe
    assert editar(nome="XX-BKB-06FO-100M") == 409  # derivação não vira backbone
    novo = [[-9.1, -36.1], [-9.15, -36.12], [-9.2, -36.2]]
    assert editar(nome="xx-h01-12fo-150m", descricao="12FO\n01 VERDE", coords=novo) == 200
    cabo = itens()["XX-H01-12FO-150M"]
    assert cabo["coords"] == novo and cabo["descricao"] == "12FO\n01 VERDE" and "XX-H01-06FO-200M" in itens()
    assert b"VLAN 9" in zipfile.ZipFile(rede.arquivo).read("doc.kml")
    assert editar(coords=novo) == 409  # quem tem o traçado antigo não sobrescreve
    assert c.post("/mapa/projeto/desfazer", json={"id": projeto_rede.ultima_alteracao()["id"]}).status_code == 200
    assert itens()["XX-H01-06FO-100M"]["coords"] == alvo["coords"]
    assert renomeados == [("XX-H01-06FO-100M", "XX-H01-12FO-150M"), ("XX-H01-12FO-150M", "XX-H01-06FO-100M")]


def test_cabo_renomeado_leva_os_registros(tmp_path, monkeypatch):
    from app import campo_db

    monkeypatch.setattr(campo_db, "_pasta", lambda: tmp_path)
    campo_db.executar("INSERT INTO rompimentos (criado_em, tecnico, cabo, lat, lng, texto, texto_faixa, faixa) VALUES ('2026-12-01', 'ana', 'A', 0, 0, 'x', 'x', '[]')")
    campo_db.cabo_renomeado("A", "B")
    assert campo_db.linha("SELECT cabo FROM rompimentos")["cabo"] == "B"
