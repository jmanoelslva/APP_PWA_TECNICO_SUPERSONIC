from types import SimpleNamespace

from fastapi.testclient import TestClient

from app import audit, config
from app.sessions import TechnicianSession


def test_nome_da_rede_guardado_no_app_e_na_auditoria(tmp_path, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    monkeypatch.setattr(config, "WIFI_NOMES_PATH", str(tmp_path / "wifi_nomes.json"))
    monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(tmp_path / "auditoria.jsonl"))
    monkeypatch.setattr(audit, "_ultimo_mes_limpo", None)
    antes = {"cpe_pk": 9, "client_complete_name": "Maria", "cpe_username": "maria",
             "cpe_wifi_encryption_type": 2, "cpe_wifi_encryption_password": "senha1"}
    enviados = []

    async def falso_post(self, caminho, body):
        return SimpleNamespace(success=True, results=[antes])

    async def falso_update(self, body):
        enviados.append(body)
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "cpe_update", falso_update)
    app.dependency_overrides[get_current_session] = lambda: TechnicianSession(
        session_id="s", username="joao", controllr_cookie="x", created_at=0)
    try:
        c = TestClient(app)
        assert c.get("/cpe/9/wifi-nome").json()["nome_rede"] is None
        mesmo = {"wifi_encryption_type": 2, "wifi_encryption_password": "senha1"}
        assert c.put("/cpe/9/wifi", json={**mesmo, "nome_rede": " CASA_MARIA "}).status_code == 200
        assert c.get("/cpe/9/wifi-nome").json()["nome_rede"] == "CASA_MARIA"
        # Sem mudança: sem novo registro.
        assert c.put("/cpe/9/wifi", json={**mesmo, "nome_rede": "CASA_MARIA"}).status_code == 200
        assert c.put("/cpe/9/wifi", json={**mesmo, "nome_rede": "x" * 33}).status_code == 422
    finally:
        app.dependency_overrides.clear()

    assert all("CASA_MARIA" not in b for b in enviados)  # o nome não vai para o Controllr
    (ev,), _ = audit.consultar()
    assert ev["alvo"]["nome_rede"] == "CASA_MARIA" and "nome_rede_anterior" not in ev["alvo"]
