"""Registros de campo do app (SQLite em dados/campo.db) e as fotos deles (dados/fotos)."""

import json
import logging
import secrets
import sqlite3
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from . import config

logger = logging.getLogger(__name__)

_ESQUEMA = """
CREATE TABLE IF NOT EXISTS rompimentos (
  id INTEGER PRIMARY KEY, criado_em TEXT NOT NULL, tecnico TEXT NOT NULL, cabo TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL, texto TEXT NOT NULL, texto_faixa TEXT NOT NULL,
  perto TEXT, perto_m INTEGER, faixa TEXT NOT NULL, causa TEXT, equipe_em TEXT,
  concluido_em TEXT, concluido_por TEXT);
CREATE TABLE IF NOT EXISTS fotos (
  id INTEGER PRIMARY KEY, alvo TEXT NOT NULL, tipo TEXT NOT NULL, arquivo TEXT NOT NULL,
  mime TEXT NOT NULL, tecnico TEXT NOT NULL, criado_em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS fotos_alvo ON fotos(alvo);
CREATE TABLE IF NOT EXISTS notas (alvo TEXT PRIMARY KEY, texto TEXT NOT NULL, tecnico TEXT NOT NULL, em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY, alvo TEXT NOT NULL, tipo TEXT NOT NULL, texto TEXT NOT NULL,
  tecnico TEXT NOT NULL, em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS eventos_alvo ON eventos(alvo);
CREATE TABLE IF NOT EXISTS portas (
  id INTEGER PRIMARY KEY, dp_pk INTEGER NOT NULL, porta INTEGER NOT NULL, dbm REAL NOT NULL,
  tecnico TEXT NOT NULL, em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS portas_dp ON portas(dp_pk, porta);
CREATE TABLE IF NOT EXISTS registros_os (
  op_pk INTEGER PRIMARY KEY, ticket_pk INTEGER NOT NULL, client_pk INTEGER, cliente TEXT, servico TEXT,
  dp_pk INTEGER, dp_nome TEXT, tecnico TEXT NOT NULL, causa TEXT, solucao TEXT,
  material TEXT, roteiro TEXT, conferencia TEXT, atualizado_em TEXT NOT NULL, finalizado_em TEXT);
CREATE INDEX IF NOT EXISTS registros_cliente ON registros_os(client_pk);
CREATE TABLE IF NOT EXISTS apoios (
  id INTEGER PRIMARY KEY, criado_em TEXT NOT NULL, de TEXT NOT NULL, para TEXT NOT NULL, motivo TEXT NOT NULL,
  mensagem TEXT NOT NULL, ticket_pk INTEGER, op_pk INTEGER, cliente TEXT, cto TEXT, lat REAL, lng REAL);
CREATE TABLE IF NOT EXISTS preventivas (
  id INTEGER PRIMARY KEY, alvo TEXT NOT NULL, nome TEXT NOT NULL, motivo TEXT NOT NULL, detalhe TEXT NOT NULL,
  tecnico TEXT NOT NULL, data TEXT NOT NULL, criado_por TEXT NOT NULL, criado_em TEXT NOT NULL,
  feita_em TEXT, feita_por TEXT, resultado TEXT);
CREATE TABLE IF NOT EXISTS conexoes (
  cpe_pk INTEGER PRIMARY KEY, client_pk INTEGER, cliente TEXT, pppoe TEXT, sn TEXT,
  dp_pk INTEGER, dp_nome TEXT, porta INTEGER, visto_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sinais (
  dia TEXT NOT NULL, cpe_pk INTEGER NOT NULL, rx REAL, quedas INTEGER,
  PRIMARY KEY (dia, cpe_pk)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estoque_depositos (tecnico TEXT PRIMARY KEY, storage_pk INTEGER NOT NULL UNIQUE, nome TEXT,
  automatico INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS estoque_pedidos (
  id INTEGER PRIMARY KEY, tecnico TEXT NOT NULL, itens TEXT NOT NULL, observacao TEXT NOT NULL, criado_em TEXT NOT NULL,
  situacao TEXT NOT NULL DEFAULT 'aberto', resposta TEXT, por TEXT, em TEXT);
CREATE TABLE IF NOT EXISTS estoque_baixas (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tecnico TEXT NOT NULL, ticket_pk INTEGER NOT NULL, op_pk INTEGER NOT NULL,
  product_pk INTEGER NOT NULL, nome TEXT NOT NULL, quantidade REAL NOT NULL, storage_pk INTEGER NOT NULL, em TEXT NOT NULL,
  control_pk INTEGER, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0, estornar INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS estoque_baixas_op ON estoque_baixas(op_pk);
"""

