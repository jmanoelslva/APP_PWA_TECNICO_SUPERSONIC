import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from .. import projeto_rede
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context
from .permissoes import exigir
from ..http_errors import detalhe_erro
from ..where import corpo, where_eq

router = APIRouter(prefix="/dp", tags=["dp"])


@router.get("/lista")
async def listar_dps(ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    # CTOs ativas, sem o modelo DP (uma CTO sem coordenada derrubaria a lista inteira).
    resposta = await ctx.controllr.dp_list(
        corpo(where_eq("dp_status", 1), limit=2000, sort="dp_name", dir="ASC")
    )
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível listar as CTOs.", resposta))
    resultado = [
        {
            "pk": dp.get("dp_pk"),
            "name": dp.get("dp_name") or dp.get("dp_id") or f"CTO {dp.get('dp_pk')}",
            "lat": _coordenada(dp.get("dp_lat")),
            "lng": _coordenada(dp.get("dp_lng")),
            "cor": dp.get("dp_color") or None,
            "limite": _inteiro(dp.get("dp_limit")),
            "ativos": _inteiro(dp.get("total_cpe_active")),
            "setor": dp.get("ds_name") or None,
            "setor_pk": _inteiro(dp.get("ds_pk")),
            "descricao": _descricao(dp.get("dp_desc")),
        }
        for dp in resposta.results
        if dp.get("dp_pk") is not None
    ]
    return {"success": True, "results": resultado}


def _coordenada(valor: Any) -> float | None:
    # Sem coordenada ou 0 = None.
    try:
        numero = float(valor) if valor is not None else None
    except (TypeError, ValueError):
        return None
    return numero if numero else None


def _descricao(valor: Any) -> str | None:
    # O cadastro usa "*" como descrição vazia (o painel exige o campo).
    texto = str(valor or "").strip()
    return None if texto in ("", "*") else texto


def _inteiro(valor: Any) -> int | None:
    try:
        return int(valor) if valor is not None else None
    except (TypeError, ValueError):
        return None


# ------------------------------------------------------------ edição e cadastro
# Permissão é a ACL do técnico no Controllr: 403 vira mensagem clara.

# Nome da CTO nova. {sigla}: SIGLAS_SETOR ou o fim do nome do setor ("FTTH-VSJ" → "VSJ").
FORMATO_NOME_CTO = "{sigla}-CTO{hub}.{numero}"  # SPE-CTO1.1
# SAO_SEBASTIAO fica de fora até ter padrão de nome (projeto em atualização).
SIGLAS_SETOR: dict[str, str] = {"SAPE": "SPE"}
# Preencher dp_id/dp_code/dp_num (VSJ-H01-03 / VSJ-H01 / 3) como no cadastro.
PREENCHER_IDS_CTO = True

# 12 cores ABNT, no hex da paleta do painel.
CORES_ABNT: dict[str, str] = {
    "#00FF00": "Verde",
    "#FFFF00": "Amarelo",
    "#FFFFFF": "Branco",
    "#0000FF": "Azul",
    "#FF0000": "Vermelho",
    "#AA00FF": "Violeta",
    "#AA5500": "Marrom",
    "#FF55FF": "Rosa",
    "#000000": "Preto",
    "#808080": "Cinza",
    "#FF8000": "Laranja",
    "#00FFFF": "Aqua",
}

# Capacidades usadas na rede (dp_limit). Fora disso, recusa.
CAPACIDADES = {8, 16}

# dp/update grava o formulário inteiro: relê o registro e reenvia tudo.
CAMPOS_FORMULARIO = (
    "dp_pk", "dp_status", "dp_type", "dp_color", "dp_limit", "dp_name", "dp_desc",
    "dp_id", "dp_code", "dp_num", "dp_lat", "dp_lng", "ds_pk",
)

DP_TIPO_FTTH = 4


def _cor_valida(cor: str | None) -> str | None:
    if cor is None:
        return None
    hexa = cor.strip().upper()
    if hexa not in CORES_ABNT:
        raise HTTPException(status_code=400, detail="Escolha uma das 12 cores padrão de fibra.")
    return hexa


def _capacidade_valida(limite: int | None) -> int | None:
    if limite is not None and limite not in CAPACIDADES:
        raise HTTPException(status_code=400, detail="Capacidade deve ser 8 ou 16 portas.")
    return limite


def _sem_permissao(resposta: Any) -> bool:
    texto = str(getattr(resposta, "errors", "") or "").lower()
    return getattr(resposta, "status", None) == 403 or "access denied" in texto


SEM_ACL = "Seu usuário não tem liberação no Controllr para cadastrar ou editar CTO. Peça ao escritório."


# GPS do técnico, ponto tocado no mapa ou coordenadas coladas.
OrigemPosicao = Literal["gps", "mapa", "coordenadas"]


class EdicaoDp(BaseModel):
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    # Precisão do GPS na hora de gravar a posição (só vai para a auditoria).
    precisao_m: float | None = Field(default=None, ge=0, le=100_000)
    origem: OrigemPosicao = "gps"
    cor: str | None = Field(default=None, max_length=9)
    limite: int | None = None
    # Vazio volta a ser "*", como no cadastro.
    descricao: str | None = Field(default=None, max_length=200)
    # Hub e número juntos; sigla vazia mantém a do nome atual.
    sigla: str | None = Field(default=None, max_length=6)
    hub: int | None = Field(default=None, ge=1, le=99)
    numero: int | None = Field(default=None, ge=1, le=99)


class NovaDp(BaseModel):
    setor_pk: int
    # Informada pelo técnico; vazia usa a do nome do setor.
    sigla: str | None = Field(default=None, max_length=6)
    hub: int = Field(ge=1, le=99)
    numero: int = Field(ge=1, le=99)
    limite: int
    cor: str = Field(max_length=9)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    precisao_m: float | None = Field(default=None, ge=0, le=100_000)
    origem: OrigemPosicao = "gps"
    descricao: str | None = Field(default=None, max_length=200)


def _texto_posicao(lat: float, lng: float, precisao_m: float | None, origem: str) -> str:
    """Posição para a auditoria, com a origem quando não veio do GPS."""
    if origem == "mapa":
        sufixo = " (marcada no mapa)"
    elif origem == "coordenadas":
        sufixo = " (coordenadas informadas)"
    else:
        sufixo = f" (±{round(precisao_m)} m)" if precisao_m is not None else ""
    return f"{lat:.6f}, {lng:.6f}{sufixo}"


def _descricao_para_gravar(texto: str | None) -> str:
    return " ".join((texto or "").split()) or "*"


@router.get("/setores")
async def listar_setores(ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    """Setores de distribuição (ds) ativos, para o cadastro de CTO nova."""
    resposta = await ctx.controllr.call_api_post("/controllrctl/ds/list", corpo(where_eq("ds_status", 1), limit=200, sort="ds_name", dir="ASC"))
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível listar os setores.", resposta))
    return {
        "success": True,
        "results": [
            {"pk": d.get("ds_pk"), "nome": d.get("ds_name") or f"Setor {d.get('ds_pk')}", "sigla": sigla_do_setor(d.get("ds_name"))}
            for d in resposta.results
            if d.get("ds_pk") is not None
        ],
        "cores": [{"hex": h, "nome": n} for h, n in CORES_ABNT.items()],
        "capacidades": sorted(CAPACIDADES),
        # Para o app mostrar o nome antes de cadastrar.
        "formato_nome": FORMATO_NOME_CTO,
    }


def sigla_do_setor(nome: Any) -> str | None:
    """"FTTH-VSJ" → "VSJ" (ou a de SIGLAS_SETOR); None sem padrão."""
    if not nome:
        return None
    if str(nome).strip() in SIGLAS_SETOR:
        return SIGLAS_SETOR[str(nome).strip()]
    parte = str(nome).strip().split("-")[-1].strip().upper()
    return parte if re.fullmatch(r"[A-Z0-9]{2,6}", parte) else None


def nomes_da_cto(sigla: str, hub: int, numero: int) -> dict[str, str]:
    """Campos de nome no padrão do provedor (FORMATO_NOME_CTO, PREENCHER_IDS_CTO)."""
    nomes = {"dp_name": FORMATO_NOME_CTO.format(sigla=sigla, hub=hub, numero=numero)}
    if PREENCHER_IDS_CTO:
        nomes.update({"dp_id": f"{sigla}-H{hub:02d}-{numero:02d}", "dp_code": f"{sigla}-H{hub:02d}", "dp_num": str(numero)})
    else:
        nomes.update({"dp_id": "", "dp_code": "", "dp_num": ""})
    return nomes


def partes_do_nome(nome: Any) -> tuple[str, int, int] | None:
    """"VSJ-CTO-1.3" → ("VSJ", 1, 3); None fora de FORMATO_NOME_CTO."""
    padrao = re.escape(FORMATO_NOME_CTO)
    for chave, grupo in (("sigla", r"([A-Z0-9]{2,6})"), ("hub", r"(\d{1,2})"), ("numero", r"(\d{1,2})")):
        padrao = padrao.replace(re.escape("{" + chave + "}"), grupo)
    achado = re.fullmatch(padrao, str(nome or "").strip().upper())
    return (achado.group(1), int(achado.group(2)), int(achado.group(3))) if achado else None


async def _registro_cru(ctx: AuthContext, dp_pk: int) -> dict[str, Any]:
    resposta = await ctx.controllr.dp_list(corpo(where_eq("dp_pk", dp_pk), limit=1))
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível ler a CTO.", resposta))
    for registro in resposta.results:
        if _inteiro(registro.get("dp_pk")) == dp_pk:
            return registro
    raise HTTPException(status_code=404, detail="CTO não encontrada.")


@router.post("/{dp_pk}/editar")
async def editar_dp(
    dp_pk: int, payload: EdicaoDp, request: Request, ctx: AuthContext = Depends(exigir("cto_editar"))
) -> dict[str, Any]:
    """Posição (GPS, mapa ou coordenadas), cor (12 cores ABNT), capacidade, hub e número da CTO."""
    if (payload.lat is None) != (payload.lng is None):
        raise HTTPException(status_code=400, detail="Informe latitude e longitude juntas.")
    if (payload.hub is None) != (payload.numero is None):
        raise HTTPException(status_code=400, detail="Informe hub e número juntos.")
    cor = _cor_valida(payload.cor)
    limite = _capacidade_valida(payload.limite)
    atual = await _registro_cru(ctx, dp_pk)
    descricao = None
    if payload.descricao is not None:
        nova = _descricao_para_gravar(payload.descricao)
        if nova != (str(atual.get("dp_desc") or "").strip() or "*"):
            descricao = nova
    nomes = None
    if payload.sigla and payload.hub is None:
        raise HTTPException(status_code=400, detail="Informe sigla, hub e número juntos.")
    if payload.hub is not None:
        partes = partes_do_nome(atual.get("dp_name"))
        if not partes:
            raise HTTPException(status_code=400, detail="Nome atual fora do padrão. Corrija no Controllr.")
        sigla = (payload.sigla or "").strip().upper() or partes[0]
        if not re.fullmatch(r"[A-Z0-9]{2,6}", sigla):
            raise HTTPException(status_code=400, detail="Informe a sigla da CTO (2 a 6 letras ou números).")
        if partes != (sigla, payload.hub, payload.numero):
            nomes = nomes_da_cto(sigla, payload.hub, payload.numero)
            existentes = await ctx.controllr.dp_list(corpo(where_eq("dp_name", nomes["dp_name"]), limit=5))
            if existentes.success and any(
                str(r.get("dp_name") or "").upper() == nomes["dp_name"] and _inteiro(r.get("dp_pk")) != dp_pk
                for r in existentes.results
            ):
                raise HTTPException(status_code=409, detail=f"Já existe a {nomes['dp_name']}.")
    if payload.lat is None and cor is None and limite is None and descricao is None and nomes is None:
        raise HTTPException(status_code=400, detail="Nada para alterar.")

    formulario = {campo: ("" if atual.get(campo) is None else atual.get(campo)) for campo in CAMPOS_FORMULARIO}
    alvo: dict[str, Any] = {"dp_pk": dp_pk, "cto": atual.get("dp_name")}
    alteracoes: list[dict[str, Any]] = []
    if nomes is not None:
        # Sem PREENCHER_IDS_CTO, dp_id/dp_code/dp_num ficam como estão.
        formulario.update(nomes if PREENCHER_IDS_CTO else {"dp_name": nomes["dp_name"]})
        alteracoes.append({"rotulo": "Nome", "antes": atual.get("dp_name"), "depois": nomes["dp_name"]})
    if payload.lat is not None:
        formulario["dp_lat"] = f"{payload.lat:.8f}"
        formulario["dp_lng"] = f"{payload.lng:.8f}"
        anterior = f"{atual.get('dp_lat')}, {atual.get('dp_lng')}" if _coordenada(atual.get("dp_lat")) else None
        alteracoes.append({"rotulo": "Posição", "antes": anterior, "depois": _texto_posicao(payload.lat, payload.lng, payload.precisao_m, payload.origem)})
    if cor is not None:
        anterior = str(atual.get("dp_color") or "").upper() or None
        formulario["dp_color"] = cor
        alteracoes.append({"rotulo": "Cor", "antes": CORES_ABNT.get(anterior or "", anterior), "depois": CORES_ABNT[cor]})
    if limite is not None:
        formulario["dp_limit"] = limite
        alteracoes.append({"rotulo": "Capacidade", "antes": atual.get("dp_limit"), "depois": f"{limite} portas"})
    if descricao is not None:
        formulario["dp_desc"] = descricao
        alteracoes.append({"rotulo": "Descrição", "antes": _descricao(atual.get("dp_desc")), "depois": _descricao(descricao)})

    resposta = await ctx.controllr.dp_update(corpo(None, **formulario))
    if _sem_permissao(resposta):
        raise HTTPException(status_code=403, detail=SEM_ACL)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível salvar a CTO.", resposta))
    campos = {c for c, mudou in (("posicao", payload.lat is not None), ("cor", cor), ("limite", limite)) if mudou}
    no_projeto = None
    if campos or nomes is not None:
        gravada = {
            "name": formulario["dp_name"], "lat": _coordenada(formulario["dp_lat"]), "lng": _coordenada(formulario["dp_lng"]),
            "cor": formulario["dp_color"] or None, "limite": _inteiro(formulario["dp_limit"]),
        }
        no_projeto = await run_in_threadpool(
            projeto_rede.cto_editada, ctx.session.username, gravada, campos, str(atual.get("dp_name") or "") or None
        )
    alvo["alteracoes"] = alteracoes + _linha_projeto(no_projeto)
    registrar_auditoria(request, ctx.session, "cto.editar", alvo)
    return {"success": True, "projeto": no_projeto}


def _linha_projeto(situacao: str | None) -> list[dict[str, Any]]:
    """Auditoria: o que aconteceu com a CTO no projeto da rede."""
    textos = {"atualizado": "Atualizado", "fora": "CTO fora do projeto", "falhou": "Não atualizado"}
    return [{"rotulo": "Projeto da rede", "depois": textos[situacao]}] if situacao in textos else []


@router.post("/criar")
async def criar_dp(payload: NovaDp, request: Request, ctx: AuthContext = Depends(exigir("cto_cadastrar"))) -> dict[str, Any]:
    """CTO nova (FTTH, ativa) na posição do técnico, com o nome no padrão do setor."""
    cor = _cor_valida(payload.cor)
    limite = _capacidade_valida(payload.limite)
    setores = (await listar_setores(ctx))["results"]
    setor = next((s for s in setores if s["pk"] == payload.setor_pk), None)
    if not setor:
        raise HTTPException(status_code=400, detail="Setor não encontrado.")
    sigla = (payload.sigla or "").strip().upper() or setor["sigla"]
    if not sigla or not re.fullmatch(r"[A-Z0-9]{2,6}", sigla):
        raise HTTPException(status_code=400, detail="Informe a sigla da CTO (2 a 6 letras ou números).")
    nomes = nomes_da_cto(sigla, payload.hub, payload.numero)

    # Nome repetido (inclusive CTO desativada) não entra.
    existentes = await ctx.controllr.dp_list(corpo(where_eq("dp_name", nomes["dp_name"]), limit=5))
    if existentes.success and any(str(r.get("dp_name") or "").upper() == nomes["dp_name"] for r in existentes.results):
        raise HTTPException(status_code=409, detail=f"Já existe a {nomes['dp_name']}.")

    formulario = {
        "dp_pk": 0,
        "dp_status": 1,
        "dp_type": DP_TIPO_FTTH,
        "dp_color": cor,
        "dp_limit": limite,
        "dp_desc": _descricao_para_gravar(payload.descricao),
        "dp_lat": f"{payload.lat:.8f}",
        "dp_lng": f"{payload.lng:.8f}",
        "ds_pk": payload.setor_pk,
        **nomes,
    }
    resposta = await ctx.controllr.dp_create(corpo(None, **formulario))
    if _sem_permissao(resposta):
        raise HTTPException(status_code=403, detail=SEM_ACL)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível cadastrar a CTO.", resposta))
    no_projeto = await run_in_threadpool(
        projeto_rede.cto_editada,
        ctx.session.username,
        {"name": nomes["dp_name"], "lat": payload.lat, "lng": payload.lng, "cor": cor, "limite": limite},
        {"posicao", "cor", "limite"},
    )
    registrar_auditoria(request, ctx.session, "cto.criar", {
        "cto": nomes["dp_name"],
        "alteracoes": [
            {"rotulo": "Setor", "depois": setor["nome"]},
            {"rotulo": "Capacidade", "depois": f"{limite} portas"},
            {"rotulo": "Cor", "depois": CORES_ABNT[cor]},
            *([{"rotulo": "Descrição", "depois": _descricao(payload.descricao)}] if _descricao(payload.descricao) else []),
            {"rotulo": "Posição", "depois": _texto_posicao(payload.lat, payload.lng, payload.precisao_m, payload.origem)},
            *_linha_projeto(no_projeto),
        ],
    })
    return {"success": True, "nome": nomes["dp_name"], "projeto": no_projeto}


SEM_ACL_EXCLUIR = "Seu usuário não tem liberação no Controllr para excluir CTO. Peça ao escritório."


@router.post("/{dp_pk}/excluir")
async def excluir_dp(dp_pk: int, request: Request, ctx: AuthContext = Depends(exigir("cto_excluir"))) -> dict[str, Any]:
    """Exclui a CTO só sem conexão gravada nela (qualquer situação); portas ocupadas precisam ser liberadas antes."""
    atual = await _registro_cru(ctx, dp_pk)
    conexoes = await ctx.controllr.cpe_list(corpo(where_eq("aaa_cpe.dp_pk", dp_pk), limit=1))
    if not conexoes.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível conferir as conexões da CTO.", conexoes))
    if conexoes.results:
        quantas = max(conexoes.total, len(conexoes.results))
        texto = "1 conexão gravada" if quantas == 1 else f"{quantas} conexões gravadas"
        raise HTTPException(status_code=409, detail=f"A CTO tem {texto}. Libere as portas antes de excluir.")

    resposta = await ctx.controllr.dp_delete(dp_pk)
    if _sem_permissao(resposta):
        raise HTTPException(status_code=403, detail=SEM_ACL_EXCLUIR)
    if not resposta.success:
        raise HTTPException(status_code=400, detail=detalhe_erro("Não foi possível excluir a CTO.", resposta))
    no_projeto = await run_in_threadpool(projeto_rede.cto_excluida, ctx.session.username, str(atual.get("dp_name") or ""))
    registrar_auditoria(request, ctx.session, "cto.excluir", {
        "dp_pk": dp_pk,
        "cto": atual.get("dp_name"),
        "alteracoes": [
            {"rotulo": "CTO", "antes": atual.get("dp_name"), "depois": "Excluída"},
            *([{"rotulo": "Posição", "antes": f"{atual.get('dp_lat')}, {atual.get('dp_lng')}"}]
              if _coordenada(atual.get("dp_lat")) else []),
            *_linha_projeto(no_projeto),
        ],
    })
    return {"success": True, "projeto": no_projeto}
