import pytest
from fastapi.testclient import TestClient

from app import config, firmwares, permissoes
from app.deps import get_current_session
from app.main import app
from app.routers import firmwares as rota
from app.sessions import TechnicianSession


def sessao(nome):
    return TechnicianSession(session_id="s", username=nome, controllr_cookie="c", created_at=0)


@pytest.fixture
def cliente(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "FIRMWARES_DIR", str(tmp_path / "fw"))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    eventos = []
    monkeypatch.setattr(rota, "registrar_auditoria", lambda req, s, acao, alvo=None: eventos.append(acao))
    c = TestClient(app)

    def como(nome):
        app.dependency_overrides[get_current_session] = lambda: sessao(nome)
        return c

    yield como, eventos
    app.dependency_overrides.clear()


def test_admin_cria_envia_e_tecnico_baixa(cliente):
    como, eventos = cliente
    admin = como("chefe")
    assert admin.post("/firmwares/pasta", json={"pai": "", "nome": "Datacom"}).status_code == 200
    assert admin.post("/firmwares/pasta", json={"pai": "Datacom", "nome": "DM956"}).status_code == 200
    r = admin.put("/firmwares/arquivo", params={"pasta": "Datacom/DM956", "nome": "v3.4.0.bin"}, content=b"abc")
    assert r.status_code == 200 and r.json()["tamanho"] == 3
    # Nome repetido não sobrescreve.
    assert admin.put("/firmwares/arquivo", params={"pasta": "Datacom/DM956", "nome": "v3.4.0.bin"}, content=b"x").status_code == 409

    tecnico = como("joao")
    lista = tecnico.get("/firmwares").json()
    assert lista["pode_enviar"] is False and lista["pode_excluir"] is False
    assert [i["caminho"] for i in lista["itens"]] == ["Datacom", "Datacom/DM956", "Datacom/DM956/v3.4.0.bin"]
    r = tecnico.get("/firmwares/baixar", params={"caminho": "Datacom/DM956/v3.4.0.bin"})
    assert r.content == b"abc" and "attachment" in r.headers["content-disposition"]
    assert tecnico.post("/firmwares/pasta", json={"nome": "X"}).status_code == 403
    assert eventos == ["firmware.pasta", "firmware.pasta", "firmware.enviar", "firmware.baixar"]


def test_caminho_fora_da_raiz_e_nome_invalido(cliente):
    como, _ = cliente
    admin = como("chefe")
    assert admin.get("/firmwares/baixar", params={"caminho": "../permissoes.json"}).status_code == 400
    assert admin.put("/firmwares/arquivo", params={"nome": "a/b.bin"}, content=b"x").status_code == 400
    assert admin.put("/firmwares/arquivo", params={"nome": ".oculto"}, content=b"x").status_code == 400
    assert admin.put("/firmwares/arquivo", params={"nome": "vazio.bin"}, content=b"").status_code == 400
    assert not any(p.name.endswith(firmwares.SUFIXO_PARCIAL) for p in firmwares.raiz().iterdir())


def test_limite_de_tamanho(cliente, monkeypatch):
    como, _ = cliente
    monkeypatch.setattr(config, "FIRMWARE_MAX_MB", 0)
    assert como("chefe").put("/firmwares/arquivo", params={"nome": "g.bin"}, content=b"x").status_code == 413


def test_excluir_pasta_so_vazia_e_renomear(cliente):
    como, eventos = cliente
    admin = como("chefe")
    admin.post("/firmwares/pasta", json={"nome": "ZTE"})
    admin.put("/firmwares/arquivo", params={"pasta": "ZTE", "nome": "f.bin"}, content=b"1")
    assert admin.post("/firmwares/excluir", json={"caminho": "ZTE"}).status_code == 409
    assert admin.post("/firmwares/renomear", json={"caminho": "ZTE/f.bin", "nome": "g.bin"}).json()["caminho"] == "ZTE/g.bin"
    assert admin.post("/firmwares/excluir", json={"caminho": "ZTE/g.bin"}).status_code == 200
    assert admin.post("/firmwares/renomear", json={"caminho": "ZTE", "nome": "VSOL"}).status_code == 200
    assert admin.post("/firmwares/excluir", json={"caminho": "VSOL"}).status_code == 200
    assert admin.post("/firmwares/excluir", json={"caminho": ""}).status_code == 400
    assert eventos == [
        "firmware.pasta", "firmware.enviar", "firmware.renomear", "firmware.excluir", "firmware.pasta_renomear", "firmware.pasta_excluir",
    ]