_trava = threading.Lock()
_prontos: set[str] = set()


def agora() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _pasta() -> Path:
    return Path(config.AVISOS_DADOS_DIR)


def caminho() -> Path:
    return _pasta() / "campo.db"


@contextmanager
def conexao() -> Iterator[sqlite3.Connection]:
    """Uma transação por uso: grava ao sair, desfaz no erro."""
    arquivo = caminho()
    with _trava:
        arquivo.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(arquivo, timeout=10)
        try:
            db.row_factory = sqlite3.Row
            if str(arquivo) not in _prontos or not arquivo.stat().st_size:
                db.executescript(_ESQUEMA)
                # Banco criado antes da coluna (também o que volta de um backup).
                if "automatico" not in {c["name"] for c in db.execute("PRAGMA table_info(estoque_depositos)")}:
                    db.execute("ALTER TABLE estoque_depositos ADD COLUMN automatico INTEGER NOT NULL DEFAULT 0")
                _prontos.add(str(arquivo))
            with db:
                yield db
        finally:
            db.close()


def linhas(sql: str, *valores: Any) -> list[dict[str, Any]]:
    with conexao() as db:
        return [dict(r) for r in db.execute(sql, valores)]


def linha(sql: str, *valores: Any) -> dict[str, Any] | None:
    return next(iter(linhas(sql, *valores)), None)


def executar(sql: str, *valores: Any) -> int:
    """Id incluído, ou quantas linhas mudaram."""
    with conexao() as db:
        cursor = db.execute(sql, valores)
        return cursor.lastrowid or 0 if sql.lstrip().upper().startswith("INSERT") else cursor.rowcount


def de_json(texto: str | None, padrao: Any) -> Any:
    try:
        return json.loads(texto) if texto else padrao
    except ValueError:
        return padrao


def evento(alvo: str, tipo: str, texto: str, tecnico: str) -> None:
    executar("INSERT INTO eventos (alvo, tipo, texto, tecnico, em) VALUES (?, ?, ?, ?, ?)", alvo, tipo, texto, tecnico, agora())


# ------------------------------------------------------------------ fotos

_EXTENSAO = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
TIPOS_FOTO = frozenset(_EXTENSAO)


def guardar_foto(alvo: str, tipo: str, mime: str, conteudo: bytes, tecnico: str) -> int:
    # Nome gerado aqui: nada do que o app envia vira caminho.
    arquivo = f"{time.strftime('%Y%m')}-{secrets.token_hex(12)}.{_EXTENSAO[mime]}"
    pasta = _pasta() / "fotos"
    pasta.mkdir(parents=True, exist_ok=True)
    (pasta / arquivo).write_bytes(conteudo)
    try:
        return executar("INSERT INTO fotos (alvo, tipo, arquivo, mime, tecnico, criado_em) VALUES (?, ?, ?, ?, ?, ?)",
                        alvo, tipo, arquivo, mime, tecnico, agora())
    except sqlite3.Error:
        (pasta / arquivo).unlink(missing_ok=True)
        raise


def fotos_de(alvo: str) -> list[dict[str, Any]]:
    return linhas("SELECT id, tipo, tecnico, criado_em FROM fotos WHERE alvo = ? ORDER BY id DESC", alvo)


def ler_foto(registro: dict[str, Any]) -> bytes | None:
    try:
        return (_pasta() / "fotos" / registro["arquivo"]).read_bytes()
    except OSError:
        return None


def apagar_foto(registro: dict[str, Any]) -> None:
    executar("DELETE FROM fotos WHERE id = ?", registro["id"])
    (_pasta() / "fotos" / registro["arquivo"]).unlink(missing_ok=True)


def cabo_renomeado(de: str, para: str) -> None:
    """Rompimentos e preventivas são ligados ao cabo pelo nome. O projeto já foi gravado: falha aqui não vira erro."""
    try:
        with conexao() as db:
            db.execute("UPDATE rompimentos SET cabo = ? WHERE cabo = ?", (para, de))
            db.execute("UPDATE preventivas SET alvo = ?, nome = ? WHERE alvo = ?", (f"cabo:{para}", para, f"cabo:{de}"))
    except sqlite3.Error:
        logger.exception("Registros de %s não passaram para %s", de, para)
