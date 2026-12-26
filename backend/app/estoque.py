"""Estoque do técnico: cada um tem um depósito no Controllr; aqui ficam só o vínculo, os pedidos e a fila de baixas.

O saldo é sempre o do Controllr. As chamadas usam a sessão de quem está no app (a ACL do Controllr vale)."""

import asyncio
import logging
import time
from typing import Any

from . import avisos, campo_db, config, permissoes, sessions
from .brbyteapi.controllr import AsyncControllr
from .http_errors import detalhe_erro
from .where import OPER_EQ, corpo, where_and, where_in

logger = logging.getLogger(__name__)

GERIR = "estoque_gerir"
# product_unit do Controllr; as demais aparecem sem sigla.
_UNIDADES = {6: "bobina", 14: "caixa", 38: "m", 44: "pacote"}
_SAIDA = 1
_MAX_TENTATIVAS_POR_VEZ = 40
_trava = asyncio.Lock()


def deposito_de(tecnico: str) -> dict[str, Any] | None:
    return campo_db.linha("SELECT storage_pk, nome FROM estoque_depositos WHERE tecnico = ?", tecnico.strip().lower())


async def donos_no_controllr(controllr: AsyncControllr) -> dict[int, tuple[str, str | None]]:
    """{depósito: (usuário, nome)} dos depósitos com um só usuário. Lido com a conta de consulta: o técnico não tem
    permissão para ver os vínculos. Sem ela, vale a sessão de quem está no app."""
    cookie = sessions.ler_extra(sessions.COOKIE_CONSULTA)
    contas = [AsyncControllr(cookie=cookie, server_url=config.CONTROLLR_URL)] if cookie else []
    vinculos: list[dict[str, Any]] = []
    for conta in (*contas, controllr):
        try:
            vinculos = await _chamar(conta, "stock_storage_user/list", corpo(None, start=0, limit=500),
                                     "Não foi possível ler os usuários dos depósitos.")
            break
        except Exception as erro:  # noqa: BLE001
            if conta is controllr:
                raise
            logger.warning("Vínculos dos depósitos não lidos com a conta de consulta: %s", erro)
    usuarios: dict[int, set[str]] = {}
    nomes = {}
    for v in vinculos:
        if v.get("storage_user_active") and v.get("storage_active"):
            usuarios.setdefault(v["storage_pk"], set()).add(str(v.get("user_username") or "").strip().lower())
            nomes[v["storage_pk"]] = v.get("storage_name")
    return {pk: (next(iter(quem)), nomes[pk]) for pk, quem in usuarios.items() if len(quem) == 1}


async def reconhecer(controllr: AsyncControllr, *tecnicos: str) -> None:
    """Depósito de cada técnico pelo usuário vinculado a ele no Controllr. O escolhido no Setor de estoque prevalece, menos
    quando o Controllr já o dá a outro técnico; depósito de vários usuários, ou usuário com vários depósitos, não é
    reconhecido. Falha mantém o que já se sabe."""
    try:
        donos = await donos_no_controllr(controllr)
    except Exception as erro:  # noqa: BLE001
        logger.warning("Depósitos não reconhecidos: %s", erro)
        return
    with campo_db.conexao() as db:
        for tecnico in {t.strip().lower() for t in tecnicos}:
            db.execute("DELETE FROM estoque_depositos WHERE tecnico = ? AND automatico = 1", (tecnico,))
            meus = [(pk, nome) for pk, (quem, nome) in donos.items() if quem == tecnico]
            if len(meus) != 1 or db.execute("SELECT 1 FROM estoque_depositos WHERE tecnico = ?", (tecnico,)).fetchone():
                continue
            # Vínculo antigo do mesmo depósito com outro técnico.
            db.execute("DELETE FROM estoque_depositos WHERE storage_pk = ?", (meus[0][0],))
            db.execute("INSERT INTO estoque_depositos (tecnico, storage_pk, nome, automatico) VALUES (?,?,?,1)", (tecnico, *meus[0]))


