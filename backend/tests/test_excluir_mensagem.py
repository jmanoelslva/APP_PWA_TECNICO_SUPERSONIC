"""Exclusão de mensagem e anexo do chamado: quem pode, quando e em que ordem."""

from types import SimpleNamespace
from urllib.parse import parse_qs

import pytest
from fastapi.testclient import TestClient

from app.sessions import TechnicianSession

MENSAGENS = [
    {"op_pk": 1, "op_type": 0, "op_desc": "oi", "user_username": "Joao"},
    {"op_pk": 2, "op_type": 0, "op_file": "a.jpg", "user_username": "joao"},
    {"op_pk": 3, "op_type": 0, "op_desc": "de outro", "user_username": "maria"},
    {"op_pk": 4, "op_type": 2, "op_desc": "etapa", "user_username": "joao"},
    {"op_pk": 5, "op_type": 0, "op_desc": "do cliente", "op_client": True, "user_username": "joao"},
]


@pytest.fixture
def ambiente(monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app
    from app.routers import suporte

    e = SimpleNamespace(fechado=None, mensagens=list(MENSAGENS), arquivos=["a.jpg"], falha=None, chamadas=[],
                        auditoria=[], pode=True, admin=False)

    async def ticket(self, body, **k):
        return SimpleNamespace(success=True, results=[{"ticket_pk": 9, "ticket_date_close": e.fechado}], errors=[])

    async def post(self, caminho, body, **k):
        acao = caminho.removeprefix("/support_ctl/")
        if acao.endswith("delete"):
            e.chamadas.append((acao, {c: v[0] for c, v in parse_qs(body).items()}))
        dados = {"op/list": e.mensagens, "annex/list": [{"file_name": a} for a in e.arquivos]}.get(acao, [])
        return SimpleNamespace(success=acao != e.falha, results=dados, errors=[], status=200, total=len(dados))

    monkeypatch.setattr(AsyncControllr, "ticket_list", ticket)
    monkeypatch.setattr(AsyncControllr, "call_api_post", post)
    monkeypatch.setattr(suporte.permissoes, "pode", lambda u, a: e.pode)
    monkeypatch.setattr(suporte.permissoes, "eh_admin", lambda u: e.admin)
    monkeypatch.setattr(suporte, "registrar_auditoria", lambda r, s, acao, alvo: e.auditoria.append((acao, alvo)))
    app.dependency_overrides[get_current_session] = lambda: TechnicianSession(
        session_id="s", username="joao", controllr_cookie="c", created_at=0)
    e.excluir = lambda op: TestClient(app).delete(f"/suporte/tickets/9/mensagens/{op}")
    yield e
    app.dependency_overrides.clear()


def test_texto_proprio(ambiente):
    assert ambiente.excluir(1).status_code == 200
    assert ambiente.chamadas == [("op/delete", {"op_pk": "1", "op_deleted": "1"})]
    assert ambiente.auditoria[0][0] == "chamado.excluir_mensagem"


def test_anexo_apaga_arquivo_e_depois_a_mensagem(ambiente):
    assert ambiente.excluir(2).status_code == 200
    assert [c[0] for c in ambiente.chamadas] == ["annex/delete", "op/delete"]
    assert ambiente.chamadas[0][1]["file_name"] == "a.jpg"
    assert ambiente.auditoria[0][0] == "chamado.excluir_anexo"


def test_arquivo_ja_apagado_ou_em_uso_so_tira_a_mensagem(ambiente):
    ambiente.arquivos = []
    assert ambiente.excluir(2).status_code == 200
    ambiente.arquivos = ["a.jpg"]
    ambiente.mensagens.append({"op_pk": 6, "op_type": 0, "op_file": "a.jpg", "user_username": "maria"})
    assert ambiente.excluir(2).status_code == 200
    assert [c[0] for c in ambiente.chamadas] == ["op/delete", "op/delete"]


def test_falha_no_arquivo_mantem_a_mensagem(ambiente):
    ambiente.falha = "annex/delete"
    assert ambiente.excluir(2).status_code == 400
    assert [c[0] for c in ambiente.chamadas] == ["annex/delete"]
    assert ambiente.auditoria == []


@pytest.mark.parametrize(("op", "status"), [(3, 403), (4, 409), (5, 403), (99, 404)])
def test_recusas(ambiente, op, status):
    assert ambiente.excluir(op).status_code == status
    assert ambiente.chamadas == []


def test_chamado_fechado_e_permissao_bloqueada(ambiente):
    ambiente.fechado = "2026-12-24 10:00:00"
    assert ambiente.excluir(1).status_code == 409
    ambiente.fechado, ambiente.pode = None, False
    assert ambiente.excluir(1).status_code == 403
    assert ambiente.chamadas == []


def test_admin_exclui_de_outro_e_a_auditoria_diz_quem_enviou(ambiente):
    ambiente.admin = True
    assert ambiente.excluir(3).status_code == 200
    assert {"rotulo": "Enviado por", "antes": "maria"} in ambiente.auditoria[0][1]["alteracoes"]
    assert ambiente.excluir(4).status_code == 409
