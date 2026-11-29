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
