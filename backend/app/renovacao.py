"""Mantém viva no Controllr a sessão do técnico em uso: o lease dele expira em 10 min sem chamadas."""

import asyncio
import logging
import time

from .config import CONTROLLR_RENOVACAO_SEGUNDOS
from .deps import _controllr_sessao_viva, encerrar_sessao_controllr, inativa
from .sessions import delete_session, listar

logger = logging.getLogger(__name__)


async def renovar_uma_vez() -> None:
    agora = time.time()
    for session in listar():
        if inativa(session, agora):
            await encerrar_sessao_controllr(session.username, session.controllr_cookie)
            delete_session(session.session_id)
            logger.info("Sessão de %s encerrada por inatividade", session.username)
            continue
        if await _controllr_sessao_viva(session.controllr_cookie):
            session.controllr_checked_at = time.time()
        else:
            delete_session(session.session_id)
            logger.info("Sessão de %s já encerrada no Controllr", session.username)


async def rodar() -> None:
    while True:
        await asyncio.sleep(CONTROLLR_RENOVACAO_SEGUNDOS)
        try:
            await renovar_uma_vez()
        except Exception:
            # Falha numa rodada não para a renovação.
            logger.exception("Falha na renovação das sessões no Controllr")
