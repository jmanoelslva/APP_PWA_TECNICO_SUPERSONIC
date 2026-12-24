"""Projeto da rede (KMZ/KML) da tela Rede óptica: leitura, arquivo do admin, CTOs do Controllr e caixas de emenda."""

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from .. import campo_db, permissoes, projeto_kmz, projeto_rede
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context, get_current_session
from ..projeto_leitura import LINHA_SENSIVEL, cor_kml, ler_projeto  # noqa: F401
from ..projeto_rede import ERROS_LEITURA, ErroProjeto
from ..sessions import TechnicianSession
from .dp import OrigemPosicao, _texto_posicao, listar_dps
from .permissoes import exigir

router = APIRouter(prefix="/mapa", tags=["mapa"])

# Envio do admin.
TAMANHO_MAXIMO = 10 * 1024**2


def _rede(session: TechnicianSession = Depends(get_current_session)) -> TechnicianSession:
    if not permissoes.pode(session.username, "tela_rede"):
        raise HTTPException(403, f"Bloqueado pelo administrador: {permissoes.NOME['tela_rede']}.")
    return session


def _admin(session: TechnicianSession) -> TechnicianSession:
    if not permissoes.eh_admin(session.username):
        raise HTTPException(403, "Só o admin altera o projeto da rede.")
    return session


def _editor_ceo(ctx: AuthContext = Depends(exigir("ceo_editar"))) -> AuthContext:
    _rede(ctx.session)
    return ctx


def _editor_cabo(ctx: AuthContext = Depends(exigir("cabo_editar"))) -> AuthContext:
    _rede(ctx.session)
    return ctx


async def _gravando(funcao: Any, *args: Any) -> Any:
    """Fora do laço de eventos; erros do projeto viram resposta HTTP."""
    try:
        return await run_in_threadpool(funcao, *args)
    except ErroProjeto as erro:
        raise HTTPException(erro.status, str(erro))
    except (OSError, *ERROS_LEITURA):
        raise HTTPException(500, "Não foi possível gravar o projeto no servidor.")


