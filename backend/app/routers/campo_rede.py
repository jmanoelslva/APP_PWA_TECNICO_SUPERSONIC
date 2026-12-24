"""Registros da rede: rompimentos, ficha e fotos da CTO e da CEO, potência por porta, sinal piorando, preventivas e
indicadores."""

import asyncio
import json
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field

from .. import audit, avisos, campo_db, estoque, leituras, permissoes
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_current_session
from ..sessions import TechnicianSession
from .mapa import _rede
from .permissoes import exigir
from .suporte import _tipo_pela_assinatura

router = APIRouter(prefix="/campo", tags=["campo"])

_FOTO_MAX_MB = 8
_FOTOS_POR_ALVO = 40
_ENVIOS_FOTO = asyncio.Semaphore(3)


def _exigir(sessao: TechnicianSession, *acoes: str) -> None:
    for acao in acoes:
        if not permissoes.pode(sessao.username, acao):
            raise HTTPException(403, f"Bloqueado pelo administrador: {permissoes.NOME[acao]}.")


def _com_nomes(itens: list[dict[str, Any]], *campos: str) -> list[dict[str, Any]]:
    nomes = {t["usuario"]: t["nome"] for t in permissoes.estado()["usuarios"] if t["nome"]}
    return [{**i, **{c: nomes.get(str(i[c]).strip().lower(), i[c]) for c in campos if i.get(c)}} for i in itens]


# ------------------------------------------------------------------ alvo da ficha e das fotos

_ALVO = re.compile(r"^(?:(rompimento|cto):(\d{1,9})|(ceo):([A-Z]{2,6}-CEO-\d{1,3}))$")
_TELA_DO_ALVO = {"rompimento": "tela_rede", "ceo": "tela_rede", "cto": "tela_mapa"}


def _alvo(texto: str, sessao: TechnicianSession, editar: bool = False) -> str:
    """Valida o alvo e a permissão; devolve o tipo."""
    achado = _ALVO.match(texto)
    if not achado:
        raise HTTPException(422, "Item inválido.")
    tipo = achado.group(1) or achado.group(3)
    # CTO aparece no Mapa de CTOs e na Rede óptica: basta uma das telas.
    if not (tipo == "cto" and permissoes.pode(sessao.username, "tela_rede")):
        _exigir(sessao, _TELA_DO_ALVO[tipo])
    if editar and tipo != "rompimento":
        _exigir(sessao, "ficha_editar")
    if tipo == "rompimento" and not campo_db.linha("SELECT 1 FROM rompimentos WHERE id = ?", int(achado.group(2))):
        raise HTTPException(404, "Rompimento não encontrado.")
    return tipo


# ------------------------------------------------------------------ fotos


@router.post("/fotos")
async def enviar_foto(
    request: Request, file: UploadFile, alvo: str = Form(max_length=40), tipo: str = Form(max_length=30),
    nome: str = Form(default="", max_length=40), sessao: TechnicianSession = Depends(get_current_session),
) -> dict[str, Any]:
    _alvo(alvo, sessao, editar=True)
    if len(campo_db.fotos_de(alvo)) >= _FOTOS_POR_ALVO:
        raise HTTPException(409, f"Limite de {_FOTOS_POR_ALVO} fotos. Excluir uma antiga antes.")
    async with _ENVIOS_FOTO:
        conteudo = await file.read(_FOTO_MAX_MB * 1024**2 + 1)
        if len(conteudo) > _FOTO_MAX_MB * 1024**2:
            raise HTTPException(413, f"Foto maior que {_FOTO_MAX_MB} MB.")
        # Tipo pelo conteúdo, nunca pelo que o app informa.
        mime = _tipo_pela_assinatura(conteudo[:16])
        if mime not in campo_db.TIPOS_FOTO:
            raise HTTPException(422, "Arquivo não é uma foto (JPG, PNG ou WebP).")
        foto = await asyncio.to_thread(campo_db.guardar_foto, alvo, tipo.strip() or "Foto", mime, conteudo, sessao.username)
    registrar_auditoria(request, sessao, "campo.foto", _alvo_auditoria(alvo, nome, {"rotulo": "Foto", "depois": tipo}))
    return {"success": True, "id": foto}


def _foto(foto_id: int) -> dict[str, Any]:
    registro = campo_db.linha("SELECT * FROM fotos WHERE id = ?", foto_id)
    if not registro:
        raise HTTPException(404, "Foto não encontrada.")
    return registro


