import json

import pytest
from fastapi.testclient import TestClient

from app import config, permissoes
from app.sessions import TechnicianSession


def sessao(nome):
    return TechnicianSession(session_id="s", username=nome, controllr_cookie="c", created_at=0)


def test_primeira_subida_perfil_completo_e_listas_do_env(monkeypatch):
    monkeypatch.setattr(config, "AUDITORIA_USUARIOS", {"chefe"})
    monkeypatch.setattr(config, "COLETOR_USUARIOS", {"*"})
    assert permissoes.pode("Chefe", "auditoria")
    assert not permissoes.pode("joao", "auditoria")
    assert permissoes.pode("joao", "coletor")
    # Ações novas começam liberadas: nada muda até o admin bloquear.
    assert permissoes.pode("joao", "onu_remover")


def test_migra_formato_antigo(tmp_path):
    with open(config.PERMISSOES_PATH, "w", encoding="utf-8") as f:
        json.dump({"todos": {"coletor": False, "auditoria": False},
                   "usuarios": {"jose": {"nome": "José", "coletor": True, "visto": True}}, "historico": []}, f)
    assert permissoes.pode("jose", "coletor") and not permissoes.pode("jose", "auditoria")
    assert permissoes.pode("jose", "fin_ver")
    with open(config.PERMISSOES_PATH, encoding="utf-8") as f:
        assert "perfis" in json.load(f)


def test_perfil_excecao_e_admin(monkeypatch):
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    pid = permissoes.criar_perfil("chefe", "Instalador", {"onu_remover": False, "fin_ver": False})
    permissoes.visto("joao", "João")
    permissoes.definir_perfil("chefe", "joao", pid)
    assert not permissoes.pode("joao", "onu_remover")
    permissoes.definir_excecao("chefe", "joao", "fin_ver", True)
    assert permissoes.pode("joao", "fin_ver")
    # Igual ao perfil = sem exceção.
    permissoes.definir_excecao("chefe", "joao", "onu_remover", False)
    joao = next(u for u in permissoes.estado()["usuarios"] if u["usuario"] == "joao")
    assert joao["excecoes"] == {"fin_ver": True} and joao["perfil"] == pid
    permissoes.limpar_excecoes("chefe", "joao")
    assert not permissoes.pode("joao", "fin_ver")
    assert permissoes.pode("chefe", "onu_remover")
    with pytest.raises(permissoes.ErroPermissao):
        permissoes.definir_perfil("chefe", "chefe", pid)


def test_novo_tecnico_fica_no_padrao_do_momento():
    pid = permissoes.criar_perfil("a", "Restrito", {"fin_ver": False})
    permissoes.alterar_perfil("a", pid, padrao=True)
    permissoes.visto("novo", None)
    permissoes.alterar_perfil("a", "completo", padrao=True)
    assert not permissoes.pode("novo", "fin_ver")
    assert permissoes.pode("outro", "fin_ver")


def test_excluir_perfil_em_uso_ou_padrao():
    pid = permissoes.criar_perfil("a", "Plantão", {})
    permissoes.incluir("a", "maria", pid)
    with pytest.raises(permissoes.ErroPermissao):
        permissoes.excluir_perfil("a", pid)
    with pytest.raises(permissoes.ErroPermissao):
        permissoes.excluir_perfil("a", "completo")
    with pytest.raises(permissoes.ErroPermissao):
        permissoes.criar_perfil("a", "plantão", {})


def test_rotas_admin_e_bloqueio_no_servidor(monkeypatch):
    from app.deps import get_auth_context, get_current_session
    from app.main import app
    from types import SimpleNamespace

    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    c = TestClient(app)
    try:
        app.dependency_overrides[get_current_session] = lambda: sessao("joao")
        assert c.get("/permissoes").status_code == 403
        app.dependency_overrides[get_current_session] = lambda: sessao("chefe")
        r = c.post("/permissoes/perfis", json={"nome": "Instalador", "acoes": {"os_desfazer": False}})
        assert r.status_code == 200
        pid = next(p["id"] for p in r.json()["perfis"] if p["nome"] == "Instalador")
        assert c.post("/permissoes/tecnicos", json={"usuario": "x y"}).status_code == 422
        assert c.post("/permissoes/tecnicos", json={"usuario": "joao", "perfil": pid}).status_code == 200
        assert c.post("/permissoes/tecnicos", json={"usuario": "joao"}).status_code == 400
        r = c.put("/permissoes/tecnicos/excecao", json={"usuario": "chefe", "acao": "os_desfazer", "ligado": False})
        assert r.status_code == 400
        assert c.get("/permissoes").json()["historico"][0]["por"] == "chefe"
        # Rota protegida: 403 para quem está bloqueado.
        app.dependency_overrides[get_auth_context] = lambda: SimpleNamespace(session=sessao("joao"))
        r = c.post("/os/1/desfazer-resposta", json={"motivo": "teste"})
        assert r.status_code == 403 and "Desfazer etapa" in r.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_excecao_igual_ao_perfil_nao_aparece(monkeypatch):
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    permissoes.visto("joao", "João")
    ler = lambda: next(u for u in permissoes.estado()["usuarios"] if u["usuario"] == "joao")
    permissoes.definir_excecao("chefe", "joao", "tela_rede", True)
    assert ler()["excecoes"] == {"tela_rede": True}
    permissoes.alterar_perfil("chefe", permissoes.PERFIL_INICIAL, "tela_rede", True)
    assert ler()["excecoes"] == {} and ler()["acoes"]["tela_rede"]
    # Desfazer no perfil não tira o acesso que o técnico já tinha.
    permissoes.alterar_perfil("chefe", permissoes.PERFIL_INICIAL, "tela_rede", False)
    assert ler()["excecoes"] == {"tela_rede": True} and permissoes.pode("joao", "tela_rede")