def _numero(v: Any) -> float:
    try:
        return round(float(v or 0), 3)
    except (TypeError, ValueError):
        return 0.0


class ErroEstoque(RuntimeError):
    """Recusa do Controllr, com o texto dele."""


async def _chamar(controllr: AsyncControllr, rota: str, corpo_req: str, falha: str) -> list[dict[str, Any]]:
    resposta = await controllr.call_api_post(f"/controllrctl/{rota}", corpo_req)
    if not resposta.success:
        raise ErroEstoque(detalhe_erro(falha, resposta))
    return resposta.results or []


async def depositos(controllr: AsyncControllr) -> list[dict[str, Any]]:
    achados = await _chamar(controllr, "stock_storage/list", corpo(None, start=0, limit=200), "Não foi possível listar os depósitos.")
    return [{"storage_pk": d["storage_pk"], "nome": d.get("storage_name")} for d in achados if d.get("storage_active")]


async def saldo(controllr: AsyncControllr, storage_pk: int) -> list[dict[str, Any]]:
    """Produtos ativos com o saldo do depósito."""
    # Com depósito, o Controllr só devolve o que já passou por ele; os demais entram com saldo zero.
    todos, do_deposito = await asyncio.gather(*(
        _chamar(controllr, "stock_product/list_combo", corpo(None, start=0, limit=500, **filtro), "Não foi possível ler o estoque.")
        for filtro in ({}, {"storage_pk": storage_pk})))
    achados = list({p["product_pk"]: p for p in [*todos, *do_deposito] if p.get("product_pk")}.values())
    itens = [{"product_pk": p["product_pk"], "nome": str(p.get("product_name") or "").strip(),
              "unidade": _UNIDADES.get(p.get("product_unit"), ""), "unidade_pk": p.get("product_unit"),
              "saldo": _numero(p.get("product_storage_qnt"))} for p in achados]
    return sorted(itens, key=lambda i: i["nome"].lower())


def uso_semanal(tecnico: str) -> dict[int, float]:
    """Média por semana das baixas dos últimos 28 dias."""
    corte = time.strftime("%Y-%m-%d", time.localtime(time.time() - 28 * 86400))
    return {r["product_pk"]: r["total"] / 4 for r in campo_db.linhas(
        "SELECT product_pk, SUM(quantidade) AS total FROM estoque_baixas WHERE tecnico = ? AND em >= ? AND estornar = 0 GROUP BY product_pk",
        tecnico.strip().lower(), corte)}


def marcar_acabando(itens: list[dict[str, Any]], tecnico: str) -> list[dict[str, Any]]:
    uso = uso_semanal(tecnico)
    for i in itens:
        i["acabando"] = i["saldo"] < 0 or (i["product_pk"] in uso and i["saldo"] <= uso[i["product_pk"]])
    return itens


# ------------------------------------------------------------------ transferência


async def transferir(controllr: AsyncControllr, origem: int, destino: int, item: dict[str, Any], texto: str) -> None:
    await _chamar(controllr, "stock_control/transfer", corpo(
        None, product_pk=item["product_pk"], from_storage_pk=origem, to_storage_pk=destino, control_qnt=item["quantidade"],
        control_unit=item["unidade_pk"], control_date=campo_db.agora(), control_desc=texto[:200]), f"{item['nome']}: não transferido.")


# ------------------------------------------------------------------ baixas da OS


