"""Cadastro do cliente só com conexões habilitadas (cpe_status 1)."""

import json
from types import SimpleNamespace
from urllib.parse import parse_qs

from fastapi.testclient import TestClient

from app.brbyteapi.controllr import AsyncControllr
from app.sessions import TechnicianSession


def test_detalhe_pede_so_conexoes_habilitadas(monkeypatch):
    from app.deps import get_current_session
    from app.main import app

    enviados = []
    vazio = SimpleNamespace(success=True, results=[], total=0, errors=None)

    async def client_list(self, body=None, **_):
        return SimpleNamespace(success=True, results=[{"client_pk": 5, "client_complete_name": "X"}], total=1, errors=None)

    async def cpe_list_combo(self, body=None, **_):
        enviados.append(body)
        return vazio

    async def qualquer(self, *_, **__):
        return vazio

    monkeypatch.setattr(AsyncControllr, "client_list", client_list)
    monkeypatch.setattr(AsyncControllr, "cpe_list_combo", cpe_list_combo)
    monkeypatch.setattr(AsyncControllr, "call_api_post", qualquer)
    monkeypatch.setattr(AsyncControllr, "phone_list", qualquer)
    app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", "joao", "c", 1, 0)
    try:
        assert TestClient(app).get("/clientes/5").status_code == 200
    finally:
        app.dependency_overrides.clear()

    where = json.loads(parse_qs(enviados[0])["where"][0])
    assert any(c.get("field") == "cpe_status" and c.get("value") == 1 for c in _condicoes(where))


def _condicoes(where):
    if isinstance(where, dict):
        yield where
        for v in where.values():
            yield from _condicoes(v)
    elif isinstance(where, list):
        for v in where:
            yield from _condicoes(v)


def _cliente(monkeypatch, **metodos):
    from app.deps import get_current_session
    from app.main import app

    for nome, metodo in metodos.items():
        monkeypatch.setattr(AsyncControllr, nome, metodo)
    monkeypatch.setitem(app.dependency_overrides, get_current_session, lambda: TechnicianSession("s", "joao", "c", 1, 0))
    return TestClient(app)


def _responde(success=True, results=()):
    async def metodo(self, *_, **__):
        return SimpleNamespace(success=success, results=list(results), total=0, errors=None)

    return metodo


def test_detalhe_informa_as_listas_que_falharam(monkeypatch):
    cliente = _cliente(monkeypatch, client_list=_responde(results=[{"client_pk": 5}]), cpe_list_combo=_responde(),
                       call_api_post=_responde(False), phone_list=_responde())
    assert cliente.get("/clientes/5").json()["falhas"] == ["enderecos"]


def test_busca_recusada_nao_vira_nada_encontrado(monkeypatch):
    cliente = _cliente(monkeypatch, client_list=_responde(False))
    assert cliente.get("/clientes/busca", params={"nome": "maria"}).status_code == 400
    cliente = _cliente(monkeypatch, client_list=_responde())
    assert cliente.get("/clientes/busca", params={"nome": "maria"}).json()["results"] == []


class Cpe:
    def __init__(self, username):
        self.username = username

    def model_dump(self, **_):
        return {"username": self.username}


def test_conexao_exata_nao_traz_parecidas(monkeypatch):
    cliente = _cliente(monkeypatch, cpe_list=_responde(results=[Cpe("Joao_Silva"), Cpe("joaoXsilva")]))
    r = cliente.get("/cpe/busca", params={"username": "joao_silva", "exato": "true"}).json()["results"]
    assert r == [{"username": "Joao_Silva"}]


def test_busca_por_usuario_avisa_que_ha_mais(monkeypatch):
    def buscar(quantos):
        cliente = _cliente(monkeypatch, cpe_list=_responde(results=[Cpe(f"maria{i:02d}") for i in range(quantos)]))
        return cliente.get("/cpe/busca", params={"username": "maria"}).json()

    cheia, exata = buscar(16), buscar(15)
    assert len(cheia["results"]) == 15 and cheia["mais"] is True
    assert len(exata["results"]) == 15 and exata["mais"] is False