def test_mover_e_observacao_acompanha_o_arquivo(cliente):
    como, eventos = cliente
    admin = como("chefe")

    def post(rota, **corpo):
        return admin.post(f"/firmwares/{rota}", json=corpo)

    def observacoes():
        return {i["caminho"]: i["observacao"] for i in admin.get("/firmwares").json()["itens"] if not i["pasta"]}

    post("pasta", nome="A")
    post("pasta", nome="B")
    post("pasta", pai="A", nome="C")
    admin.put("/firmwares/arquivo", params={"nome": "f.bin"}, content=b"1")
    assert post("observacao", caminho="f.bin", texto="  Somente\n hardware V2 ").json() == {"observacao": "Somente hardware V2"}
    assert post("observacao", caminho="A", texto="x").status_code == 400
    assert post("observacao", caminho="f.bin", texto="x" * 201).status_code == 400
    assert post("mover", caminho="f.bin", pasta="A").json() == {"caminho": "A/f.bin"}
    assert post("mover", caminho="A/f.bin", pasta="A").status_code == 400
    assert post("mover", caminho="A", pasta="A/C").status_code == 400
    assert post("mover", caminho="A/f.bin", pasta="../fora").status_code == 400
    assert post("mover", caminho="A/f.bin", pasta="nada").status_code == 404
    assert post("mover", caminho="A", pasta="B").json() == {"caminho": "B/A"}
    assert observacoes() == {"B/A/f.bin": "Somente hardware V2"}
    # Destino ocupado não é sobrescrito.
    admin.put("/firmwares/arquivo", params={"nome": "f.bin"}, content=b"2")
    assert post("mover", caminho="f.bin", pasta="B/A").status_code == 409
    # Excluir leva a observação: o arquivo novo de mesmo nome nasce sem ela.
    post("excluir", caminho="B/A/f.bin")
    assert post("mover", caminho="f.bin", pasta="B/A").status_code == 200
    assert observacoes() == {"B/A/f.bin": ""}
    assert [e for e in eventos if "mover" in e or "observacao" in e] == [
        "firmware.observacao", "firmware.mover", "firmware.pasta_mover", "firmware.mover",
    ]
    tecnico = como("joao")
    assert tecnico.post("/firmwares/mover", json={"caminho": "B", "pasta": ""}).status_code == 403
    assert tecnico.post("/firmwares/observacao", json={"caminho": "B/A/f.bin", "texto": "x"}).status_code == 403


def test_observacoes_ilegiveis_nao_sao_sobrescritas(cliente):
    como, _ = cliente
    admin = como("chefe")
    admin.put("/firmwares/arquivo", params={"nome": "f.bin"}, content=b"1")
    ruim = firmwares.raiz() / firmwares.ARQUIVO_OBSERVACOES
    ruim.write_text("{", encoding="utf-8")
    assert admin.get("/firmwares").status_code == 200
    assert admin.post("/firmwares/observacao", json={"caminho": "f.bin", "texto": "x"}).status_code == 500
    assert ruim.read_text(encoding="utf-8") == "{"


def test_enviar_e_excluir_tem_permissao_separada(cliente):
    como, _ = cliente
    permissoes.visto("joao", "João")
    c = como("joao")

    def tentar():
        envio = c.put("/firmwares/arquivo", params={"nome": "f.bin"}, content=b"1").status_code
        pasta = c.post("/firmwares/pasta", json={"nome": "ZTE"}).status_code
        renomear = c.post("/firmwares/renomear", json={"caminho": "ZTE", "nome": "ZTE2"}).status_code
        excluir = c.post("/firmwares/excluir", json={"caminho": "f.bin"}).status_code
        return envio, pasta, renomear, excluir

    assert tentar() == (403, 403, 403, 403)
    permissoes.definir_excecao("chefe", "joao", "firmware_enviar", True)
    assert tentar() == (200, 200, 200, 403)
    permissoes.definir_excecao("chefe", "joao", "firmware_enviar", False)
    permissoes.definir_excecao("chefe", "joao", "firmware_excluir", True)
    assert tentar() == (403, 403, 403, 200)
    # Sem acesso à tela, as outras permissões não valem.
    permissoes.definir_excecao("chefe", "joao", "firmwares", False)
    assert c.post("/firmwares/excluir", json={"caminho": "ZTE2"}).status_code == 403


def test_bloqueado_pelo_perfil(cliente):
    como, _ = cliente
    permissoes.visto("joao", "João")
    permissoes.definir_excecao("chefe", "joao", "firmwares", False)
    assert como("joao").get("/firmwares").status_code == 403
