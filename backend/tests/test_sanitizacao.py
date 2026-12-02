import asyncio

from app.brbyteapi.base import BrByteAPIBase


class RespostaFalsa:
    status = 200

    def __init__(self, corpo: bytes):
        self.corpo = corpo

    async def read(self) -> bytes:
        return self.corpo


def test_sanitizacao_mantem_barra_escapada_e_tira_escape_invalido():
    corpo = rb'{"success": true, "results": [{"url": "http:\/\/x\/a", "obs": "linha\qerrada"}]}'
    r = asyncio.run(BrByteAPIBase()._BrByteAPIBase__process_and_sanitize_response(RespostaFalsa(corpo)))
    assert r.success
    assert r.results[0]["url"] == "http://x/a" and r.results[0]["obs"] == "linhaerrada"