@router.get("/fotos/{foto_id}")
def ver_foto(foto_id: int, sessao: TechnicianSession = Depends(get_current_session)) -> Response:
    registro = _foto(foto_id)
    _alvo(registro["alvo"], sessao)
    conteudo = campo_db.ler_foto(registro)
    if conteudo is None:
        raise HTTPException(404, "Foto não encontrada.")
    return Response(conteudo, media_type=registro["mime"],
                    headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400"})


@router.delete("/fotos/{foto_id}")
def excluir_foto(foto_id: int, request: Request, sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    """Quem enviou ou o admin."""
    registro = _foto(foto_id)
    _alvo(registro["alvo"], sessao, editar=True)
    if registro["tecnico"].strip().lower() != sessao.username.strip().lower() and not permissoes.eh_admin(sessao.username):
        raise HTTPException(403, "Só quem enviou pode excluir.")
    campo_db.apagar_foto(registro)
    registrar_auditoria(request, sessao, "campo.foto_excluir",
                        _alvo_auditoria(registro["alvo"], "", {"rotulo": "Foto", "antes": registro["tipo"], "depois": "Excluída"}))
    return {"success": True}


def _alvo_auditoria(alvo: str, nome: str, *alteracoes: dict[str, Any]) -> dict[str, Any]:
    tipo, _, chave = alvo.partition(":")
    if tipo == "rompimento":
        nome = (campo_db.linha("SELECT cabo FROM rompimentos WHERE id = ?", int(chave)) or {}).get("cabo") or ""
        return {"cabo": nome, "alteracoes": list(alteracoes)}
    return {"cto": chave if tipo == "ceo" else nome.strip() or f"CTO {chave}", "alteracoes": list(alteracoes)}


# ------------------------------------------------------------------ rompimentos

CausaRompimento = Literal["Caminhão", "Poda", "Poste", "Vandalismo", "Animal", "Outra"]
FOTOS_ROMPIMENTO = ("Rompimento", "Emenda", "Cabo no poste")
_MESES_REPETIDO = 6
_MINIMO_REPETIDO = 2


class NovoRompimento(BaseModel):
    cabo: str = Field(min_length=1, max_length=80)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    texto: str = Field(max_length=160)
    texto_faixa: str = Field(max_length=200)
    perto: str | None = Field(default=None, max_length=60)
    perto_m: int | None = Field(default=None, ge=0, le=100_000)
    faixa: list[list[tuple[float, float]]] = Field(default_factory=list, max_length=20)


def _rompimento(registro: int) -> dict[str, Any]:
    r = campo_db.linha("SELECT * FROM rompimentos WHERE id = ?", registro)
    if not r:
        raise HTTPException(404, "Rompimento não encontrado.")
    return r


def _aberto(registro: int) -> dict[str, Any]:
    r = _rompimento(registro)
    if r["concluido_em"]:
        raise HTTPException(409, "Rompimento já concluído. Atualize a tela.")
    return r


def _repetidos() -> list[dict[str, Any]]:
    corte = (date.today() - timedelta(days=_MESES_REPETIDO * 30)).isoformat()
    por_cabo: dict[str, list[str | None]] = defaultdict(list)
    for r in campo_db.linhas("SELECT cabo, causa FROM rompimentos WHERE criado_em >= ?", corte):
        por_cabo[r["cabo"]].append(r["causa"])
    saida = []
    for cabo, causas in por_cabo.items():
        if len(causas) >= _MINIMO_REPETIDO:
            causa, vezes = Counter(c for c in causas if c).most_common(1)[0] if any(causas) else (None, 0)
            saida.append({"cabo": cabo, "vezes": len(causas), "causa": causa, "vezes_causa": vezes})
    return sorted(saida, key=lambda r: -r["vezes"])


@router.get("/rompimentos")
def listar_rompimentos(_sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    itens = campo_db.linhas("SELECT id, criado_em, tecnico, cabo, lat, lng, texto, perto, perto_m, causa, equipe_em, concluido_em "
                            "FROM rompimentos ORDER BY id DESC LIMIT 300")
    return {"success": True, "results": _com_nomes(itens, "tecnico"), "repetidos": _repetidos(), "meses": _MESES_REPETIDO}


@router.post("/rompimentos")
def criar_rompimento(dados: NovoRompimento, request: Request, sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    registro = campo_db.executar(
        "INSERT INTO rompimentos (criado_em, tecnico, cabo, lat, lng, texto, texto_faixa, perto, perto_m, faixa) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        campo_db.agora(), sessao.username, dados.cabo, dados.lat, dados.lng, dados.texto, dados.texto_faixa, dados.perto,
        dados.perto_m, json.dumps(dados.faixa))
    registrar_auditoria(request, sessao, "campo.rompimento_registrar",
                        {"cabo": dados.cabo, "alteracoes": [{"rotulo": "Local", "depois": dados.texto}]}, referencia=(dados.lat, dados.lng))
    return {"success": True, "id": registro}


@router.get("/rompimentos/{registro}")
def ver_rompimento(registro: int, _sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    r = _com_nomes([_rompimento(registro)], "tecnico", "concluido_por")[0]
    r["faixa"] = campo_db.de_json(r["faixa"], [])
    return {"success": True, "rompimento": r, "fotos": _com_nomes(campo_db.fotos_de(f"rompimento:{registro}"), "tecnico")}


class MudancaRompimento(BaseModel):
    causa: CausaRompimento | None = None
    equipe_no_local: bool | None = None


@router.put("/rompimentos/{registro}")
def alterar_rompimento(
    registro: int, dados: MudancaRompimento, request: Request, sessao: TechnicianSession = Depends(_rede)
) -> dict[str, Any]:
    r = _aberto(registro)
    mudancas = []
    if dados.causa and dados.causa != r["causa"]:
        campo_db.executar("UPDATE rompimentos SET causa = ? WHERE id = ?", dados.causa, registro)
        mudancas.append({"rotulo": "Causa", "depois": dados.causa, **({"antes": r["causa"]} if r["causa"] else {})})
    if dados.equipe_no_local is not None and dados.equipe_no_local != bool(r["equipe_em"]):
        campo_db.executar("UPDATE rompimentos SET equipe_em = ? WHERE id = ?", campo_db.agora() if dados.equipe_no_local else None, registro)
        mudancas.append({"rotulo": "Equipe no local", "depois": "Sim" if dados.equipe_no_local else "Não"})
    if mudancas:
        registrar_auditoria(request, sessao, "campo.rompimento_editar", {"cabo": r["cabo"], "alteracoes": mudancas},
                            referencia=(r["lat"], r["lng"]))
    return {"success": True}


@router.post("/rompimentos/{registro}/concluir")
def concluir_rompimento(registro: int, request: Request, sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    r = _aberto(registro)
    if not r["causa"]:
        raise HTTPException(422, "Escolha a causa antes de concluir.")
    tiradas = {f["tipo"] for f in campo_db.fotos_de(f"rompimento:{registro}")}
    faltam = [f for f in FOTOS_ROMPIMENTO if f not in tiradas]
    if faltam:
        raise HTTPException(422, f"Falta a foto: {', '.join(faltam)}.")
    campo_db.executar("UPDATE rompimentos SET concluido_em = ?, concluido_por = ? WHERE id = ?", campo_db.agora(), sessao.username, registro)
    registrar_auditoria(request, sessao, "campo.rompimento_concluir",
                        {"cabo": r["cabo"], "alteracoes": [{"rotulo": "Causa", "depois": r["causa"]}]}, referencia=(r["lat"], r["lng"]))
    return {"success": True}


@router.delete("/rompimentos/{registro}")
def excluir_rompimento(registro: int, request: Request, sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    """Registro errado: quem marcou, enquanto aberto; o admin, sempre."""
    r = _rompimento(registro)
    if not permissoes.eh_admin(sessao.username) and (r["concluido_em"] or r["tecnico"].strip().lower() != sessao.username.strip().lower()):
        raise HTTPException(403, "Só quem registrou pode excluir, antes de concluir.")
    for foto in campo_db.linhas("SELECT * FROM fotos WHERE alvo = ?", f"rompimento:{registro}"):
        campo_db.apagar_foto(foto)
    campo_db.executar("DELETE FROM rompimentos WHERE id = ?", registro)
    registrar_auditoria(request, sessao, "campo.rompimento_excluir",
                        {"cabo": r["cabo"], "alteracoes": [{"rotulo": "Rompimento", "antes": r["texto"], "depois": "Excluído"}]})
    return {"success": True}


# ------------------------------------------------------------------ ficha da CTO e da CEO

_RAMAL = re.compile(r"^([A-Z]+)-(?:CTO-?(\d+)\.|(?:SPL-)?H(\d+)(?!\d))", re.I)
_MAX_HISTORICO = 30


def ramal_de(nome: str) -> str | None:
    """Mesma regra de utils/projetoRede.ts: SPE-CTO5.4 e SPE-H05-06FO → SPE-H5."""
    m = _RAMAL.match(nome or "")
    return f"{m.group(1).upper()}-H{int(m.group(2) or m.group(3))}" if m else None


def _agrupar(itens: list[dict[str, Any]], tipo: str, texto: Any) -> list[dict[str, Any]]:
    """Um item do histórico por dia e técnico."""
    grupos: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for i in itens:
        grupos[(i["em"][:10], i["tecnico"])].append(i)
    return [{"tipo": tipo, "texto": texto(len(g)), "tecnico": tecnico, "em": g[0]["em"]} for (_, tecnico), g in grupos.items()]


@router.get("/ficha")
def ver_ficha(alvo: str = Query(max_length=40), nome: str = Query(default="", max_length=60),
              sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    tipo = _alvo(alvo, sessao)
    fotos = campo_db.fotos_de(alvo)
    historico = campo_db.linhas("SELECT tipo, texto, tecnico, em FROM eventos WHERE alvo = ? ORDER BY id DESC LIMIT ?", alvo, _MAX_HISTORICO)
    historico += _agrupar([{**f, "em": f["criado_em"]} for f in fotos], "foto", lambda n: "1 foto nova" if n == 1 else f"{n} fotos novas")
    if tipo == "cto":
        medidas = campo_db.linhas("SELECT tecnico, em FROM portas WHERE dp_pk = ? ORDER BY id DESC LIMIT 200", int(alvo[4:]))
        historico += _agrupar(medidas, "potencia", lambda n: "Potência medida em 1 porta" if n == 1 else f"Potência medida em {n} portas")
    if permissoes.pode(sessao.username, "tela_rede"):
        ramal = ramal_de(nome)
        for r in campo_db.linhas("SELECT id, cabo, perto, tecnico, criado_em FROM rompimentos ORDER BY id DESC LIMIT 300"):
            if (nome and r["perto"] == nome) or (ramal and ramal_de(r["cabo"]) == ramal):
                historico.append({"tipo": "rompimento", "id": r["id"], "texto": f"Rompimento em {r['cabo']}", "tecnico": r["tecnico"],
                                  "em": r["criado_em"]})
    historico.sort(key=lambda h: h["em"], reverse=True)
    nota = campo_db.linha("SELECT texto, tecnico, em FROM notas WHERE alvo = ?", alvo)
    return {"success": True, "nota": _com_nomes([nota], "tecnico")[0] if nota else None, "fotos": _com_nomes(fotos, "tecnico"),
            "historico": _com_nomes(historico[:_MAX_HISTORICO], "tecnico")}


class NotaFicha(BaseModel):
    alvo: str = Field(max_length=40)
    nome: str = Field(default="", max_length=60)
    texto: str = Field(max_length=1000)


@router.put("/ficha")
def salvar_nota(dados: NotaFicha, request: Request, sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    if _alvo(dados.alvo, sessao, editar=True) == "rompimento":
        raise HTTPException(422, "Item inválido.")
    texto = dados.texto.strip()
    antes = (campo_db.linha("SELECT texto FROM notas WHERE alvo = ?", dados.alvo) or {}).get("texto") or ""
    if texto == antes:
        return {"success": True}
    if texto:
        campo_db.executar("INSERT OR REPLACE INTO notas (alvo, texto, tecnico, em) VALUES (?, ?, ?, ?)",
                          dados.alvo, texto, sessao.username, campo_db.agora())
    else:
        campo_db.executar("DELETE FROM notas WHERE alvo = ?", dados.alvo)
    registrar_auditoria(request, sessao, "campo.ficha", _alvo_auditoria(
        dados.alvo, dados.nome, {"rotulo": "Observações", "depois": texto or "(vazia)", **({"antes": antes} if antes else {})}))
    return {"success": True}


class ServicoFicha(BaseModel):
    alvo: str = Field(max_length=40)
    nome: str = Field(default="", max_length=60)
    texto: str = Field(min_length=3, max_length=200)


@router.post("/ficha/servico")
def registrar_servico(dados: ServicoFicha, request: Request, sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    if _alvo(dados.alvo, sessao, editar=True) == "rompimento" or not dados.texto.strip():
        raise HTTPException(422, "Descreva o serviço.")
    campo_db.evento(dados.alvo, "servico", dados.texto.strip(), sessao.username)
    registrar_auditoria(request, sessao, "campo.servico",
                        _alvo_auditoria(dados.alvo, dados.nome, {"rotulo": "Serviço", "depois": dados.texto.strip()}))
    return {"success": True}


# ------------------------------------------------------------------ potência por porta


@router.get("/cto/{dp_pk}/portas")
def ver_portas(dp_pk: int, sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    """Última medida de cada porta."""
    _alvo(f"cto:{dp_pk}", sessao)
    itens = campo_db.linhas("SELECT porta, dbm, tecnico, em FROM portas WHERE id IN "
                            "(SELECT MAX(id) FROM portas WHERE dp_pk = ? GROUP BY porta) ORDER BY porta", dp_pk)
    return {"success": True, "results": _com_nomes(itens, "tecnico")}


class MedidaPorta(BaseModel):
    porta: int = Field(ge=1, le=64)
    dbm: float = Field(ge=-50, le=10)
    nome: str = Field(default="", max_length=60)


@router.post("/cto/{dp_pk}/portas")
def medir_porta(
    dp_pk: int, dados: MedidaPorta, request: Request, sessao: TechnicianSession = Depends(get_current_session)
) -> dict[str, Any]:
    _alvo(f"cto:{dp_pk}", sessao, editar=True)
    antes = campo_db.linha("SELECT dbm FROM portas WHERE dp_pk = ? AND porta = ? ORDER BY id DESC LIMIT 1", dp_pk, dados.porta)
    campo_db.executar("INSERT INTO portas (dp_pk, porta, dbm, tecnico, em) VALUES (?, ?, ?, ?, ?)",
                      dp_pk, dados.porta, round(dados.dbm, 1), sessao.username, campo_db.agora())
    registrar_auditoria(request, sessao, "campo.potencia_porta", _alvo_auditoria(f"cto:{dp_pk}", dados.nome, {
        "rotulo": f"Porta {dados.porta}", "depois": f"{dados.dbm:.1f} dBm", **({"antes": f"{antes['dbm']:.1f} dBm"} if antes else {})}))
    return {"success": True}


# ------------------------------------------------------------------ sinal piorando e preventivas


@router.get("/sinal")
def sinal_piorando(dias: Literal["7", "30", "90"] = "30", ctx: AuthContext = Depends(exigir("tela_sinal"))) -> dict[str, Any]:
    return {"success": True, **leituras.tendencia(int(dias))}


_PREVENTIVA_ALVO = re.compile(r"^(cto:\d{1,9}|cabo:[\w .\-]{1,80})$")
_FEITAS_DIAS = 90
_MAX_SEM_VISITA = 10


def _sugeridas(rede: bool) -> list[dict[str, Any]]:
    itens = [{"grupo": "Sinal piorando", "alvo": f"cto:{c['dp_pk']}", "nome": c["nome"],
              "detalhe": f"{c['piores']} clientes, {_db(c['db'])} dB em 30 dias"} for c in leituras.tendencia(30)["ctos"]]
    itens += [{"grupo": "Muitas quedas", "alvo": f"cto:{c['dp_pk']}", "nome": c["nome"],
               "detalhe": f"{c['clientes']} clientes caíram {c['quedas']} vezes ou mais na semana"} for c in leituras.ctos_com_quedas()]
    if rede:
        itens += [{"grupo": "Rompimento repetido", "alvo": f"cabo:{r['cabo']}", "nome": r["cabo"],
                   "detalhe": f"{r['vezes']} rompimentos em {_MESES_REPETIDO} meses"} for r in _repetidos()]
    # Sem foto nem medida: as de mais clientes primeiro, para não virar uma lista de toda a rede.
    itens += [{"grupo": "Sem visita", "alvo": f"cto:{c['dp_pk']}", "nome": c["dp_nome"], "detalhe": f"{c['clientes']} {'cliente' if c['clientes'] == 1 else 'clientes'}. Falta foto e potência das portas"}
              for c in campo_db.linhas(
                  "SELECT dp_pk, dp_nome, COUNT(*) AS clientes FROM conexoes WHERE dp_pk IS NOT NULL AND dp_pk NOT IN (SELECT dp_pk FROM portas) "
                  "AND 'cto:' || dp_pk NOT IN (SELECT alvo FROM fotos) GROUP BY dp_pk ORDER BY COUNT(*) DESC LIMIT ?", _MAX_SEM_VISITA)]
    return itens


def _db(valor: float) -> str:
    return f"{valor:.1f}".replace(".", ",").replace("-", "−")


@router.get("/preventivas")
def listar_preventivas(ctx: AuthContext = Depends(exigir("tela_sinal"))) -> dict[str, Any]:
    eu = ctx.session.username
    corte = (date.today() - timedelta(days=_FEITAS_DIAS)).isoformat()
    registros = campo_db.linhas("SELECT * FROM preventivas WHERE feita_em IS NULL OR feita_em >= ? ORDER BY data, id", corte)
    if not permissoes.pode(eu, "tela_rede"):
        registros = [r for r in registros if not r["alvo"].startswith("cabo:")]
    # Agendada ou feita há pouco não volta como sugestão.
    recente = (date.today() - timedelta(days=30)).isoformat()
    ocupados = {(r["alvo"], r["motivo"]) for r in registros if not r["feita_em"] or r["feita_em"] >= recente}
    for r in registros:
        r["minha"] = r["tecnico"] == eu.strip().lower()
    nomeados = _com_nomes(registros, "tecnico", "feita_por")
    return {
        "success": True,
        "sugeridas": [s for s in _sugeridas(permissoes.pode(eu, "tela_rede")) if (s["alvo"], s["grupo"]) not in ocupados],
        "agendadas": [r for r in nomeados if not r["feita_em"]],
        "feitas": sorted((r for r in nomeados if r["feita_em"]), key=lambda r: r["feita_em"], reverse=True),
    }


@router.get("/preventivas/detalhe")
def ver_preventiva(alvo: str = Query(max_length=90), motivo: str = Query(min_length=1, max_length=40),
                   ctx: AuthContext = Depends(exigir("tela_sinal"))) -> dict[str, Any]:
    """O que levou à preventiva, o que falta registrar e a última visita."""
    eu = ctx.session.username
    if not _PREVENTIVA_ALVO.match(alvo):
        raise HTTPException(422, "Item inválido.")
    rede = permissoes.pode(eu, "tela_rede")
    if alvo.startswith("cabo:") and not rede:
        raise HTTPException(403, "Sem permissão para a Rede óptica.")
    agendada = campo_db.linha("SELECT * FROM preventivas WHERE alvo = ? AND motivo = ? AND feita_em IS NULL", alvo, motivo)
    ultima = campo_db.linha("SELECT nome, detalhe FROM preventivas WHERE alvo = ? AND motivo = ? ORDER BY id DESC LIMIT 1", alvo, motivo)
    sugerida = next((s for s in _sugeridas(rede) if s["alvo"] == alvo and s["grupo"] == motivo), None)
    clientes: list[dict[str, Any]] = []
    falta: list[str] = []
    if alvo.startswith("cto:"):
        dp_pk = int(alvo[4:])
        clientes = leituras.clientes_da_cto(dp_pk)
        for c in clientes:
            c["afetado"] = (motivo == "Sinal piorando" and c["db"] is not None and c["db"] <= -leituras.PIORA_CTO_DB) or (
                motivo == "Muitas quedas" and (c["quedas"] or 0) >= leituras.QUEDAS_NA_SEMANA)
        tipos = {f["tipo"] for f in campo_db.linhas("SELECT tipo FROM fotos WHERE alvo = ?", alvo)}
        falta = [f"Foto da CTO {t.lower()}" for t in ("Fechada", "Aberta") if t not in tipos]
        if not campo_db.linha("SELECT 1 FROM portas WHERE dp_pk = ? LIMIT 1", dp_pk):
            falta.append("Potência das portas")
        visitas = campo_db.linhas(
            "SELECT * FROM (SELECT texto, tecnico, em FROM eventos WHERE alvo = ? UNION ALL SELECT 'Foto', tecnico, criado_em FROM fotos "
            "WHERE alvo = ? UNION ALL SELECT 'Potência medida', tecnico, em FROM portas WHERE dp_pk = ?) ORDER BY em DESC LIMIT 1",
            alvo, alvo, dp_pk)
        conexao = campo_db.linha("SELECT dp_nome FROM conexoes WHERE dp_pk = ? AND dp_nome IS NOT NULL LIMIT 1", dp_pk)
        nome = (conexao or {}).get("dp_nome")
        quebras = []
    else:
        nome = alvo[5:]
        quebras = campo_db.linhas("SELECT id, texto, causa, criado_em, tecnico FROM rompimentos WHERE cabo = ? ORDER BY id DESC LIMIT 20", nome)
        visitas = [{"texto": "Rompimento", "tecnico": q["tecnico"], "em": q["criado_em"]} for q in quebras[:1]]
        feita = campo_db.linha("SELECT resultado AS texto, feita_por AS tecnico, feita_em AS em FROM preventivas "
                               "WHERE alvo = ? AND feita_em IS NOT NULL ORDER BY feita_em DESC LIMIT 1", alvo)
        if feita and (not visitas or feita["em"] > visitas[0]["em"]):
            visitas = [feita]
    if agendada:
        agendada["minha"] = agendada["tecnico"] == eu.strip().lower()
        agendada = _com_nomes([agendada], "tecnico", "feita_por")[0]
    return {
        "success": True,
        "nome": nome or (ultima or sugerida or {}).get("nome") or "CTO",
        "detalhe": (agendada or sugerida or ultima or {}).get("detalhe") or "",
        "agendada": agendada,
        "clientes": clientes,
        "falta": falta,
        "visita": _com_nomes(visitas, "tecnico")[0] if visitas else None,
        "rompimentos": [{k: q[k] for k in ("id", "texto", "causa", "criado_em")} for q in quebras],
    }


@router.get("/preventivas/tecnicos")
def tecnicos_preventiva(ctx: AuthContext = Depends(exigir("preventiva_agendar"))) -> dict[str, Any]:
    return {"success": True, "results": [{"usuario": t["usuario"], "nome": t["nome"] or t["usuario"]}
                                         for t in permissoes.estado()["usuarios"] if not t["nunca_entrou"]]}


class NovaPreventiva(BaseModel):
    alvo: str = Field(max_length=90)
    nome: str = Field(min_length=1, max_length=80)
    motivo: str = Field(min_length=1, max_length=40)
    detalhe: str = Field(default="", max_length=160)
    tecnico: str = Field(min_length=1, max_length=64)
    data: date


@router.post("/preventivas")
async def agendar_preventiva(
    dados: NovaPreventiva, request: Request, ctx: AuthContext = Depends(exigir("preventiva_agendar"))
) -> dict[str, Any]:
    tecnico = dados.tecnico.strip().lower()
    if not _PREVENTIVA_ALVO.match(dados.alvo) or dados.data < date.today():
        raise HTTPException(422, "Data anterior a hoje." if dados.data < date.today() else "Item inválido.")
    if tecnico not in {t["usuario"] for t in permissoes.estado()["usuarios"]}:
        raise HTTPException(422, "Técnico não encontrado.")
    if campo_db.linha("SELECT 1 FROM preventivas WHERE alvo = ? AND motivo = ? AND feita_em IS NULL", dados.alvo, dados.motivo):
        raise HTTPException(409, "Preventiva já agendada. Atualize a tela.")
    registro = campo_db.executar(
        "INSERT INTO preventivas (alvo, nome, motivo, detalhe, tecnico, data, criado_por, criado_em) VALUES (?,?,?,?,?,?,?,?)",
        dados.alvo, dados.nome, dados.motivo, dados.detalhe, tecnico, dados.data.isoformat(), ctx.session.username, campo_db.agora())
    registrar_auditoria(request, ctx.session, "campo.preventiva_agendar", {"cto": dados.nome, "alteracoes": [
        {"rotulo": "Preventiva", "depois": f"{dados.motivo}, {dados.data:%d/%m}, {estoque.nome_de(tecnico)}"}]})
    if avisos.configurado():
        await avisos.enviar_para(tecnico, {"titulo": "Preventiva agendada", "corpo": f"{dados.nome} — {dados.motivo} · {dados.data:%d/%m}",
                                           "url": "/preventivas", "tag": f"preventiva-{registro}"})
    return {"success": True, "id": registro}


def _preventiva_aberta(registro: int) -> dict[str, Any]:
    r = campo_db.linha("SELECT * FROM preventivas WHERE id = ?", registro)
    if not r:
        raise HTTPException(404, "Preventiva não encontrada.")
    if r["feita_em"]:
        raise HTTPException(409, "Preventiva já concluída. Atualize a tela.")
    return r


class ResultadoPreventiva(BaseModel):
    resultado: str = Field(min_length=3, max_length=300)


@router.post("/preventivas/{registro}/feita")
def concluir_preventiva(
    registro: int, dados: ResultadoPreventiva, request: Request, ctx: AuthContext = Depends(exigir("tela_sinal"))
) -> dict[str, Any]:
    r = _preventiva_aberta(registro)
    eu = ctx.session.username.strip().lower()
    if r["tecnico"] != eu and not permissoes.pode(eu, "preventiva_agendar"):
        raise HTTPException(403, "Só o técnico da preventiva pode concluir.")
    resultado = dados.resultado.strip()
    if not resultado:
        raise HTTPException(422, "Descreva o que foi feito.")
    campo_db.executar("UPDATE preventivas SET feita_em = ?, feita_por = ?, resultado = ? WHERE id = ?", campo_db.agora(), eu, resultado, registro)
    if r["alvo"].startswith("cto:"):
        campo_db.evento(r["alvo"], "servico", f"Preventiva: {resultado}", ctx.session.username)
    registrar_auditoria(request, ctx.session, "campo.preventiva_concluir",
                        {"cto": r["nome"], "alteracoes": [{"rotulo": r["motivo"], "depois": resultado}]})
    return {"success": True}


@router.delete("/preventivas/{registro}")
def cancelar_preventiva(registro: int, request: Request, ctx: AuthContext = Depends(exigir("preventiva_agendar"))) -> dict[str, Any]:
    r = _preventiva_aberta(registro)
    campo_db.executar("DELETE FROM preventivas WHERE id = ?", registro)
    registrar_auditoria(request, ctx.session, "campo.preventiva_cancelar",
                        {"cto": r["nome"], "alteracoes": [{"rotulo": "Preventiva", "antes": r["motivo"], "depois": "Cancelada"}]})
    return {"success": True}


# ------------------------------------------------------------------ indicadores (admin)

_MAX_EVENTOS = 50_000
_DIAS_VOLTOU = 30
# OS iniciada num dia e finalizada em outro distorce a média.
_DURACAO_MAXIMA_S = 12 * 3600
_TOPO = 5


def finalizacoes(de: str, ate: str) -> list[dict[str, Any]]:
    """Última finalização de cada OS no período, sem as desfeitas."""
    eventos, _ = audit.consultar(acao="os.", de=de, ate=ate, limite=_MAX_EVENTOS)
    ultimas: dict[Any, dict[str, Any]] = {}
    for ev in reversed(eventos):
        alvo = ev.get("alvo") or {}
        chave = alvo.get("op_os_pk") or alvo.get("ticket_pk")
        if ev.get("acao") == "os.finalizar":
            ultimas[chave] = {**alvo, "quando": ev.get("quando"), "tecnico": ev.get("tecnico")}
        elif ev.get("acao") == "os.desfazer_finalizacao":
            ultimas.pop(chave, None)
    return list(ultimas.values())


def _resumo(todas: list[dict[str, Any]], de: str, ate: str) -> dict[str, Any]:
    do_periodo = [f for f in todas if de <= str(f["quando"])[:10] <= ate]
    duracoes = [f["duracao_s"] for f in do_periodo if isinstance(f.get("duracao_s"), int) and 0 < f["duracao_s"] <= _DURACAO_MAXIMA_S]
    por_cliente: dict[Any, list[datetime]] = defaultdict(list)
    for f in todas:
        if f.get("client_pk"):
            por_cliente[f["client_pk"]].append(datetime.fromisoformat(f["quando"]))
    # Voltou: o cliente já tinha outra OS finalizada nos 30 dias anteriores.
    voltaram = [f for f in do_periodo if f.get("client_pk") and any(
        timedelta(0) < datetime.fromisoformat(f["quando"]) - outra <= timedelta(days=_DIAS_VOLTOU) for outra in por_cliente[f["client_pk"]])]
    reparos = [r for r in campo_db.linhas(
        "SELECT criado_em, concluido_em FROM rompimentos WHERE criado_em >= ? AND criado_em <= ?", de, f"{ate} 23:59:59")]
    tempos = [(datetime.fromisoformat(r["concluido_em"]) - datetime.fromisoformat(r["criado_em"])).total_seconds()
              for r in reparos if r["concluido_em"]]
    return {"finalizadas": len(do_periodo), "tempo_medio_s": round(sum(duracoes) / len(duracoes)) if duracoes else None,
            "voltaram": len(voltaram), "rompimentos": len(reparos), "reparo_medio_s": round(sum(tempos) / len(tempos)) if tempos else None,
            "_periodo": do_periodo, "_voltaram": {f["client_pk"] for f in voltaram}}


@router.get("/indicadores")
def indicadores(dias: Literal["7", "30", "90"] = "30", sessao: TechnicianSession = Depends(get_current_session)) -> dict[str, Any]:
    if not permissoes.eh_admin(sessao.username):
        raise HTTPException(403, "Só o admin vê os indicadores.")
    n, hoje = int(dias), date.today()
    de, antes = hoje - timedelta(days=n - 1), hoje - timedelta(days=2 * n - 1)
    todas = finalizacoes((antes - timedelta(days=_DIAS_VOLTOU)).isoformat(), hoje.isoformat())
    atual = _resumo(todas, de.isoformat(), hoje.isoformat())
    anterior = _resumo(todas, antes.isoformat(), (de - timedelta(days=1)).isoformat())
    registros = {r["op_pk"]: r for r in campo_db.linhas("SELECT op_pk, causa, dp_nome FROM registros_os")}
    da_conexao = {c["client_pk"]: c["dp_nome"] for c in campo_db.linhas("SELECT client_pk, dp_nome FROM conexoes WHERE dp_nome IS NOT NULL")}
    causas: Counter[str] = Counter()
    ctos: Counter[str] = Counter()
    reincidentes: dict[str, set[Any]] = defaultdict(set)
    for f in atual["_periodo"]:
        registro = registros.get(f.get("op_os_pk")) or {}
        if registro.get("causa"):
            causas[registro["causa"]] += 1
        cto = registro.get("dp_nome") or da_conexao.get(f.get("client_pk"))
        if cto:
            ctos[cto] += 1
            if f.get("client_pk") in atual["_voltaram"]:
                reincidentes[cto].add(f["client_pk"])
    piorando = {c["nome"] for c in leituras.tendencia(30)["ctos"]}
    return {
        "success": True,
        "de": de.isoformat(), "ate": hoje.isoformat(),
        "atual": {k: v for k, v in atual.items() if k[0] != "_"}, "anterior": {k: v for k, v in anterior.items() if k[0] != "_"},
        "causas": [{"nome": c, "total": t} for c, t in causas.most_common()], "sem_causa": atual["finalizadas"] - sum(causas.values()),
        "ctos": [{"nome": c, "total": t, "piorando": c in piorando, "reincidentes": len(reincidentes[c])}
                 for c, t in ctos.most_common(_TOPO) if t > 1],
    }
