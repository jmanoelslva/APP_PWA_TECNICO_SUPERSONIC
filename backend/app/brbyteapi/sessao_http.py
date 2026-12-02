"""ClientSession única por processo para o Controllr. Sem cookie jar: o cookie de cada técnico vai no cabeçalho e
nunca fica guardado entre técnicos."""

import asyncio

from aiohttp import ClientSession, DummyCookieJar

_sessao: ClientSession | None = None
_laco: asyncio.AbstractEventLoop | None = None


def obter() -> ClientSession:
    global _sessao, _laco
    laco = asyncio.get_running_loop()
    # Laço novo (testes) ou sessão fechada: cria outra.
    if _sessao is None or _sessao.closed or _laco is not laco:
        _sessao = ClientSession(cookie_jar=DummyCookieJar())
        _laco = laco
    return _sessao


async def fechar() -> None:
    global _sessao, _laco
    if _sessao is not None and not _sessao.closed:
        await _sessao.close()
    _sessao = None
    _laco = None
