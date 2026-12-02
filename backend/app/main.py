import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from . import sessions, vigia_os
from .brbyteapi import sessao_http
from .config import APP_VERSION, CORS_ALLOW_ORIGINS
from .routers import (
    auditoria,
    auth,
    avisos,
    clientes,
    conexao,
    dp,
    enderecos,
    ferramentas,
    financeiro,
    mapa,
    onu,
    ordens_servico,
    permissoes,
    suporte,
    telefones,
)

logger = logging.getLogger(__name__)

# Logs INFO do app no journal, no formato do uvicorn.
_log_app = logging.getLogger("app")
if not _log_app.handlers:
    _saida = logging.StreamHandler()
    _saida.setFormatter(logging.Formatter("%(levelname)s:     %(name)s - %(message)s"))
    _log_app.addHandler(_saida)
    _log_app.setLevel(logging.INFO)
    _log_app.propagate = False


@contextlib.asynccontextmanager
async def ciclo_de_vida(_app: FastAPI) -> AsyncIterator[None]:
    # Sessões gravadas antes do reinício: atualizar o app não derruba ninguém.
    sessions.carregar()
    tarefa = asyncio.create_task(vigia_os.rodar()) if vigia_os.configurado() else None
    if tarefa is None:
        logger.info("Avisos de OS desligados (sem CONTROLLR_CONSULTA_* ou VAPID_* no backend.env)")
    try:
        yield
    finally:
        if tarefa is not None:
            tarefa.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await tarefa
        await sessao_http.fechar()


# Sem /docs, /redoc e /openapi.json: o app não usa e o mapa das rotas não fica público.
app = FastAPI(
    title="SUPERSONIC Técnico API",
    version=APP_VERSION,
    lifespan=ciclo_de_vida,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOW_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auditoria.router)
app.include_router(auth.router)
app.include_router(avisos.router)
app.include_router(clientes.router)
app.include_router(enderecos.router)
app.include_router(financeiro.router)
app.include_router(ferramentas.router)
app.include_router(conexao.router)
app.include_router(dp.router)
app.include_router(mapa.router)
app.include_router(onu.router)
app.include_router(ordens_servico.router)
app.include_router(permissoes.router)
app.include_router(suporte.router)
app.include_router(telefones.router)


@app.get("/health")
async def health(request: Request) -> dict[str, bool | str]:
    """Versão só para chamadas locais (sem X-Real-IP/X-Forwarded-For)."""
    resposta: dict[str, bool | str] = {"ok": True}
    de_dentro = request.client is not None and request.client.host in ("127.0.0.1", "::1")
    if de_dentro and not (request.headers.get("x-real-ip") or request.headers.get("x-forwarded-for")):
        resposta["version"] = APP_VERSION
    return resposta
