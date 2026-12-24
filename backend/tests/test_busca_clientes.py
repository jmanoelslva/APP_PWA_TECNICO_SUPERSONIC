import json
from types import SimpleNamespace
from urllib.parse import parse_qs

from fastapi.testclient import TestClient

from app.brbyteapi.controllr import AsyncControllr
from app.routers.clientes import _variantes_documento
from app.sessions import TechnicianSession


def test_variantes_documento_cpf_e_cnpj():
    assert _variantes_documento("12345678900") == ["12345678900", "123.456.789-00"]
    assert _variantes_documento("12345678000190") == ["12345678000190", "12.345.678/0001-90"]


def test_trecho_de_documento_vai_sem_mascara():
    assert _variantes_documento("026906") == ["026906"]


def _buscar_nome(monkeypatch, quantos):
    from app.deps import get_current_session
    from app.main import app

    # Nome em ordem inversa ao client_pk.
    base = [{"client_pk": pk, "client_status": 0, "client_complete_name": f"MARIA {99 - pk:02d}"} for pk in range(1, quantos + 1)]

    async def client_list(self, body=None, **_):
        dados = parse_qs(body)
        where = json.loads(dados["where"][0])
        um = [c for c in base if f'"client.client_pk"' in json.dumps(where) and f': {c["client_pk"]}}}' in json.dumps(where)]
        achados = um[:1] if '"client.client_pk"' in json.dumps(where) else base[: int(dados["limit"][0])]
        return SimpleNamespace(success=True, results=achados, total=len(base), errors=None)

    async def cpe_list_combo(self, *_, **__):
        return SimpleNamespace(success=True, results=[], total=0, errors=None)

    monkeypatch.setattr(AsyncControllr, "client_list", client_list)
    monkeypatch.setattr(AsyncControllr, "cpe_list_combo", cpe_list_combo)
    monkeypatch.setitem(app.dependency_overrides, get_current_session, lambda: TechnicianSession("s", "joao", "c", 1, 0))
    return TestClient(app).get("/clientes/busca", params={"nome": "maria"}).json()


def test_busca_por_nome_em_ordem_e_avisa_que_ha_mais(monkeypatch):
    r = _buscar_nome(monkeypatch, 20)
    nomes = [c["cliente"]["client_complete_name"] for c in r["results"]]
    assert len(nomes) == 15 and nomes == sorted(nomes) and r["mais"] is True
    assert _buscar_nome(monkeypatch, 15)["mais"] is False
