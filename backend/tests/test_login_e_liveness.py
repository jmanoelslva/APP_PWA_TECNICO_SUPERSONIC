"""Limite de login, rota /auth/login e conferência da sessão no Controllr."""

import asyncio

import aiohttp
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import deps, limite_login, sessions
from app.brbyteapi.controllr.login import ControllrLoginResult
from app.routers import auth


@pytest.fixture
def limite(monkeypatch):
    monkeypatch.setattr(limite_login, "_falhas", {})
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_PAR", 3)
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_IP", 10)
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_USUARIO", 8)
    monkeypatch.setattr(limite_login, "LOGIN_BLOQUEIO_MINUTOS", 5)


def test_bloqueia_par_apos_tentativas(limite):
    for _ in range(3):
        assert not limite_login.bloqueado("10.0.0.1", "joao")
        limite_login.falhou("10.0.0.1", "joao")
    assert limite_login.bloqueado("10.0.0.1", "JOAO ")
    # Outro IP com outro usuário segue livre.
    assert not limite_login.bloqueado("10.0.0.2", "maria")


def test_ipv6_conta_pelo_64(limite):
    for final in ("1", "2", "3"):
        limite_login.falhou(f"2804:7ce0:1:2::{final}", "joao")
    assert limite_login.bloqueado("2804:7ce0:1:2::ffff", "joao")
    assert not limite_login.bloqueado("2804:7ce0:1:3::1", "maria")


def test_acerto_zera_so_o_par(limite):
    for _ in range(3):
        limite_login.falhou("10.0.0.1", "joao")
    limite_login.acertou("10.0.0.1", "joao")
    assert not limite_login.bloqueado("10.0.0.1", "joao")
    assert limite_login._falhas.get(limite_login._chave_ip("10.0.0.1"))


def test_teto_de_chaves(limite, monkeypatch):
    monkeypatch.setattr(limite_login, "_MAX_CHAVES", 30)
    for i in range(50):
        limite_login.falhou(f"10.0.{i}.1", f"u{i}")
    assert len(limite_login._falhas) <= 30 + 3


@pytest.fixture
def cliente_login(limite, monkeypatch):
    from app.main import app

    monkeypatch.setattr(sessions, "_sessions", {})
    monkeypatch.setattr(sessions, "_fernet", None)
    monkeypatch.setattr(auth, "registrar_auditoria", lambda *a, **k: None)
    resultado = {"valor": ControllrLoginResult(success=False)}

    async def falso(url, usuario, senha):
        return resultado["valor"]

    monkeypatch.setattr(auth.ControllrLogin, "login", falso)
    return TestClient(app), resultado


def test_login_errado_conta_e_bloqueia(cliente_login):
    cliente, _ = cliente_login
    for _ in range(3):
        assert cliente.post("/auth/login", json={"username": "joao", "password": "x"}).json()["success"] is False
    msg = cliente.post("/auth/login", json={"username": "joao", "password": "x"}).json()["message"]
    assert "Excesso de tentativas" in msg


def test_controllr_fora_nao_conta_tentativa(cliente_login):
    cliente, resultado = cliente_login
    resultado["valor"] = ControllrLoginResult(success=False, indisponivel=True)
    for _ in range(5):
        msg = cliente.post("/auth/login", json={"username": "joao", "password": "x"}).json()["message"]
        assert "indisponível" in msg
    assert limite_login._falhas == {}


def test_login_certo_grava_sessao_e_cookie(cliente_login):
    cliente, resultado = cliente_login
    resultado["valor"] = ControllrLoginResult(success=True, cookie_header="BRBOSCookie=abc")
    r = cliente.post("/auth/login", json={"username": "joao", "password": "y"})
    assert r.json()["success"] is True
    sid = r.cookies.get(auth.SESSION_COOKIE_NAME)
    assert sid and sessions.get_session(sid).controllr_cookie == "BRBOSCookie=abc"


@pytest.fixture
def sessao(monkeypatch):
    monkeypatch.setattr(sessions, "_sessions", {})
    monkeypatch.setattr(sessions, "_fernet", None)
    return sessions.create_session("joao", "BRBOSCookie=abc")


def test_sessao_encerrada_no_controllr_desloga(sessao, monkeypatch):
    encerradas = []

    async def morta(cookie):
        return False

    async def encerrar(usuario, cookie):
        encerradas.append(usuario)

    monkeypatch.setattr(deps, "_controllr_sessao_viva", morta)
    monkeypatch.setattr(deps, "encerrar_sessao_controllr", encerrar)
    with pytest.raises(HTTPException) as erro:
        asyncio.run(deps.get_current_session(sessao.session_id))
    assert erro.value.status_code == 401
    assert encerradas == ["joao"] and sessions.get_session(sessao.session_id) is None


def test_sessao_viva_so_confere_no_intervalo(sessao, monkeypatch):
    chamadas = []

    async def viva(cookie):
        chamadas.append(cookie)
        return True

    monkeypatch.setattr(deps, "_controllr_sessao_viva", viva)
    asyncio.run(deps.get_current_session(sessao.session_id))
    asyncio.run(deps.get_current_session(sessao.session_id))
    assert len(chamadas) == 1


def test_falha_de_rede_nao_desloga(monkeypatch):
    def quebrada():
        raise aiohttp.ClientError("rede")

    monkeypatch.setattr(deps.sessao_http, "obter", quebrada)
    assert asyncio.run(deps._controllr_sessao_viva("c")) is True


def test_sessao_http_sem_cookie_jar():
    from app.brbyteapi import sessao_http

    async def usar():
        s = sessao_http.obter()
        assert sessao_http.obter() is s
        assert isinstance(s.cookie_jar, aiohttp.DummyCookieJar)
        await sessao_http.fechar()
        assert s.closed

    asyncio.run(usar())


@pytest.mark.parametrize(("status", "viva"), [(401, False), (403, False), (500, True), (503, True)])
def test_so_recusa_de_autenticacao_desloga(monkeypatch, status, viva):
    class Resposta:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

    Resposta.status = status
    monkeypatch.setattr(deps.sessao_http, "obter", lambda: type("S", (), {"post": lambda self, *a, **k: Resposta()})())
    assert asyncio.run(deps._controllr_sessao_viva("c")) is viva
