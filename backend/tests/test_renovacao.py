import asyncio
import time

from app import deps, renovacao, sessions


def test_renovacao_encerra_inativa_e_renova_ativa(monkeypatch):
    encerradas, consultadas = [], []

    async def viva(cookie):
        consultadas.append(cookie)
        return cookie != "morta"

    async def encerrar(usuario, cookie):
        encerradas.append(usuario)

    monkeypatch.setattr(renovacao, "_controllr_sessao_viva", viva)
    monkeypatch.setattr(renovacao, "encerrar_sessao_controllr", encerrar)
    monkeypatch.setattr(sessions, "_gravar", lambda: None)

    ativa = sessions.create_session("ativo", "ok")
    parada = sessions.create_session("parado", "ok2")
    parada.ultimo_uso = time.time() - 31 * 60
    morta = sessions.create_session("caiu", "morta")

    asyncio.run(renovacao.renovar_uma_vez())

    assert encerradas == ["parado"]
    assert [c for c in consultadas if c in ("ok", "ok2", "morta")] == ["ok", "morta"]
    assert sessions.get_session(ativa.session_id) is ativa and ativa.controllr_checked_at > 0
    assert sessions.get_session(parada.session_id) is None
    assert sessions.get_session(morta.session_id) is None


def test_inativa_respeita_30_minutos():
    s = sessions.TechnicianSession("x", "u", "c", time.time())
    agora = time.time()
    s.ultimo_uso = agora - 29 * 60
    assert not deps.inativa(s, agora)
    s.ultimo_uso = agora - 31 * 60
    assert deps.inativa(s, agora)
