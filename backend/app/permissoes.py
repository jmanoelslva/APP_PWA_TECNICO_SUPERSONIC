"""Permissões por perfil, com exceção por técnico (tela Permissões).

Arquivo JSON em PERMISSOES_PATH. Admin (ADMIN_USUARIOS, só no servidor) tem tudo.
Técnico sem registro segue o perfil padrão. Bloqueio só no app: o Controllr não muda.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from typing import Any

from . import config

logger = logging.getLogger(__name__)

# Chave, nome e grupo de cada ação (a ordem é a da tela).
ACOES: list[tuple[str, str, str]] = [
    ("coletor", "Coletor de OLTs", "Acesso"),
    ("auditoria", "Auditoria", "Acesso"),
    ("onu_remover", "Remover ONU", "ONU"),
    ("onu_associar", "Associar ONU a cliente", "ONU"),
    ("onu_reiniciar", "Reiniciar e renomear ONU", "ONU"),
    ("cto_cadastrar", "Cadastrar CTO", "CTO"),
    ("cto_editar", "Editar CTO", "CTO"),
    ("cto_excluir", "Excluir CTO", "CTO"),
    ("fin_ver", "Ver Financeiro", "Financeiro"),
    ("fin_liberar", "Liberação de confiança", "Financeiro"),
    ("os_desfazer", "Desfazer etapa da OS", "OS"),
    ("chamado_excluir", "Excluir mensagem e anexo", "Chamado"),
    ("tela_offline", "Clientes offline", "Telas"),
    ("tela_mapa", "Mapa de CTOs", "Telas"),
    ("tela_rede", "Rede óptica", "Telas"),
    ("tela_sinal", "Sinal piorando e preventivas", "Telas"),
    ("ceo_editar", "Editar CEO do projeto", "Rede óptica"),
    ("cabo_editar", "Editar cabos de fibra", "Rede óptica"),
    ("ficha_editar", "Editar ficha da CTO e da CEO", "Rede óptica"),
    ("preventiva_agendar", "Agendar preventiva", "Rede óptica"),
    ("estoque_gerir", "Setor de estoque", "Estoque"),
    ("firmwares", "Firmwares", "Firmwares"),
    ("firmware_enviar", "Enviar firmware", "Firmwares"),
    ("firmware_excluir", "Excluir firmware", "Firmwares"),
]
CHAVES = [a[0] for a in ACOES]
NOME = {a[0]: a[1] for a in ACOES}
# Ferramentas sensíveis, Rede óptica, editar CEO, agendar preventiva, excluir CTO, excluir do chamado, setor de estoque e alterar firmwares começam fechados; o resto começa liberado (nada muda até o admin bloquear).
FECHADAS = {"coletor", "auditoria", "cto_excluir", "chamado_excluir", "tela_rede", "ceo_editar", "cabo_editar", "preventiva_agendar", "estoque_gerir", "firmware_enviar", "firmware_excluir"}
LIBERA_TODOS = {"*", "todos"}
HISTORICO_MAX = 300
PERFIL_INICIAL = "completo"

_trava = threading.Lock()
_dados: dict[str, Any] | None = None


class ErroPermissao(ValueError):
    """Pedido inválido na tela (perfil inexistente, admin, nome repetido)."""


def _normalizar(u: str) -> str:
    return u.strip().lower()


def eh_admin(usuario: str) -> bool:
    return _normalizar(usuario) in config.ADMIN_USUARIOS


def _acoes_iniciais() -> dict[str, bool]:
    return {k: k not in FECHADAS for k in CHAVES}


def _inicial() -> dict[str, Any]:
    """Sem arquivo: perfil Completo (padrão) e as listas do backend.env como exceção."""
    perfil = {"nome": "Completo", "acoes": _acoes_iniciais()}
    dados: dict[str, Any] = {"perfis": {PERFIL_INICIAL: perfil}, "padrao": PERFIL_INICIAL, "usuarios": {}, "historico": []}
    for acesso, lista in (("coletor", config.COLETOR_USUARIOS), ("auditoria", config.AUDITORIA_USUARIOS)):
        if lista & LIBERA_TODOS:
            perfil["acoes"][acesso] = True
        for u in lista - LIBERA_TODOS:
            dados["usuarios"].setdefault(u, {"nome": None, "perfil": PERFIL_INICIAL, "excecoes": {}})["excecoes"][acesso] = True
    return dados


def _migrar(dados: dict[str, Any]) -> dict[str, Any]:
    """Formato antigo (todos + coletor/auditoria por técnico) → perfis; e ações novas nos perfis."""
    if "perfis" not in dados:
        perfil = {"nome": "Completo", "acoes": _acoes_iniciais()}
        for acesso, ligado in (dados.get("todos") or {}).items():
            if acesso in perfil["acoes"] and ligado:
                perfil["acoes"][acesso] = True
        usuarios = {}
        for u, r in (dados.get("usuarios") or {}).items():
            excecoes = {a: True for a in FECHADAS if r.get(a) and not perfil["acoes"][a]}
            usuarios[u] = {"nome": r.get("nome"), "visto": r.get("visto", False), "perfil": PERFIL_INICIAL,
                           "excecoes": excecoes}
        dados = {"perfis": {PERFIL_INICIAL: perfil}, "padrao": PERFIL_INICIAL, "usuarios": usuarios,
                 "historico": [], "_migrado": True}
    for perfil in dados["perfis"].values():
        for k in CHAVES:
            perfil["acoes"].setdefault(k, k not in FECHADAS)
    return dados


def _carregar() -> dict[str, Any]:
    global _dados
    if _dados is None:
        try:
            with open(config.PERMISSOES_PATH, encoding="utf-8") as f:
                _dados = _migrar(json.load(f))
            if _dados.pop("_migrado", False):
                _gravar(_dados)
        except FileNotFoundError:
            _dados = _inicial()
            _gravar(_dados)
        except (OSError, ValueError):
            logger.exception("Permissões: não foi possível ler %s; só o admin tem acesso", config.PERMISSOES_PATH)
            _dados = {"perfis": {}, "padrao": None, "usuarios": {}, "historico": []}
    return _dados


def _gravar(dados: dict[str, Any]) -> None:
    caminho = config.PERMISSOES_PATH
    os.makedirs(os.path.dirname(caminho) or ".", exist_ok=True)
    temporario = f"{caminho}.tmp"
    with open(temporario, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    os.replace(temporario, caminho)


def recarregar() -> None:
    """Esquece o que está em memória (testes)."""
    global _dados
    with _trava:
        _dados = None


def _perfil_de(dados: dict[str, Any], registro: dict[str, Any] | None) -> dict[str, Any] | None:
    pid = (registro or {}).get("perfil") or dados.get("padrao")
    return dados["perfis"].get(pid) or dados["perfis"].get(dados.get("padrao"))


def _efetivas(dados: dict[str, Any], usuario: str) -> dict[str, bool]:
    if eh_admin(usuario):
        return {k: True for k in CHAVES}
    registro = dados["usuarios"].get(_normalizar(usuario))
    perfil = _perfil_de(dados, registro) or {"acoes": {}}
    excecoes = (registro or {}).get("excecoes") or {}
    return {k: bool(excecoes.get(k, perfil["acoes"].get(k, False))) for k in CHAVES}


def pode(usuario: str, acao: str) -> bool:
    with _trava:
        return _efetivas(_carregar(), usuario).get(acao, False)


def efetivas(usuario: str) -> dict[str, bool]:
    with _trava:
        return _efetivas(_carregar(), usuario)


def visto(usuario: str, nome: str | None) -> None:
    """Técnico que entrou no app aparece na lista (grava só quando é novo ou mudou o nome)."""
    u = _normalizar(usuario)
    with _trava:
        dados = _carregar()
        atual = dados["usuarios"].get(u)
        if atual is not None and atual.get("visto") and (not nome or atual.get("nome") == nome):
            return
        # Novo técnico fica no perfil padrão de agora (trocar o padrão depois não o move).
        registro = dados["usuarios"].setdefault(u, {"nome": None, "perfil": dados.get("padrao"), "excecoes": {}})
        registro["visto"] = True
        if nome:
            registro["nome"] = nome
        _gravar(dados)


def estado() -> dict[str, Any]:
    with _trava:
        dados = _carregar()
        usuarios = []
        nomes = set(dados["usuarios"]) | config.ADMIN_USUARIOS
        for u in nomes:
            r = dados["usuarios"].get(u) or {}
            admin = eh_admin(u)
            perfil_id = r.get("perfil") if r.get("perfil") in dados["perfis"] else dados.get("padrao")
            do_perfil = (dados["perfis"].get(perfil_id) or {"acoes": {}})["acoes"]
            usuarios.append({
                "usuario": u,
                "nome": r.get("nome"),
                "admin": admin,
                "nunca_entrou": not r.get("visto"),
                "perfil": None if admin else perfil_id,
                # Igual ao perfil não é exceção; fica gravada e volta a valer se o perfil mudar.
                "excecoes": {} if admin else {k: v for k, v in (r.get("excecoes") or {}).items() if v != do_perfil.get(k)},
                "acoes": _efetivas(dados, u),
            })
        usuarios.sort(key=lambda t: (not t["admin"], (t["nome"] or t["usuario"]).lower()))
        perfis = [{"id": pid, "nome": p["nome"], "acoes": dict(p["acoes"]), "padrao": pid == dados.get("padrao")}
                  for pid, p in dados["perfis"].items()]
        return {
            "acoes": [{"chave": k, "nome": n, "grupo": g} for k, n, g in ACOES],
            "perfis": perfis,
            "usuarios": usuarios,
            "historico": list(dados["historico"]),
        }


def _registrar(dados: dict[str, Any], por: str, texto: str) -> None:
    dados["historico"].insert(0, {"quando": time.strftime("%Y-%m-%d %H:%M:%S"), "por": por, "texto": texto})
    del dados["historico"][HISTORICO_MAX:]


def _nome_tecnico(dados: dict[str, Any], u: str) -> str:
    return (dados["usuarios"].get(u) or {}).get("nome") or u


def _registro_editavel(dados: dict[str, Any], usuario: str) -> tuple[str, dict[str, Any]]:
    u = _normalizar(usuario)
    if eh_admin(u):
        raise ErroPermissao("Admin tem todos os acessos.")
    return u, dados["usuarios"].setdefault(u, {"nome": None, "excecoes": {}})


def definir_perfil(por: str, usuario: str, perfil_id: str) -> str:
    """Troca o perfil do técnico (as exceções ficam). Devolve o texto do histórico."""
    with _trava:
        dados = _carregar()
        if perfil_id not in dados["perfis"]:
            raise ErroPermissao("Perfil não encontrado.")
        u, r = _registro_editavel(dados, usuario)
        r["perfil"] = perfil_id
        texto = f"{_nome_tecnico(dados, u)} passou para o perfil {dados['perfis'][perfil_id]['nome']}"
        _registrar(dados, por, texto)
        _gravar(dados)
        return texto


def definir_excecao(por: str, usuario: str, acao: str, ligado: bool | None) -> str:
    """Exceção de uma ação para um técnico; None (ou igual ao perfil) volta ao perfil."""
    if acao not in NOME:
        raise ErroPermissao("Ação desconhecida.")
    with _trava:
        dados = _carregar()
        u, r = _registro_editavel(dados, usuario)
        excecoes = r.setdefault("excecoes", {})
        perfil = _perfil_de(dados, r) or {"acoes": {}}
        if ligado is None or ligado == perfil["acoes"].get(acao):
            excecoes.pop(acao, None)
            efetivo = perfil["acoes"].get(acao, False)
            texto = f"{_nome_tecnico(dados, u)}: {NOME[acao]} igual ao perfil ({'liberado' if efetivo else 'bloqueado'})"
        else:
            excecoes[acao] = ligado
            texto = f"{_nome_tecnico(dados, u)}: {NOME[acao]} {'liberado' if ligado else 'bloqueado'} (exceção)"
        _registrar(dados, por, texto)
        _gravar(dados)
        return texto


def limpar_excecoes(por: str, usuario: str) -> str:
    with _trava:
        dados = _carregar()
        u, r = _registro_editavel(dados, usuario)
        r["excecoes"] = {}
        texto = f"{_nome_tecnico(dados, u)}: exceções removidas"
        _registrar(dados, por, texto)
        _gravar(dados)
        return texto


def incluir(por: str, usuario: str, perfil_id: str | None) -> str:
    """Técnico que ainda não entrou no app."""
    u = _normalizar(usuario)
    with _trava:
        dados = _carregar()
        if u in dados["usuarios"] or eh_admin(u):
            raise ErroPermissao("Esse usuário já está na lista.")
        pid = perfil_id or dados.get("padrao")
        if pid not in dados["perfis"]:
            raise ErroPermissao("Perfil não encontrado.")
        dados["usuarios"][u] = {"nome": None, "perfil": pid, "excecoes": {}}
        texto = f"{u} incluído no perfil {dados['perfis'][pid]['nome']}"
        _registrar(dados, por, texto)
        _gravar(dados)
        return texto


def _id_livre(dados: dict[str, Any], nome: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", nome.lower()).strip("-") or "perfil"
    pid, n = base, 2
    while pid in dados["perfis"]:
        pid, n = f"{base}-{n}", n + 1
    return pid


def criar_perfil(por: str, nome: str, acoes: dict[str, bool]) -> str:
    nome = nome.strip()
    with _trava:
        dados = _carregar()
        if not nome or any(p["nome"].lower() == nome.lower() for p in dados["perfis"].values()):
            raise ErroPermissao("Já existe um perfil com esse nome." if nome else "Dê um nome ao perfil.")
        pid = _id_livre(dados, nome)
        dados["perfis"][pid] = {"nome": nome, "acoes": {k: bool(acoes.get(k, k not in FECHADAS)) for k in CHAVES}}
        texto = f"Perfil {nome} criado"
        _registrar(dados, por, texto)
        _gravar(dados)
        return pid


def alterar_perfil(por: str, perfil_id: str, acao: str | None = None, ligado: bool | None = None,
                   padrao: bool = False) -> str:
    with _trava:
        dados = _carregar()
        perfil = dados["perfis"].get(perfil_id)
        if perfil is None:
            raise ErroPermissao("Perfil não encontrado.")
        if padrao:
            dados["padrao"] = perfil_id
            texto = f"Perfil {perfil['nome']} virou o padrão para novos técnicos"
        else:
            if acao not in NOME or ligado is None:
                raise ErroPermissao("Ação desconhecida.")
            perfil["acoes"][acao] = ligado
            texto = f"Perfil {perfil['nome']}: {NOME[acao]} {'liberado' if ligado else 'bloqueado'}"
        _registrar(dados, por, texto)
        _gravar(dados)
        return texto


def excluir_perfil(por: str, perfil_id: str) -> str:
    with _trava:
        dados = _carregar()
        perfil = dados["perfis"].get(perfil_id)
        if perfil is None:
            raise ErroPermissao("Perfil não encontrado.")
        if perfil_id == dados.get("padrao"):
            raise ErroPermissao("Escolha outro perfil padrão antes de excluir este.")
        if any(r.get("perfil") == perfil_id for r in dados["usuarios"].values()):
            raise ErroPermissao("Troque o perfil dos técnicos que usam este antes de excluir.")
        del dados["perfis"][perfil_id]
        texto = f"Perfil {perfil['nome']} excluído"
        _registrar(dados, por, texto)
        _gravar(dados)
        return texto
