"""Serviço de envio do backup (envio/) e as rotas dele na tela. O rclone é simulado por uma pasta em memória."""

import base64
import datetime as dt
import json
import os
import struct
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import config, envio_backup, permissoes
from app.deps import get_current_session
from app.main import app
from app.routers import backup as rota
from app.sessions import TechnicianSession

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "envio"))
import envia_backup as envio  # noqa: E402
import mega  # noqa: E402
import nuvem  # noqa: E402
import painel_backup as painel  # noqa: E402

DIA = dt.datetime(2026, 12, 25, 6, 40)


@pytest.fixture
def servico(tmp_path, monkeypatch):
    for p in ("contas", "estado", "gerado", "firmwares"):
        (tmp_path / p).mkdir()
    (tmp_path / "chave").write_text("x")
    monkeypatch.setattr(nuvem, "PASTA_CONFIG", tmp_path / "contas")
    monkeypatch.setattr(nuvem, "PAUSA_S", 0)
    monkeypatch.setattr(mega, "marcar", lambda *_: None)
    for nome, valor in {"GERADO": "gerado", "ESTADO": "estado/estado.json", "PEDIDO": "estado/agora", "FAZER": "estado/fazer.json",
                        "AJUSTES": "contas/ajustes.json", "CHAVE_APP": "chave", "FIRMWARES": "firmwares"}.items():
        monkeypatch.setattr(envio, nome, tmp_path / valor)
    monkeypatch.setattr(painel, "_com_trava", lambda acao, d: acao(d) or {"ok": True})
    remoto, fora = {}, set()

    def rclone(*a, conta, entrada=None, limite_s=120):
        if a[0] == "obscure":
            return "oculta\n"
        tipo = "prova" if conta.name == "prova.conf" else conta.stem.removeprefix("rclone-")
        if tipo in fora:
            raise nuvem.Falha("Sem conexão com o destino.")
        pasta = remoto.setdefault(tipo, {})
        if a[0] == "copyto":
            pasta[a[2].rsplit("/", 1)[1]] = Path(a[1]).stat().st_size
        elif a[0] == "deletefile":
            del pasta[a[1].rsplit("/", 1)[1]]
        elif a[0] == "lsjson":
            return json.dumps([{"Name": n, "Size": t} for n, t in pasta.items()])
        elif a[0] == "about":
            return '{"free": 5}'
        return ""

    monkeypatch.setattr(nuvem, "_rclone", rclone)

    def gerar(dia, conteudo=b"cifrado"):
        for velho in (tmp_path / "gerado").iterdir():
            velho.unlink()
        (tmp_path / "gerado" / f"backup-{dia}.bkp").write_bytes(conteudo)
        (tmp_path / "gerado" / "pronto").touch()

    return SimpleNamespace(raiz=tmp_path, remoto=remoto, fora=fora, gerar=gerar)


def pedir(acao, **dados):
    return painel.atender(json.dumps({**dados, "acao": acao}))


def test_envia_guarda_as_ultimas_e_nao_toca_no_resto(servico):
    assert pedir("mega", email="a@b.co", senha="s") == {"destino": "mega"}
    pedir("ajustes", destino="mega", hora=5, manter=2)
    servico.remoto["mega"] = {"dados-2026-12-20_0540.tar.gz": 1}
    (servico.raiz / "firmwares" / "onu.bin").write_bytes(b"fw")
    for n in (23, 24, 25):
        servico.gerar(f"2026-12-{n}")
        agora = DIA.replace(day=n)
        assert envio.preparar(agora) == ["servidor", "mega"]
        assert envio.main(agora)
        assert envio.preparar(agora) == []
    # Firmware igual não é enviado de novo.
    assert sorted(servico.remoto["mega"]) == ["backup-2026-12-24.bkp", "backup-2026-12-25.bkp", "dados-2026-12-20_0540.tar.gz", "firmwares-2026-12-23.tar.gz"]
    e = pedir("estado")
    assert e["destinos"]["mega"]["copias"] == 2 and e["destinos"]["mega"]["free"] == 5 and not e["andamento"]


