import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.middleware.cors import CORSMiddleware

from . import backup as copia, leituras, renovacao, sessions, vigia_os
from .brbyteapi import sessao_http
from .audit import registrar_falha
from .config import APP_VERSION, CORS_ALLOW_ORIGINS, SESSION_COOKIE_NAME
from .routers import (
    auditoria,
    auth,
    avisos,
    backup,
    campo_os,
    campo_rede,
    clientes,
    conexao,
    dp,
    enderecos,
    estoque,
    ferramentas,
    firmwares,
    financeiro,
    log_controllr,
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
    copia.limpar_trabalho()
    tarefa_renovacao = asyncio.create_task(renovacao.rodar())
    tarefa = asyncio.create_task(vigia_os.rodar()) if vigia_os.configurado() else None
    tarefa_leituras = asyncio.create_task(leituras.rodar()) if leituras.configurado() else None
    if tarefa is None:
        logger.info("Avisos de OS desligados (sem CONTROLLR_CONSULTA_* ou VAPID_* no backend.env)")
    try:
        yield
    finally:
        tarefa_renovacao.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await tarefa_renovacao
        for opcional in (tarefa, tarefa_leituras):
            if opcional is not None:
                opcional.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await opcional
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

@app.exception_handler(HTTPException)
async def registrar_acao_recusada(request: Request, exc: HTTPException):
    """Ação recusada vai para a auditoria (só 400/409/422/5xx com sessão; 401/403/404 não)."""
    if exc.status_code in (400, 409, 422) or exc.status_code >= 500:
        sessao = sessions.get_session(request.cookies.get(SESSION_COOKIE_NAME))
        if sessao is not None:
            try:
                registrar_falha(request, sessao, exc.status_code, exc.detail)
            except Exception:  # noqa: BLE001 — a auditoria não pode mudar a resposta
                logging.getLogger(__name__).exception("Auditoria: falha ao registrar ação recusada")
    return await http_exception_handler(request, exc)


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
app.include_router(backup.router)
app.include_router(campo_os.router)
app.include_router(campo_rede.router)
app.include_router(clientes.router)
app.include_router(enderecos.router)
app.include_router(estoque.router)
app.include_router(financeiro.router)
app.include_router(ferramentas.router)
app.include_router(firmwares.router)
app.include_router(conexao.router)
app.include_router(dp.router)
app.include_router(log_controllr.router)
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
