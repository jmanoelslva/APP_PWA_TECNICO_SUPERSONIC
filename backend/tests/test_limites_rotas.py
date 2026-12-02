"""Teto de tamanho nos parâmetros e falhas externas do Meu IP."""

import pytest
from fastapi.testclient import TestClient

from app.routers import ferramentas
from app.sessions import TechnicianSession


@pytest.fixture
def cliente():
    from app.deps import get_auth_context, get_current_session
    from app.main import app

    app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", "joao", "c", 1, 0)
    app.dependency_overrides[get_auth_context] = lambda: None
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.mark.parametrize("url", [
    "/clientes/busca?contrato=" + "9" * 5000,
    "/os/resumo-dia?data=" + "1" * 100,
    "/ferramentas/meu-ip?ip=" + "1" * 100,
])
def test_parametro_grande_recusado_com_422(cliente, url):
    assert cliente.get(url).status_code == 422


def test_meu_ip_com_tempo_esgotado_responde_502(cliente, monkeypatch):
    class _Sessao:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        def get(self, *a, **k):
            raise TimeoutError()

    monkeypatch.setattr(ferramentas, "IPIFY_API_KEY", "x")
    monkeypatch.setattr(ferramentas.aiohttp, "ClientSession", _Sessao)
    assert cliente.get("/ferramentas/meu-ip?ip=1.1.1.1").status_code == 502