def registrar_baixas(tecnico: str, ticket_pk: int, op_pk: int, material: list[dict[str, Any]], em: str) -> bool:
    """Põe na fila o material da OS que veio do estoque. Reenvio da mesma finalização não duplica."""
    deposito = deposito_de(tecnico)
    itens = [m for m in material if m.get("product_pk")]
    if not deposito or not itens:
        return False
    usado: dict[int, dict[str, Any]] = {}
    for m in itens:
        atual = usado.setdefault(m["product_pk"], {"nome": m["nome"], "quantidade": 0.0})
        atual["quantidade"] = round(atual["quantidade"] + m["quantidade"], 3)
    with campo_db.conexao() as db:
        antes = {r["product_pk"]: r["quantidade"] for r in db.execute(
            "SELECT product_pk, quantidade FROM estoque_baixas WHERE op_pk = ? AND estornar = 0", (op_pk,))}
        if antes == {k: v["quantidade"] for k, v in usado.items()}:
            return False
        db.execute("UPDATE estoque_baixas SET estornar = 1 WHERE op_pk = ?", (op_pk,))
        for pk, v in usado.items():
            db.execute(
                "INSERT INTO estoque_baixas (tecnico, ticket_pk, op_pk, product_pk, nome, quantidade, storage_pk, em) VALUES (?,?,?,?,?,?,?,?)",
                (tecnico.strip().lower(), ticket_pk, op_pk, pk, v["nome"], v["quantidade"], deposito["storage_pk"], em))
    return True


async def antes_de_baixar(controllr: AsyncControllr, tecnico: str, op_pk: int) -> None:
    """Antes de registrar_baixas: reconhece o depósito e esquece as baixas da OS já excluídas no Controllr. Sem isso, finalizar
    de novo com a mesma quantidade pareceria reenvio e não sairia do estoque."""
    await reconhecer(controllr, tecnico)
    lancadas = {r["control_pk"]: r["id"] for r in campo_db.linhas(
        "SELECT id, control_pk FROM estoque_baixas WHERE op_pk = ? AND control_pk IS NOT NULL AND estornar = 0", op_pk)}
    if not lancadas:
        return
    try:
        achados = await _chamar(controllr, "stock_control/list", corpo(
            where_in("stock_control.control_pk", list(lancadas)), start=0, limit=len(lancadas), sort="control_pk", dir="DESC"),
            "Não foi possível consultar o estoque.")
    except Exception as erro:  # noqa: BLE001 — na dúvida, vale o que está registrado
        logger.warning("Baixas da OS %s não conferidas: %s", op_pk, erro)
        return
    for controle in lancadas.keys() - {c.get("control_pk") for c in achados}:
        campo_db.executar("DELETE FROM estoque_baixas WHERE id = ?", lancadas[controle])


def estornar_os(op_pk: int) -> bool:
    """Finalização desfeita: o material volta ao depósito."""
    return campo_db.executar("UPDATE estoque_baixas SET estornar = 1 WHERE op_pk = ?", op_pk) > 0


async def _ja_lancada(controllr: AsyncControllr, b: dict[str, Any]) -> int | None:
    """A tentativa anterior pode ter gravado sem o app receber a resposta."""
    achados = await _chamar(controllr, "stock_control/list", corpo(where_and(
        {"field": "stock_control.storage_pk", "oper": OPER_EQ, "value": b["storage_pk"]},
        {"field": "stock_control.product_pk", "oper": OPER_EQ, "value": b["product_pk"]}),
        start=0, limit=200, sort="control_pk", dir="DESC"), "Não foi possível consultar o estoque.")
    return next((c["control_pk"] for c in achados if str(c.get("control_desc") or "").endswith(f"#{b['id']}")), None)


async def _lancar(controllr: AsyncControllr, b: dict[str, Any]) -> None:
    if b["estornar"]:
        controle = b["control_pk"] or (await _ja_lancada(controllr, b) if b["tentativas"] else None)
        if controle:
            try:
                await _chamar(controllr, "stock_control/delete", corpo(None, control_pk=controle), f"{b['nome']}: não estornado.")
            except ErroEstoque:
                # Já excluída direto no Controllr.
                if await _ja_lancada(controllr, b):
                    raise
        campo_db.executar("DELETE FROM estoque_baixas WHERE id = ?", b["id"])
        return
    controle = await _ja_lancada(controllr, b) if b["tentativas"] else None
    if not controle:
        campo_db.executar("UPDATE estoque_baixas SET tentativas = tentativas + 1 WHERE id = ?", b["id"])
        criado = await _chamar(controllr, "stock_control/create", corpo(
            None, product_pk=b["product_pk"], control_type=_SAIDA, storage_pk=b["storage_pk"], op_pk=b["op_pk"],
            control_qnt=b["quantidade"], control_unit=b["unidade_pk"], control_date=b["em"],
            control_desc=f"{b['nome'][:120]} (app, {b['tecnico']}) #{b['id']}"), f"{b['nome']}: baixa não lançada.")
        controle = criado[0]["control_pk"] if criado else await _ja_lancada(controllr, b)
        if not controle:
            raise ErroEstoque(f"{b['nome']}: baixa sem confirmação do Controllr.")
    campo_db.executar("UPDATE estoque_baixas SET control_pk = ?, erro = NULL WHERE id = ?", controle, b["id"])


