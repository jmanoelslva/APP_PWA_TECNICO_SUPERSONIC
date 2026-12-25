import pytest

from app import config, permissoes


@pytest.fixture(autouse=True)
def permissoes_isoladas(tmp_path, monkeypatch):
    """Cada teste com o próprio permissoes.json e banco de campo, sem admin."""
    monkeypatch.setattr(config, "PERMISSOES_PATH", str(tmp_path / "permissoes.json"))
    monkeypatch.setattr(config, "CONFIG_DIR", str(tmp_path))
    monkeypatch.setattr(config, "BACKEND_ENV_PATH", str(tmp_path / "backend.env"))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", set())
    monkeypatch.setattr(config, "AVISOS_DADOS_DIR", str(tmp_path / "dados"))
    permissoes.recarregar()
    yield
    permissoes.recarregar()
