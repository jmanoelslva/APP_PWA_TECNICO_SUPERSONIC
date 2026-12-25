import io
import json
import tarfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import audit, backup, campo_db, config, permissoes
from app.deps import get_current_session
from app.main import app
from app.routers import backup as rota
from app.sessions import TechnicianSession

SENHA = "senha-do-backup"


@pytest.fixture
def servidor(tmp_path, monkeypatch):
    """Monta um servidor numa pasta própria; chamar de novo com outro nome simula a reinstalação."""

    def montar(nome):
        raiz = tmp_path / nome
        (raiz / "config").mkdir(parents=True)
        (raiz / "logs").mkdir()
        monkeypatch.setattr(config, "CONFIG_DIR", str(raiz / "config"))
        monkeypatch.setattr(config, "BACKEND_ENV_PATH", str(raiz / "config/backend.env"))
        monkeypatch.setattr(config, "PERMISSOES_PATH", str(raiz / "config/permissoes.json"))
        monkeypatch.setattr(config, "MAPA_PROJETO_PATH", str(raiz / "config/projeto.kmz"))
        monkeypatch.setattr(config, "AVISOS_DADOS_DIR", str(raiz / "dados"))
        monkeypatch.setattr(config, "AUDIT_LOG_PATH", str(raiz / "logs/auditoria.jsonl"))
        monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(raiz / "logs/auditoria.jsonl"))
        monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
        permissoes.recarregar()
        return raiz

    return montar


def linha(quando, acao):
    return json.dumps({"quando": quando, "acao": acao}) + "\n"


def povoar(raiz):
    (raiz / "config/backend.env").write_text(
        'CONTROLLR_URL=https://antigo\nCORS_ALLOW_ORIGINS=https://antigo\nSESSOES_CHAVE=velha\n'
        'ADMIN_USUARIOS=dono\nCONTROLLR_CONSULTA_SENHA="a\\"b"\nLD_PRELOAD=/tmp/x.so\n', encoding="utf-8")
    (raiz / "config/install.conf").write_text("DOMINIO_SALVO=x")
    (raiz / "config/projeto.kmz").write_bytes(b"kmz")
    (raiz / "config/projeto.kmz.historico").mkdir()
    (raiz / "config/projeto.kmz.historico/historico.json").write_text("{}")
    (raiz / "logs/auditoria-2026-12.jsonl").write_text(linha("2026-12-01 08:00:00", "antiga"), encoding="utf-8")
    permissoes.incluir("chefe", "maria", "completo")
    campo_db.guardar_foto("cto:1", "geral", "image/jpeg", b"f" * 3_000_000, "maria")
    (raiz / "dados/inscricoes.json").write_text("{}")
    (raiz / "dados/sessoes.bin").write_bytes(b"sessao")


def gerar(raiz, senha=SENHA):
    backup.definir_senha(senha)
    arquivo = raiz.parent / f"{raiz.name}.bkp"
    backup.gerar_em(arquivo)
    return arquivo


