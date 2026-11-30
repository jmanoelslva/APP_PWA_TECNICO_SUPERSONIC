"""Tela Permissões: só admin (ADMIN_USUARIOS) lê e altera."""
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .. import permissoes
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context, get_current_session
from ..sessions import TechnicianSession

router = APIRouter(prefix="/permissoes", tags=["permissoes"])

_USUARIO = re.compile(r"^[a-z0-9._@-]{2,64}$")


def exigir(acao: str):
    """Dependência das rotas protegidas: 403 se o técnico estiver bloqueado nesta ação."""

    def _verificar(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
        if not permissoes.pode(ctx.session.username, acao):
            raise HTTPException(403, f"Bloqueado pelo administrador: {permissoes.NOME[acao]}.")
        return ctx

    return _verificar


def _admin(session: TechnicianSession = Depends(get_current_session)) -> TechnicianSession:
    if not permissoes.eh_admin(session.username):
        raise HTTPException(403, "Só o admin abre Permissões.")
    return session


def _executar(request: Request, session: TechnicianSession, funcao, *args) -> dict[str, Any]:
    """Aplica, registra na Auditoria e devolve o estado novo."""
    try:
        texto = funcao(session.username, *args)
    except permissoes.ErroPermissao as e:
        raise HTTPException(400, str(e)) from e
    registrar_auditoria(request, session, "permissao.alterar", {"descricao": texto})
    return permissoes.estado()


class Tecnico(BaseModel):
    usuario: str = Field(max_length=64)
    perfil: str | None = Field(default=None, max_length=64)


class Excecao(BaseModel):
    usuario: str = Field(max_length=64)
    acao: str = Field(max_length=32)
    # None = volta ao perfil.
    ligado: bool | None = None


class NovoPerfil(BaseModel):
    nome: str = Field(min_length=1, max_length=40)
    acoes: dict[str, bool] = {}


class MudancaPerfil(BaseModel):
    acao: str | None = Field(default=None, max_length=32)
    ligado: bool | None = None
    padrao: bool = False


@router.get("")
async def ler(_: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    return permissoes.estado()


@router.post("/tecnicos")
async def incluir(dados: Tecnico, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    usuario = dados.usuario.strip().lower()
    if not _USUARIO.match(usuario):
        raise HTTPException(422, "Use só letras, números, ponto, hífen, sublinhado ou @.")
    return _executar(request, session, permissoes.incluir, usuario, dados.perfil)


@router.put("/tecnicos/perfil")
async def trocar_perfil(dados: Tecnico, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    if not dados.perfil:
        raise HTTPException(422, "Escolha um perfil.")
    return _executar(request, session, permissoes.definir_perfil, dados.usuario, dados.perfil)


@router.put("/tecnicos/excecao")
async def excecao(dados: Excecao, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    return _executar(request, session, permissoes.definir_excecao, dados.usuario, dados.acao, dados.ligado)


@router.delete("/tecnicos/{usuario}/excecoes")
async def limpar(usuario: str, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    return _executar(request, session, permissoes.limpar_excecoes, usuario)


@router.post("/perfis")
async def criar_perfil(dados: NovoPerfil, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    try:
        permissoes.criar_perfil(session.username, dados.nome, dados.acoes)
    except permissoes.ErroPermissao as e:
        raise HTTPException(400, str(e)) from e
    registrar_auditoria(request, session, "permissao.alterar", {"descricao": f"Perfil {dados.nome.strip()} criado"})
    return permissoes.estado()


@router.put("/perfis/{perfil_id}")
async def alterar_perfil(
    perfil_id: str, dados: MudancaPerfil, request: Request, session: TechnicianSession = Depends(_admin)
) -> dict[str, Any]:
    return _executar(request, session, permissoes.alterar_perfil, perfil_id, dados.acao, dados.ligado, dados.padrao)


@router.delete("/perfis/{perfil_id}")
async def excluir_perfil(perfil_id: str, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    return _executar(request, session, permissoes.excluir_perfil, perfil_id)
