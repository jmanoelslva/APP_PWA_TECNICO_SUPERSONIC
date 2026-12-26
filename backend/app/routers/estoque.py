"""Estoque do técnico: saldo e pedido (técnico); vínculo, abastecimento e consumo (setor de estoque). Ver app/estoque.py."""

import asyncio
import json
from collections import defaultdict
from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .. import avisos, campo_db, estoque, permissoes
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context
from .permissoes import exigir

router = APIRouter(prefix="/estoque", tags=["estoque"])
_gerir = exigir(estoque.GERIR)
_PEDIDO_ABERTO = "Já há um pedido em aberto. Cancele-o para fazer outro."
_MAX_PEDIDOS = 10
# Um abastecimento por vez: o mesmo pedido atendido por duas pessoas sairia em dobro.
_abastecendo = asyncio.Lock()


class ItemQuantidade(BaseModel):
    product_pk: int = Field(gt=0)
    quantidade: float = Field(gt=0, le=100_000)


class Pedido(BaseModel):
    itens: list[ItemQuantidade] = Field(min_length=1, max_length=50)
    observacao: str = Field(default="", max_length=200)


def _eu(ctx: AuthContext) -> str:
    return ctx.session.username.strip().lower()


async def _saldo(ctx: AuthContext, storage_pk: int) -> list[dict[str, Any]]:
    try:
        return await estoque.saldo(ctx.controllr, storage_pk)
    except estoque.ErroEstoque as erro:
        raise HTTPException(400, str(erro)) from erro


def _texto(itens: list[dict[str, Any]]) -> str:
    return ", ".join(f"{i['quantidade']:g}{' ' + i['unidade'] if i['unidade'] else ''} {i['nome']}" for i in itens)