def test_falha_num_destino_nao_impede_o_outro_e_repete(servico):
    pedir("mega", email="a@b.co", senha="s")
    pedir("ftp", servidor="192.0.2.1", porta=21, usuario="u", senha="s", seguro=True)
    servico.fora.add("mega")
    servico.gerar("2026-12-25")
    assert envio.preparar(DIA) and not envio.main(DIA)
    d = pedir("estado")["destinos"]
    assert d["mega"]["erro"] and d["ftp"]["quando"] and "erro" not in d["ftp"]
    assert envio.preparar(DIA.replace(hour=7)) == ["mega"]


def test_sem_arquivo_gerado_registra_e_sem_senha_nao_roda(servico):
    assert envio.preparar(DIA) == ["servidor"] and not envio.main(DIA)
    assert "não foi gerado" in pedir("estado")["destinos"]["servidor"]["erro"]
    assert envio.preparar(DIA.replace(hour=4)) == []
    assert pedir("agora") == {"ok": True}
    assert envio.preparar(DIA.replace(hour=4)) == ["servidor"]
    (servico.raiz / "chave").unlink()
    assert envio.preparar(DIA) == [] and "senha de backup" in pedir("agora")["erro"]


def test_contas(servico):
    pedir("mega", email="a@b.co", senha="s")
    assert "já está conectada" in pedir("mega", email="A@b.co", senha="s")["erro"]
    assert pedir("mega", email="c@b.co", senha="s") == {"destino": "mega-2"}
    assert "inválido" in pedir("ftp", servidor="x/y", porta=21, usuario="u", senha="s")["erro"]
    assert "horário válido" in pedir("ajustes", destino="mega", hora=30, manter=7)["erro"]
    assert pedir("desconectar", destino="mega") == {"ok": True}
    assert list(pedir("estado")["contas"]) == ["mega-2"]
    # Nenhum segredo sai pela resposta.
    assert "oculta" not in json.dumps(pedir("estado"))
    assert "erro" in pedir("desconectar", destino="../../x") and "erro" in painel.atender("lixo")


def test_impressao_do_mega_confere_com_o_sdk(tmp_path):
    arq = tmp_path / "a"
    arq.write_bytes(bytes(i % 256 for i in range(20000)))
    os.utime(arq, (1, 1))
    assert struct.unpack("<4i", base64.urlsafe_b64decode(mega.impressao(arq) + "==")[:16]) == (-1424885571, 1204627086, 1194313128, -177560448)


def test_rotas(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    permissoes.recarregar()
    pedidos = []

    def falso(acao, limite_s=0, **dados):
        pedidos.append((acao, dados))
        if dados.get("destino") == "drive":
            raise envio_backup.FalhaEnvio("Esta conta não está conectada.")
        return {"destino": "mega"}

    async def login(_url, _usuario, senha):
        return SimpleNamespace(success=senha == "certa", cookie_header=None, indisponivel=False)

    registros = []
    monkeypatch.setattr(envio_backup, "pedir", falso)
    monkeypatch.setattr(rota.ControllrLogin, "login", login)
    monkeypatch.setattr(rota.limite_login, "_falhas", {})
    monkeypatch.setattr(rota, "registrar_auditoria", lambda _r, _s, acao, alvo: registros.append((acao, alvo)))
    como = {"nome": "maria"}
    app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", como["nome"], "c", 0)
    c = TestClient(app)
    conta = {"tipo": "mega", "email": "a@b.co", "senha": "segredo", "senha_usuario": "certa"}
    try:
        assert c.post("/backup/envio/agora").status_code == 403 and c.post("/backup/envio/conta", json=conta).status_code == 403
        como["nome"] = "chefe"
        assert "instalador" in c.get("/backup").json()["envio"]["falha"]
        assert c.post("/backup/envio/conta", json={**conta, "senha_usuario": "errada"}).status_code == 400 and not pedidos
        assert c.post("/backup/envio/conta", json=conta).json() == {"destino": "mega"}
        assert c.put("/backup/envio/ajustes", json={"destino": "mega", "hora": 24, "manter": 7, "senha_usuario": "certa"}).status_code == 422
        r = c.post("/backup/envio/desconectar", json={"destino": "drive", "senha_usuario": "certa"})
        assert r.status_code == 400 and "não está conectada" in r.json()["detail"]
        assert registros == [("backup.conectar", {"descricao": "mega: a@b.co"})]
    finally:
        app.dependency_overrides.clear()