def test_ciclo_em_instalacao_nova(servidor, tmp_path):
    antigo = servidor("antigo")
    povoar(antigo)
    arquivo = gerar(antigo)
    assert b"DOMINIO" not in arquivo.read_bytes() and b"maria" not in arquivo.read_bytes()

    novo = servidor("novo")
    (novo / "config/backend.env").write_text(
        "CONTROLLR_URL=https://novo\nCORS_ALLOW_ORIGINS=https://novo\nSESSOES_CHAVE=nova\nADMIN_USUARIOS=chefe\n", encoding="utf-8")
    (novo / "logs/auditoria-2026-12.jsonl").write_text(linha("2026-12-25 09:00:00", "nova"), encoding="utf-8")
    pasta = tmp_path / "aberto"
    manifesto = backup.abrir(arquivo, SENHA, pasta)
    resumo = backup.conferir(pasta, manifesto)
    assert resumo["fotos"] == 1 and resumo["projeto"] and resumo["tecnicos"] == 1
    assert not (pasta / "config/install.conf").exists() and not (pasta / "dados/sessoes.bin").exists()
    backup.importar(pasta, manifesto, SENHA, "chefe")

    env = backup.ler_env((novo / "config/backend.env").read_text(encoding="utf-8"))
    assert env["CONTROLLR_URL"] == env["CORS_ALLOW_ORIGINS"] == "https://novo" and env["SESSOES_CHAVE"] == "nova"
    assert env["CONTROLLR_CONSULTA_SENHA"] == '"a\\"b"' and "LD_PRELOAD" not in env
    # Quem importou continua admin.
    assert env["ADMIN_USUARIOS"] == "dono,chefe"
    assert "maria" in {u["usuario"] for u in permissoes.estado()["usuarios"]}
    foto = campo_db.linha("SELECT * FROM fotos")
    assert (novo / "dados/fotos" / foto["arquivo"]).stat().st_size == 3_000_000
    acoes = [json.loads(x)["acao"] for x in (novo / "logs/auditoria-2026-12.jsonl").read_text().splitlines()]
    assert acoes == ["antiga", "nova"]
    # Instalação nova passa a usar a senha do backup, e há cópia do estado anterior.
    assert backup.ler_chave() and backup.abrir(backup.copia_anterior(), SENHA, tmp_path / "anterior")