def _com_nomes(pedidos: list[ItemQuantidade], produtos: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Nome e unidade vêm do Controllr, não do celular."""
    por_pk = {p["product_pk"]: p for p in produtos}
    if any(i.product_pk not in por_pk for i in pedidos) or len({i.product_pk for i in pedidos}) != len(pedidos):
        raise HTTPException(422, "Item inválido. Atualize a tela.")
    return [{**{k: por_pk[i.product_pk][k] for k in ("product_pk", "nome", "unidade", "unidade_pk")}, "quantidade": i.quantidade} for i in pedidos]


def _pedido_dto(r: dict[str, Any]) -> dict[str, Any]:
    return {**{k: r[k] for k in ("id", "tecnico", "observacao", "criado_em", "situacao", "resposta", "em")},
            "nome": estoque.nome_de(r["tecnico"]), "por": estoque.nome_de(r["por"]) if r["por"] else None,
            "itens": campo_db.de_json(r["itens"], [])}


# ------------------------------------------------------------------ técnico


@router.get("/meu")
async def meu_estoque(ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    eu = _eu(ctx)
    await estoque.reconhecer(ctx.controllr, eu)
    deposito = estoque.deposito_de(eu)
    if not deposito:
        return {"success": True, "deposito": None, "itens": [], "pedidos": [], "nao_lancadas": 0}
    itens = estoque.marcar_acabando(await _saldo(ctx, deposito["storage_pk"]), eu)
    pedidos = campo_db.linhas("SELECT * FROM estoque_pedidos WHERE tecnico = ? ORDER BY id DESC LIMIT ?", eu, _MAX_PEDIDOS)
    fila = campo_db.linha("SELECT COUNT(*) AS n FROM estoque_baixas WHERE tecnico = ? AND control_pk IS NULL AND estornar = 0", eu)
    return {"success": True, "deposito": deposito["nome"], "itens": itens, "pedidos": [_pedido_dto(p) for p in pedidos],
            "nao_lancadas": (fila or {}).get("n", 0)}


@router.post("/pedidos")
async def pedir(dados: Pedido, request: Request, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    eu = _eu(ctx)
    deposito = estoque.deposito_de(eu)
    if not deposito:
        raise HTTPException(409, "Técnico sem depósito. Verificar com o setor de estoque.")
    if campo_db.linha("SELECT 1 FROM estoque_pedidos WHERE tecnico = ? AND situacao = 'aberto'", eu):
        raise HTTPException(409, _PEDIDO_ABERTO)
    itens = _com_nomes(dados.itens, await _saldo(ctx, deposito["storage_pk"]))
    # Envio repetido ao mesmo tempo: só o primeiro entra.
    pk = campo_db.executar(
        "INSERT INTO estoque_pedidos (tecnico, itens, observacao, criado_em) SELECT ?,?,?,? "
        "WHERE NOT EXISTS (SELECT 1 FROM estoque_pedidos WHERE tecnico = ? AND situacao = 'aberto')",
        eu, json.dumps(itens, ensure_ascii=False), dados.observacao.strip(), campo_db.agora(), eu)
    if not pk:
        raise HTTPException(409, _PEDIDO_ABERTO)
    registrar_auditoria(request, ctx.session, "estoque.pedir", {"alteracoes": [{"rotulo": "Material", "depois": _texto(itens)[:300]}]})
    await estoque.avisar_estoque("Pedido de material", f"{estoque.nome_de(eu)}: {_texto(itens)}", f"pedido-{pk}", fora=eu)
    return {"success": True, "id": pk}


@router.delete("/pedidos/{pedido}")
def cancelar_pedido(pedido: int, request: Request, ctx: AuthContext = Depends(get_auth_context)) -> dict[str, Any]:
    if not campo_db.executar("DELETE FROM estoque_pedidos WHERE id = ? AND tecnico = ? AND situacao = 'aberto'", pedido, _eu(ctx)):
        raise HTTPException(409, "Pedido já respondido. Atualize a tela.")
    registrar_auditoria(request, ctx.session, "estoque.cancelar_pedido", {})
    return {"success": True}


# ------------------------------------------------------------------ setor de estoque


@router.get("/setor")
async def setor(ctx: AuthContext = Depends(_gerir)) -> dict[str, Any]:
    try:
        depositos = await estoque.depositos(ctx.controllr)
    except estoque.ErroEstoque as erro:
        raise HTTPException(400, str(erro)) from erro
    usuarios = permissoes.estado()["usuarios"]
    await estoque.reconhecer(ctx.controllr, *(t["usuario"] for t in usuarios))
    vinculos = {r["tecnico"]: r for r in campo_db.linhas("SELECT tecnico, storage_pk, automatico FROM estoque_depositos")}
    mes = date.today().strftime("%Y-%m")
    consumo: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in campo_db.linhas(
            "SELECT tecnico, nome, SUM(quantidade) AS total FROM estoque_baixas WHERE em >= ? AND estornar = 0 "
            "GROUP BY tecnico, product_pk ORDER BY total DESC", mes):
        consumo[r["tecnico"]].append({"nome": r["nome"], "total": r["total"]})
    tecnicos = [{"usuario": t["usuario"], "nome": t["nome"] or t["usuario"], "storage_pk": vinculos.get(t["usuario"], {}).get("storage_pk"),
                 "automatico": bool(vinculos.get(t["usuario"], {}).get("automatico")),
                 "consumo": consumo.get(t["usuario"], [])} for t in usuarios]
    return {
        "success": True, "depositos": depositos, "tecnicos": sorted(tecnicos, key=lambda t: t["nome"].lower()),
        "pedidos": [_pedido_dto(p) for p in campo_db.linhas("SELECT * FROM estoque_pedidos WHERE situacao = 'aberto' ORDER BY id")],
        "nao_lancadas": [{**{k: r[k] for k in ("id", "nome", "quantidade", "op_pk", "ticket_pk", "em", "erro", "estornar")},
                          "tecnico": estoque.nome_de(r["tecnico"])} for r in campo_db.linhas(
            "SELECT * FROM estoque_baixas WHERE control_pk IS NULL OR estornar = 1 ORDER BY id LIMIT 100")],
    }


@router.get("/deposito/{storage_pk}")
async def ver_deposito(storage_pk: int, tecnico: str = "", ctx: AuthContext = Depends(_gerir)) -> dict[str, Any]:
    itens = await _saldo(ctx, storage_pk)
    return {"success": True, "itens": estoque.marcar_acabando(itens, tecnico) if tecnico else itens}


class Vinculo(BaseModel):
    tecnico: str = Field(max_length=60)
    storage_pk: int | None = None


@router.put("/vinculo")
async def vincular(dados: Vinculo, request: Request, ctx: AuthContext = Depends(_gerir)) -> dict[str, Any]:
    tecnico = dados.tecnico.strip().lower()
    if tecnico not in {t["usuario"] for t in permissoes.estado()["usuarios"]}:
        raise HTTPException(422, "Técnico não encontrado.")
    nome = None
    if dados.storage_pk is None:
        campo_db.executar("DELETE FROM estoque_depositos WHERE tecnico = ?", tecnico)
    else:
        try:
            nome = next((d["nome"] for d in await estoque.depositos(ctx.controllr) if d["storage_pk"] == dados.storage_pk), None)
        except estoque.ErroEstoque as erro:
            raise HTTPException(400, str(erro)) from erro
        if nome is None:
            raise HTTPException(422, "Depósito não encontrado.")
        dono = campo_db.linha("SELECT tecnico FROM estoque_depositos WHERE storage_pk = ? AND tecnico <> ?", dados.storage_pk, tecnico)
        if dono:
            raise HTTPException(409, f"Depósito já é de {estoque.nome_de(dono['tecnico'])}.")
        try:
            no_controllr = (await estoque.donos_no_controllr(ctx.controllr)).get(dados.storage_pk)
        except Exception:  # noqa: BLE001 — sem a leitura, vale a escolha
            no_controllr = None
        if no_controllr and no_controllr[0] != tecnico:
            raise HTTPException(409, f"No Controllr, este depósito é do usuário {no_controllr[0]}. Alterar lá.")
        campo_db.executar("INSERT INTO estoque_depositos (tecnico, storage_pk, nome) VALUES (?,?,?) ON CONFLICT(tecnico) DO UPDATE "
                          "SET storage_pk = excluded.storage_pk, nome = excluded.nome, automatico = 0", tecnico, dados.storage_pk, nome)
    registrar_auditoria(request, ctx.session, "estoque.vincular", {"alteracoes": [
        {"rotulo": f"Depósito de {estoque.nome_de(tecnico)}", "depois": nome or "Automático"}]})
    return {"success": True}


class Abastecimento(BaseModel):
    tecnico: str = Field(max_length=60)
    origem: int = Field(gt=0)
    itens: list[ItemQuantidade] = Field(min_length=1, max_length=50)
    pedido: int | None = None


@router.post("/abastecer")
async def abastecer(dados: Abastecimento, request: Request, ctx: AuthContext = Depends(_gerir)) -> dict[str, Any]:
    async with _abastecendo:
        return await _abastecer(dados, request, ctx)


async def _abastecer(dados: Abastecimento, request: Request, ctx: AuthContext) -> dict[str, Any]:
    tecnico = dados.tecnico.strip().lower()
    destino = estoque.deposito_de(tecnico)
    if not destino:
        raise HTTPException(409, "Técnico sem depósito. Escolha o depósito antes.")
    if destino["storage_pk"] == dados.origem:
        raise HTTPException(422, "A origem é o próprio depósito do técnico.")
    if dados.pedido is not None and not campo_db.linha(
            "SELECT 1 FROM estoque_pedidos WHERE id = ? AND tecnico = ? AND situacao = 'aberto'", dados.pedido, tecnico):
        raise HTTPException(409, "Pedido já respondido. Atualize a tela.")
    produtos = await _saldo(ctx, dados.origem)
    itens = _com_nomes(dados.itens, produtos)
    tem = {p["product_pk"]: p["saldo"] for p in produtos}
    faltam = [i["nome"] for i in itens if tem[i["product_pk"]] < i["quantidade"]]
    if faltam:
        raise HTTPException(409, f"Sem saldo na origem: {', '.join(faltam)}.")
    # Um por vez: se um falhar, os anteriores já saíram e voltam na resposta.
    feitos: list[dict[str, Any]] = []
    erro = None
    for i in itens:
        try:
            await estoque.transferir(ctx.controllr, dados.origem, destino["storage_pk"], i,
                                     f"{i['nome']} para {estoque.nome_de(tecnico)} (app, {_eu(ctx)})")
            feitos.append(i)
        except Exception as ex:  # noqa: BLE001
            erro = str(ex) if isinstance(ex, estoque.ErroEstoque) else f"{i['nome']}: sem resposta. Verificar no Controllr antes de repetir."
            break
    if feitos:
        if dados.pedido is not None:
            campo_db.executar("UPDATE estoque_pedidos SET situacao = 'atendido', resposta = ?, por = ?, em = ? WHERE id = ?",
                              f"Enviado: {_texto(feitos)}"[:300], _eu(ctx), campo_db.agora(), dados.pedido)
        registrar_auditoria(request, ctx.session, "estoque.abastecer", {"alteracoes": [
            {"rotulo": f"Para {estoque.nome_de(tecnico)}", "depois": _texto(feitos)[:300]}]})
        if avisos.configurado() and tecnico != _eu(ctx):
            await avisos.enviar_para(tecnico, {"titulo": "Material no seu estoque", "corpo": _texto(feitos)[:180], "url": "/estoque",
                                               "tag": "estoque-entrada"})
    if erro and not feitos:
        raise HTTPException(400, erro)
    return {"success": True, "enviados": len(feitos), "erro": erro}


class Recusa(BaseModel):
    motivo: str = Field(min_length=3, max_length=200)


@router.post("/pedidos/{pedido}/recusar")
async def recusar(pedido: int, dados: Recusa, request: Request, ctx: AuthContext = Depends(_gerir)) -> dict[str, Any]:
    r = campo_db.linha("SELECT * FROM estoque_pedidos WHERE id = ? AND situacao = 'aberto'", pedido)
    if not r:
        raise HTTPException(409, "Pedido já respondido. Atualize a tela.")
    campo_db.executar("UPDATE estoque_pedidos SET situacao = 'recusado', resposta = ?, por = ?, em = ? WHERE id = ?",
                      dados.motivo.strip(), _eu(ctx), campo_db.agora(), pedido)
    registrar_auditoria(request, ctx.session, "estoque.recusar", {"alteracoes": [
        {"rotulo": f"Pedido de {estoque.nome_de(r['tecnico'])}", "depois": dados.motivo.strip()}]})
    if avisos.configurado():
        await avisos.enviar_para(r["tecnico"], {"titulo": "Pedido de material recusado", "corpo": dados.motivo.strip()[:180],
                                                "url": "/estoque", "tag": f"pedido-{pedido}"})
    return {"success": True}


@router.post("/baixas")
async def lancar_pendentes(request: Request, ctx: AuthContext = Depends(_gerir)) -> dict[str, Any]:
    erros = await estoque.processar(ctx.controllr)
    registrar_auditoria(request, ctx.session, "estoque.lancar", {"alteracoes": [
        {"rotulo": "Baixas pendentes", "depois": f"{erros} sem lançamento" if erros else "Todas lançadas"}]})
    return {"success": True, "erros": erros}
