"""Suportes fechados: só admin, só fechados no período."""

import json
from types import SimpleNamespace
from urllib.parse import parse_qs

import pytest
from fastapi.testclient import TestClient

from app import config

FECHADO = {"ticket_pk": 1, "ticket_date_close": "2026-12-22 10:00:00", "client_complete_name": "MARIA", "client_doc1": "1"}
PERIODO = {"de": "2026-12-01", "ate": "2026-12-24"}


@pytest.fixture
def api(monkeypatch):
    from app.deps import get_auth_context
    from app.main import app

    enviados = []

    async def ticket_list(body):
        enviados.append(parse_qs(body))
        return SimpleNamespace(success=True, results=[FECHADO, {"ticket_pk": 2, "ticket_date_close": None}], errors=[], total=80)

    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})

    def entrar(nome):
        ctx = SimpleNamespace(session=SimpleNamespace(username=nome), controllr=SimpleNamespace(ticket_list=ticket_list))
        app.dependency_overrides[get_auth_context] = lambda: ctx
        return TestClient(app)

    yield entrar, enviados
    app.dependency_overrides.clear()


def test_so_admin(api):
    entrar, enviados = api
    assert entrar("joao").get("/suporte/fechados", params=PERIODO).status_code == 403
    assert enviados == []


def test_periodo_busca_e_sem_abertos(api):
    entrar, enviados = api
    r = entrar("chefe").get("/suporte/fechados", params={**PERIODO, "busca": " maria "}).json()
    assert [t["ticket_pk"] for t in r["results"]] == [1] and r["mais"] is True
    assert "client_doc1" not in r["results"][0]
    where = json.loads(enviados[0]["where"][0])
    valores = [c.get("value") for c in where if isinstance(c, dict)]
    assert "2026-12-01 00:00:00" in valores and "2026-12-24 23:59:59" in valores
    assert [c["value"] for c in where[-1] if "value" in c] == ["%maria%"] * 3