def test_senha_errada_e_adulteracao(servidor, tmp_path):
    raiz = servidor("a")
    povoar(raiz)
    arquivo = gerar(raiz)
    original = arquivo.read_bytes()
    with pytest.raises(backup.ErroBackup, match="incorreta"):
        backup.abrir(arquivo, "outra-senha-qualquer", tmp_path / "x")
    meio = bytearray(original)
    meio[len(meio) // 2] ^= 1
    for alterado in (bytes(meio), original[:-1], original[:-200], original + b"x"):
        arquivo.write_bytes(alterado)
        with pytest.raises(backup.ErroBackup, match="alterado"):
            backup.abrir(arquivo, SENHA, tmp_path / "x")
        assert not (tmp_path / "x").exists()
    arquivo.write_bytes(b"qualquer coisa")
    with pytest.raises(backup.ErroBackup, match="não é um backup"):
        backup.abrir(arquivo, SENHA, tmp_path / "x")


def test_blocos_no_limite_e_corte_exato():
    material = backup._derivar(SENHA, b"s" * 16)
    for tamanho in (0, 1, backup.BLOCO, backup.BLOCO + 1, 3 * backup.BLOCO):
        saida = io.BytesIO()
        c = backup._Cifrador(saida, b"s" * 16, material)
        c.write(b"z" * tamanho)
        c.fechar()
        assert backup._Decifrador(io.BytesIO(saida.getvalue()), SENHA).read(tamanho + 1) == b"z" * tamanho
    # Sem o último bloco (corte exato na divisa) também é recusado.
    cortado = saida.getvalue()[: backup._CABECALHO + 2 * (backup.BLOCO + 16)]
    with pytest.raises(backup.ErroBackup):
        backup._Decifrador(io.BytesIO(cortado), SENHA).read(3 * backup.BLOCO)


@pytest.mark.parametrize("nome, tipo", [("../fora.json", tarfile.REGTYPE), ("config/install.conf", tarfile.REGTYPE),
                                        ("dados/fotos/a.jpg", tarfile.SYMTYPE), ("/etc/passwd", tarfile.REGTYPE)])
def test_item_nao_reconhecido(tmp_path, nome, tipo):
    destino = tmp_path / "ruim.bkp"
    with destino.open("wb") as f:
        c = backup._Cifrador(f, b"s" * 16, backup._derivar(SENHA, b"s" * 16))
        with tarfile.open(fileobj=c, mode="w|gz") as tar:
            info = tarfile.TarInfo(nome)
            info.type, info.linkname = tipo, "/etc/passwd" if tipo == tarfile.SYMTYPE else ""
            tar.addfile(info)
        c.fechar()
    with pytest.raises(backup.ErroBackup, match="não reconhecido"):
        backup.abrir(destino, SENHA, tmp_path / "x")


def test_outra_empresa_e_versao_mais_nova(servidor, tmp_path, monkeypatch):
    raiz = servidor("a")
    povoar(raiz)
    pasta = tmp_path / "x"
    manifesto = backup.abrir(gerar(raiz), SENHA, pasta)
    with pytest.raises(backup.ErroBackup, match="outra empresa"):
        backup.conferir(pasta, {**manifesto, "empresa": "OUTRA"})
    with pytest.raises(backup.ErroBackup, match="Atualize"):
        backup.conferir(pasta, {**manifesto, "versao": "99.0.0"})


def test_rotas(servidor, monkeypatch):
    raiz = servidor("a")
    povoar(raiz)
    (raiz / "config/backend.env").write_text("ADMIN_USUARIOS=chefe\n")

    async def login(_url, _usuario, senha):
        return SimpleNamespace(success=senha == "certa", cookie_header=None, indisponivel=False)

    monkeypatch.setattr(rota.ControllrLogin, "login", login)
    monkeypatch.setattr(rota.limite_login, "_falhas", {})
    monkeypatch.delenv("INVOCATION_ID", raising=False)
    como = {"nome": "maria"}
    app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", como["nome"], "c", 0)
    c = TestClient(app)
    try:
        assert c.get("/backup").status_code == 403
        assert c.put("/backup/arquivo", content=b"x").status_code == 403
        como["nome"] = "chefe"
        assert c.get("/backup").json()["senha_definida"] is False
        assert c.post("/backup/gerar", json={"senha_usuario": "certa"}).status_code == 400
        assert c.put("/backup/senha", json={"senha_usuario": "certa", "senha": "curta"}).status_code == 400
        assert c.put("/backup/senha", json={"senha_usuario": "errada", "senha": SENHA}).status_code == 400
        assert backup.ler_chave() is None
        assert c.put("/backup/senha", json={"senha_usuario": "certa", "senha": SENHA}).status_code == 200
        gerado = c.post("/backup/gerar", json={"senha_usuario": "certa"}).json()
        assert gerado["nome"].startswith("supersonic-tecnico-")
        estado = c.get("/backup").json()
        # Baixar pela tela não conta como envio ao MEGA.
        assert estado["download"]["usuario"] == "chefe" and estado["diario"] is None
        conteudo = c.get("/backup/baixar", params={"token": gerado["token"]}).content
        assert len(conteudo) == gerado["tamanho"]
        assert c.get("/backup/baixar", params={"token": "x"}).status_code == 404

        assert c.post("/backup/importar", json={"senha_usuario": "certa"}).status_code == 409
        assert c.put("/backup/arquivo", content=conteudo).json() == {"tamanho": len(conteudo)}
        assert c.post("/backup/conferir", json={"senha": "errada"}).status_code == 400
        assert c.post("/backup/conferir", json={"senha": SENHA}).json()["fotos"] == 1
        assert c.post("/backup/importar", json={"senha_usuario": "errada"}).status_code == 400
        assert c.post("/backup/importar", json={"senha_usuario": "certa"}).json() == {"reiniciando": False}
        estado = c.get("/backup").json()
        assert estado["copia_anterior"] and estado["importacao"]["usuario"] == "chefe"
        # Nada decifrado fica no servidor.
        assert not list(backup.pasta_trabalho().glob("conferido-*")) and not (backup.pasta_trabalho() / "recebido.bkp").exists()
        registros = Path(raiz / "logs").glob("*.jsonl")
        texto = "".join(a.read_text(encoding="utf-8") for a in registros)
        assert "backup.importar" in texto and SENHA not in texto and "certa" not in texto.replace("incorreta", "")
    finally:
        app.dependency_overrides.clear()