@router.get("/projeto")
async def projeto(_sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    """Projeto completo, só para quem tem a tela Rede óptica."""
    if not projeto_rede.existe():
        raise HTTPException(status_code=404, detail="Projeto da rede não configurado neste servidor.")
    try:
        lido = projeto_rede.ler()
    except (OSError, *ERROS_LEITURA):
        raise HTTPException(status_code=500, detail="Não foi possível ler o projeto da rede.")
    return {
        "success": True,
        "results": lido["itens"],
        "atualizado_em": lido["data"].strftime("%Y-%m-%d %H:%M:%S"),
        "versao": lido["versao"],
    }


@router.get("/projeto/arquivo")
async def baixar_projeto(request: Request, ctx: AuthContext = Depends(get_auth_context)) -> Response:
    """KMZ do servidor já com os dados do Controllr nas CTOs (só admin). O arquivo do servidor não muda."""
    if not permissoes.eh_admin(ctx.session.username):
        raise HTTPException(403, "Só o admin baixa o projeto da rede.")
    if not projeto_rede.existe():
        raise HTTPException(status_code=404, detail="Projeto da rede não configurado neste servidor.")
    dps = (await listar_dps(ctx))["results"]
    try:
        original = projeto_rede.conteudo()
        itens = ler_projeto(original)
        conteudo, ajustes = projeto_kmz.com_controllr(original, dps, projeto_rede.cores_das_ctos(itens))
        # Confere o que vai sair: nada pode sumir do projeto.
        if len(ler_projeto(conteudo)) != len(itens) + ajustes["nova"]:
            raise ValueError("contagem diferente")
        projeto_rede.registrar_download(ctx.session.username, projeto_rede.versao_de(original))
    except (OSError, *ERROS_LEITURA):
        raise HTTPException(500, "Não foi possível montar o arquivo do projeto.")
    registrar_auditoria(request, ctx.session, "mapa.projeto_baixar", {"tamanho": len(conteudo), **ajustes})
    return Response(
        conteudo,
        media_type="application/vnd.google-earth.kmz",
        headers={"Content-Disposition": 'attachment; filename="SUPERSONIC.kmz"', "X-Ajustes": json.dumps(ajustes), "Cache-Control": "no-store"},
    )


@router.put("/projeto")
async def enviar_projeto(
    request: Request, session: TechnicianSession = Depends(get_current_session)
) -> dict[str, Any]:
    """Troca o KMZ do servidor (só admin). Corpo = o arquivo cru; 409 se o projeto mudou desde o último download."""
    if not permissoes.eh_admin(session.username):
        raise HTTPException(403, "Só o admin atualiza o projeto da rede.")
    conteudo = bytearray()
    async for pedaco in request.stream():
        conteudo += pedaco
        if len(conteudo) > TAMANHO_MAXIMO:
            raise HTTPException(413, f"Arquivo maior que {TAMANHO_MAXIMO // 1024**2} MB.")
    try:
        ler_projeto(bytes(conteudo))
    except ERROS_LEITURA:
        raise HTTPException(400, "Arquivo inválido. Envie o KMZ ou KML exportado do Google Earth.")
    itens = await _gravando(projeto_rede.substituir, bytes(conteudo), session.username)
    registrar_auditoria(request, session, "mapa.projeto", {"tamanho": len(conteudo), "itens": itens})
    return {"success": True, "itens": itens}


# ------------------------------------------------------------------ última alteração (admin)

@router.get("/projeto/ultima")
async def ultima_alteracao(session: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    _admin(session)
    return {"success": True, "ultima": await run_in_threadpool(projeto_rede.ultima_alteracao)}


class Desfazer(BaseModel):
    id: str = Field(max_length=64)


def _desfazer_seguindo_cabo(id_alteracao: str) -> str:
    """Cabo renomeado que volta ao nome antigo leva junto rompimentos e preventivas."""
    antes = projeto_rede.nomes_dos_cabos()
    texto = projeto_rede.desfazer(id_alteracao)
    depois = projeto_rede.nomes_dos_cabos()
    sairam, voltaram = list(antes - depois), list(depois - antes)
    if len(sairam) == len(voltaram) == 1 and texto == f"{sairam[0]} editado":
        campo_db.cabo_renomeado(sairam[0], voltaram[0])
    return texto


@router.post("/projeto/desfazer")
async def desfazer(
    payload: Desfazer, request: Request, session: TechnicianSession = Depends(get_current_session)
) -> dict[str, Any]:
    """Volta o projeto para antes da última alteração. O Controllr não muda."""
    _admin(session)
    texto = await _gravando(_desfazer_seguindo_cabo, payload.id)
    registrar_auditoria(request, session, "mapa.projeto_desfazer", {"alteracoes": [{"rotulo": "Desfeito", "depois": texto}]})
    return {"success": True}


# ------------------------------------------------------------------ CTOs do Controllr -> projeto (admin)

class Renomeada(BaseModel):
    de: str = Field(max_length=100)
    para: str = Field(max_length=100)


class AplicarControllr(BaseModel):
    # O que o admin viu na conferência; os valores vêm do Controllr, não do app.
    ctos: list[str] = Field(default_factory=list, max_length=2000)
    renomear: list[Renomeada] = Field(default_factory=list, max_length=200)
    remover: list[str] = Field(default_factory=list, max_length=200)


@router.post("/projeto/controllr")
async def aplicar_controllr(
    payload: AplicarControllr, request: Request, ctx: AuthContext = Depends(get_auth_context)
) -> dict[str, Any]:
    """Grava no projeto as diferenças escolhidas na conferência."""
    _admin(ctx.session)
    dps = {projeto_kmz.chave(d["name"]): d for d in (await listar_dps(ctx))["results"]}
    if not dps:
        raise HTTPException(409, "O Controllr não devolveu CTOs. Nada foi alterado.")
    renomear = {r.de: r.para for r in payload.renomear}
    if any(projeto_kmz.chave(n) in dps for n in [*payload.remover, *renomear]):
        raise HTTPException(409, "Uma das CTOs ainda existe no Controllr. Confira novamente.")
    if any(projeto_kmz.chave(para) not in dps for para in renomear.values()) or len(set(renomear.values())) != len(renomear):
        raise HTTPException(409, "O Controllr mudou desde a conferência. Confira novamente.")
    escolhidas = {projeto_kmz.chave(n) for n in [*payload.ctos, *renomear.values()]}

    def aplicar() -> dict[str, int]:
        no_projeto = {projeto_kmz.chave(n) for n in projeto_rede.cores_das_ctos(projeto_rede.ler()["itens"])}
        if any(projeto_kmz.chave(para) in no_projeto for para in renomear.values()):
            raise ErroProjeto("O projeto mudou desde a conferência. Confira novamente.")
        texto = f"{payload.remover[0]} removida" if len(payload.remover) == 1 and not escolhidas else "CTOs atualizadas pelo Controllr"
        return projeto_rede.aplicar_ctos(
            ctx.session.username, texto, [d for k, d in dps.items() if k in escolhidas], renomear, payload.remover
        )

    if not projeto_rede.existe():
        raise HTTPException(404, "Projeto da rede não configurado neste servidor.")
    resumo = await _gravando(aplicar)
    rotulos = {"posicao": "Posições", "portas": "Capacidades", "cor": "Cores", "nova": "CTOs novas", "renomeada": "CTOs renomeadas", "removida": "CTOs removidas"}
    registrar_auditoria(request, ctx.session, "mapa.projeto_ctos", {
        "alteracoes": [{"rotulo": rotulo, "depois": resumo[k]} for k, rotulo in rotulos.items() if resumo[k]],
        "ctos": payload.ctos, "renomear": renomear, "remover": payload.remover,
    })
    return {"success": True, "ajustes": resumo}


# ------------------------------------------------------------------ caixas de emenda

class AlvoCeo(BaseModel):
    nome: str = Field(max_length=100)
    lat: float
    lng: float


class DadosCeo(BaseModel):
    nome: str | None = Field(default=None, max_length=20)
    descricao: str | None = Field(default=None, max_length=6000)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    precisao_m: float | None = Field(default=None, ge=0, le=100_000)
    origem: OrigemPosicao = "gps"


class EdicaoCeo(DadosCeo):
    alvo: AlvoCeo


class ExclusaoCeo(BaseModel):
    alvo: AlvoCeo


def _descricao(texto: str | None) -> str | None:
    descricao = None if texto is None else projeto_kmz.limpar_texto_ceo(texto)
    if descricao and any(LINHA_SENSIVEL.search(linha) for linha in descricao.split("\n")):
        raise HTTPException(400, "Não registre IP, VLAN, usuário ou senha na descrição.")
    return descricao


def _dados_ceo(payload: DadosCeo) -> dict[str, Any]:
    if (payload.lat is None) != (payload.lng is None):
        raise HTTPException(400, "Informe latitude e longitude juntas.")
    nome = (payload.nome or "").strip().upper() or None
    if nome and not projeto_kmz.NOME_CEO.fullmatch(nome):
        raise HTTPException(400, "Nome fora do padrão. Exemplo: SPE-CEO-18.")
    return {"nome": nome, "descricao": _descricao(payload.descricao), "lat": payload.lat, "lng": payload.lng}


def _auditar_ceo(request: Request, ctx: AuthContext, acao: str, nome: str, linhas: list[dict[str, Any]]) -> None:
    registrar_auditoria(request, ctx.session, f"mapa.ceo_{acao}", {"alteracoes": [{"rotulo": "Caixa", "depois": nome}, *linhas]})


@router.post("/ceo/criar")
async def criar_ceo(payload: DadosCeo, request: Request, ctx: AuthContext = Depends(_editor_ceo)) -> dict[str, Any]:
    dados = _dados_ceo(payload)
    if not dados["nome"] or dados["lat"] is None:
        raise HTTPException(400, "Informe o nome e a posição.")
    await _gravando(projeto_rede.ceo, ctx.session.username, "criar", None, dados)
    _auditar_ceo(request, ctx, "criar", dados["nome"], [
        {"rotulo": "Posição", "depois": _texto_posicao(dados["lat"], dados["lng"], payload.precisao_m, payload.origem)},
        *([{"rotulo": "Descrição", "depois": dados["descricao"]}] if dados["descricao"] else []),
    ])
    return {"success": True}


@router.post("/ceo/editar")
async def editar_ceo(payload: EdicaoCeo, request: Request, ctx: AuthContext = Depends(_editor_ceo)) -> dict[str, Any]:
    dados = _dados_ceo(payload)
    if dados["nome"] is None and dados["descricao"] is None and dados["lat"] is None:
        raise HTTPException(400, "Nada para alterar.")
    antes = await _gravando(projeto_rede.ceo, ctx.session.username, "editar", payload.alvo.model_dump(), dados)
    linhas: list[dict[str, Any]] = []
    if dados["nome"] and dados["nome"] != antes["nome"]:
        linhas.append({"rotulo": "Nome", "antes": antes["nome"], "depois": dados["nome"]})
    if dados["lat"] is not None:
        linhas.append({
            "rotulo": "Posição",
            "antes": f"{antes['lat']:.6f}, {antes['lng']:.6f}",
            "depois": _texto_posicao(dados["lat"], dados["lng"], payload.precisao_m, payload.origem),
        })
    if dados["descricao"] is not None and dados["descricao"] != antes["descricao"]:
        linhas.append({"rotulo": "Descrição", "antes": antes["descricao"], "depois": dados["descricao"] or "(vazia)"})
    _auditar_ceo(request, ctx, "editar", dados["nome"] or antes["nome"], linhas)
    return {"success": True}


@router.post("/ceo/excluir")
async def excluir_ceo(payload: ExclusaoCeo, request: Request, ctx: AuthContext = Depends(_editor_ceo)) -> dict[str, Any]:
    antes = await _gravando(projeto_rede.ceo, ctx.session.username, "excluir", payload.alvo.model_dump(), {})
    _auditar_ceo(request, ctx, "excluir", antes["nome"], [
        {"rotulo": "Posição", "depois": f"{antes['lat']:.6f}, {antes['lng']:.6f}"},
        *([{"rotulo": "Descrição", "depois": antes["descricao"]}] if antes["descricao"] else []),
    ])
    return {"success": True}


# ------------------------------------------------------------------ cabos

Coordenada = tuple[Annotated[float, Field(ge=-90, le=90)], Annotated[float, Field(ge=-180, le=180)]]
Tracado = Annotated[list[Coordenada], Field(min_length=2, max_length=1000)]


class AlvoCabo(BaseModel):
    nome: str = Field(max_length=100)
    coords: Tracado


class EdicaoCabo(BaseModel):
    alvo: AlvoCabo
    nome: str | None = Field(default=None, max_length=40)
    descricao: str | None = Field(default=None, max_length=6000)
    coords: Tracado | None = None


def _tracado(coords: list[Coordenada]) -> list[list[float]]:
    return [[round(lat, 7), round(lng, 7)] for lat, lng in coords]


def _metros(coords: list[list[float]]) -> str:
    return f"{round(sum(projeto_kmz.metros(*a, *b) for a, b in zip(coords, coords[1:])))} m"


@router.post("/cabo/editar")
async def editar_cabo(payload: EdicaoCabo, request: Request, ctx: AuthContext = Depends(_editor_cabo)) -> dict[str, Any]:
    alvo = {"nome": payload.alvo.nome, "coords": _tracado(payload.alvo.coords)}
    nome = (payload.nome or "").strip().upper() or None
    if nome and not projeto_kmz.NOME_CABO.fullmatch(nome):
        raise HTTPException(400, "Nome fora do padrão. Exemplo: SPE-H01-12FO-1200M.")
    dados = {"nome": nome, "descricao": _descricao(payload.descricao), "coords": _tracado(payload.coords) if payload.coords else None}
    if nome is None and dados["descricao"] is None and dados["coords"] is None:
        raise HTTPException(400, "Nada para alterar.")

    def gravar() -> dict[str, Any]:
        antes = projeto_rede.cabo(ctx.session.username, alvo, dados)
        # Nome repetido no projeto: não dá para saber de qual cabo é o registro.
        if nome and nome != antes["nome"] and not projeto_rede.nomes_dos_cabos()[antes["nome"]]:
            campo_db.cabo_renomeado(antes["nome"], nome)
        return antes

    antes = await _gravando(gravar)
    linhas: list[dict[str, Any]] = [{"rotulo": "Cabo", "depois": nome or antes["nome"]}]
    if nome and nome != antes["nome"]:
        linhas.append({"rotulo": "Nome", "antes": antes["nome"], "depois": nome})
    if dados["coords"] and dados["coords"] != antes["coords"]:
        linhas.append({
            "rotulo": "Traçado",
            "antes": f"{_metros(antes['coords'])}, {len(antes['coords'])} pontos",
            "depois": f"{_metros(dados['coords'])}, {len(dados['coords'])} pontos",
        })
    if dados["descricao"] is not None and dados["descricao"] != antes["descricao"]:
        linhas.append({"rotulo": "Descrição", "antes": antes["descricao"], "depois": dados["descricao"] or "(vazia)"})
    registrar_auditoria(request, ctx.session, "mapa.cabo_editar", {"alteracoes": linhas})
    return {"success": True}