async def processar(controllr: AsyncControllr, tecnico: str | None = None) -> int:
    """Lança no Controllr o que está na fila (do técnico, ou de todos). Devolve quantas ficaram com erro.
    As recusadas vão para o fim da fila."""
    erros = 0
    async with _trava:
        filtro, valores = ("AND tecnico = ?", (tecnico.strip().lower(),)) if tecnico else ("", ())
        fila = campo_db.linhas(
            f"SELECT * FROM estoque_baixas WHERE (control_pk IS NULL OR estornar = 1) {filtro} ORDER BY tentativas, estornar DESC, id LIMIT ?",
            *valores, _MAX_TENTATIVAS_POR_VEZ)
        unidades: dict[int, dict[int, Any]] = {}
        for b in fila:
            try:
                if b["storage_pk"] not in unidades:
                    unidades[b["storage_pk"]] = {i["product_pk"]: i["unidade_pk"] for i in await saldo(controllr, b["storage_pk"])}
                await _lancar(controllr, {**b, "unidade_pk": unidades[b["storage_pk"]].get(b["product_pk"], 58)})
            except Exception as erro:  # noqa: BLE001 — a OS já foi finalizada; fica na fila
                erros += 1
                if not isinstance(erro, ErroEstoque):
                    logger.exception("Baixa %s não lançada", b["id"])
                texto = str(erro) if isinstance(erro, ErroEstoque) else "Sem resposta do Controllr."
                campo_db.executar("UPDATE estoque_baixas SET erro = ?, tentativas = tentativas + 1 WHERE id = ?", texto[:200], b["id"])
    return erros


async def baixar_da_os(controllr: AsyncControllr, tecnico: str, op_pk: int) -> None:
    """Depois de finalizar: lança a fila do técnico e avisa o estoque do que ficou sem saldo."""
    try:
        await processar(controllr, tecnico)
        deposito = deposito_de(tecnico)
        if not deposito:
            return
        usados = {r["product_pk"] for r in campo_db.linhas(
            "SELECT product_pk FROM estoque_baixas WHERE op_pk = ? AND estornar = 0 AND control_pk IS NOT NULL", op_pk)}
        faltam = [i["nome"] for i in await saldo(controllr, deposito["storage_pk"]) if i["product_pk"] in usados and i["saldo"] < 0]
        if faltam:
            await avisar_estoque("Técnico sem saldo", f"{nome_de(tecnico)}: {', '.join(faltam)}", f"estoque-{tecnico}", fora=tecnico)
    except Exception:  # noqa: BLE001 — só aviso
        logger.exception("Estoque da OS %s não conferido", op_pk)


# ------------------------------------------------------------------ avisos


def nome_de(usuario: str) -> str:
    return next((t["nome"] for t in permissoes.estado()["usuarios"] if t["usuario"] == usuario.strip().lower() and t["nome"]), usuario)


async def avisar_estoque(titulo: str, texto: str, tag: str, fora: str = "") -> None:
    if not avisos.configurado():
        return
    for t in permissoes.estado()["usuarios"]:
        if t["usuario"] != fora and permissoes.pode(t["usuario"], GERIR):
            await avisos.enviar_para(t["usuario"], {"titulo": titulo, "corpo": texto[:180], "url": "/estoque/setor", "tag": tag})
