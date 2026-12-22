"""Log do Controllr: só admin, filtros enviados e corpo como gravado."""

import json
from types import SimpleNamespace
from urllib.parse import parse_qs

import pytest
from fastapi.testclient import TestClient

from app import config
from app.routers.log_controllr import campos_do_corpo

LINHA = {"log_pk": 1, "log_date": "2026-12-22 10:00:00", "log_type": 0, "log_svc": 1, "log_code": 1106,
         "log_item": 10, "log_ref": "MARIA", "log_url": "controllrctl/client/update?token=abc",
         "log_body": "client_pk=10&client_password=segredo&vazio=", "user_username": "ana", "user_ip": "10.0.0.1",
         "client_pk": 10}


@pytest.fixture
def api(monkeypatch):
    from app.deps import get_auth_context
    from app.main import app

    enviados = []

    async def post(caminho, body=None):
        enviados.append((caminho, parse_qs(body)))
        return SimpleNamespace(success=True, results=[LINHA, {**LINHA, "client_pk": 99}], errors=[], total=80)

    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})

    def entrar(nome):
        ctx = SimpleNamespace(session=SimpleNamespace(username=nome), controllr=SimpleNamespace(call_api_post=post))
        app.dependency_overrides[get_auth_context] = lambda: ctx
        return TestClient(app)

    yield entrar, enviados
    app.dependency_overrides.clear()


def _where(enviados):
    return json.loads(enviados[-1][1]["where"][0])


def test_so_admin(api):
    entrar, enviados = api
    assert entrar("joao").get("/log-controllr").status_code == 403
    assert enviados == []


def test_geral_sem_data_fica_em_hoje(api):
    entrar, enviados = api
    r = entrar("chefe").get("/log-controllr", params={"area": "cliente", "busca": "maria"})
    assert r.status_code == 200
    assert enviados[-1][0] == "/web_auth/acl_log/list"
    w = _where(enviados)
    assert w[0]["field"] == "log_date" and w[0]["value"].endswith("00:00:00")
    assert [c["field"] for c in w[4]] == ["log_ref", "OR", "log_url", "OR", "log_body"]
    assert r.json()["mais"] is True


def test_cliente_filtra_e_descarta_outro(api):
    entrar, enviados = api
    r = entrar("chefe").get("/log-controllr", params={"client_pk": 10}).json()
    assert _where(enviados) == [{"field": "client_pk", "oper": 5, "value": 10}]
    assert len(r["eventos"]) == 1
    ev = r["eventos"][0]
    assert ev["acao"] == "Cliente - Atualizado" and ev["url"] == "controllrctl/client/update"
    assert ev["campos"] == [{"nome": "client_pk", "valor": "10"}, {"nome": "client_password", "valor": "segredo"}]


def test_corpo_sem_pares():
    assert campos_do_corpo('{"senha":"xyz"}') == [{"nome": "corpo", "valor": '{"senha":"xyz"}'}]
    assert campos_do_corpo(None) == []


def test_parametro_invalido(api):
    entrar, _ = api
    assert entrar("chefe").get("/log-controllr", params={"de": "ontem"}).status_code == 422
