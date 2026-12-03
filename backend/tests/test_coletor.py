"""Histórico do Coletor de OLTs (redução das séries, 204 sem coletor) e sinal gravado ao iniciar a OS."""

import json

import pytest

from app import config

from fastapi.testclient import TestClient

from app import audit, coletor
from app.sessions import TechnicianSession


def pontos(n, campo="rx", valor=-20.0, passo_min=12):
    return [
        {"coletado_em": f"2026-11-{1 + (i * passo_min) // 1440:02d}T{(i * passo_min) // 60 % 24:02d}:"
                        f"{(i * passo_min) % 60:02d}:00Z", campo: valor}
        for i in range(n)
    ]


def test_reduz_para_o_maximo_com_media():
    serie = pontos(840)
    reduzida = coletor.reduzir(serie, "rx", horas=168, maximo=240)
    assert 0 < len(reduzida) <= 241
    assert all(v == -20.0 for _, v in reduzida)


def test_poucos_pontos_passam_inteiros_e_nulos_saem():
    serie = pontos(3) + [{"coletado_em": "2026-11-02T00:00:00Z", "rx": None}]
    assert coletor.reduzir(serie, "rx", horas=24) == [[p["coletado_em"], -20.0] for p in serie[:3]]


def test_resumir_so_o_que_a_tela_usa():
    dados = {
        "olt": {"nome": "OLT-1"},
        "historico_desde": "2026-11-21T00:00:00Z",
        "sinais": {"onu": pontos(2), "olt": pontos(2, "rx_olt", -24.0)},
        "quedas": [{"caiu_em": "x", "motivo": "LOS", "voltou_em": None, "duracao_s": None, "codigos": [1]}],
        "pon": {"porta": 3, "total": 14, "online": 5, "caidas_15min": 9, "link": "up", "tx": 6.12},
        "onu": {"last_down_cause": "OMCC problem"},
    }
    r = coletor.resumir(dados, 168)
    assert r["olt"] == "OLT-1"
    assert r["ultima_queda_causa"] == "OMCC problem"
    assert r["ultima_queda"] == {"em": None, "causa": "OMCC problem"}
    assert coletor.resumir({}, 24)["ultima_queda"] is None
    assert r["identificacao"]["last_down_cause"] == "OMCC problem" and r["identificacao"]["online"] is False
    assert r["identificacao"]["historico_olt"] == []
    assert r["olt_rx"][0][1] == -24.0
    assert r["quedas"][0] == {"caiu_em": "x", "hora_estimada": False, "motivo": "LOS", "codigos": ["1"],
                              "voltou_em": None, "duracao_s": None}
    assert r["pon"] == {"porta": 3, "total": 14, "online": 5, "caidas_15min": 9, "tx": 6.12}


def test_ler_agora_sem_coletor_recusa(monkeypatch):
    import asyncio

    monkeypatch.setattr(coletor, "COLETOR_URL", "")
    with pytest.raises(coletor.ErroLeitura) as erro:
        asyncio.run(coletor.ler_agora("ABCD1234", 24))
    assert erro.value.status == 400


def _cliente(monkeypatch):
    from app.deps import get_current_session
    from app.main import app

    app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", "joao", "c", 1, 0)
    return app


def test_sem_coletor_responde_204(monkeypatch):
    monkeypatch.setattr(coletor, "COLETOR_URL", "")
    app = _cliente(monkeypatch)
    try:
        assert TestClient(app).get("/onu/historico", params={"sn": "ABCD1234"}).status_code == 204
    finally:
        app.dependency_overrides.clear()


def test_sinal_no_inicio_vem_do_ultimo_iniciar(tmp_path, monkeypatch):
    monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(tmp_path / "auditoria.jsonl"))
    eventos = [
        {"quando": "2026-11-28 09:00:00", "acao": "os.iniciar", "alvo": {"ticket_pk": 7, "op_os_pk": 1, "sinal_onu": -27.0}},
        {"quando": "2026-11-28 09:12:00", "acao": "os.iniciar",
         "alvo": {"ticket_pk": 7, "op_os_pk": 1, "sinal_onu": -26.8, "sinal_olt": -28.1}},
        {"quando": "2026-11-28 09:20:00", "acao": "os.iniciar", "alvo": {"ticket_pk": 8, "op_os_pk": 1, "sinal_onu": -19.0}},
    ]
    (tmp_path / "auditoria-2026-11.jsonl").write_text("\n".join(json.dumps(e) for e in eventos) + "\n", encoding="utf-8")
    app = _cliente(monkeypatch)
    try:
        cliente = TestClient(app)
        r = cliente.get("/os/7/sinal-inicio", params={"op_os_pk": 1}).json()
        assert r["sinal"] == {"quando": "2026-11-28 09:12:00", "sinal_onu": -26.8, "sinal_olt": -28.1}
        assert cliente.get("/os/9/sinal-inicio", params={"op_os_pk": 1}).json()["sinal"] is None
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("lista, usuario, esperado", [
    (set(), "chefe", False), ({"chefe"}, "Chefe", True), ({"chefe"}, "joao", False), ({"*"}, "joao", True),
])
def test_me_informa_acesso_ao_coletor(monkeypatch, lista, usuario, esperado):
    from types import SimpleNamespace

    from app.deps import get_auth_context
    from app.main import app
    from app.routers import auth

    async def sem_nome(_sessao):
        return None

    monkeypatch.setattr(config, "COLETOR_USUARIOS", lista)
    monkeypatch.setattr(auth, "resolver_nome", sem_nome)
    sessao = TechnicianSession(session_id="s", username=usuario, controllr_cookie="c", created_at=0)
    app.dependency_overrides[get_auth_context] = lambda: SimpleNamespace(session=sessao)
    try:
        assert TestClient(app).get("/auth/me").json()["coletor_olt"] is esperado
    finally:
        app.dependency_overrides.clear()


def test_mensagem_da_leitura_usa_o_texto_do_coletor_quando_explica():
    ausente = "a ONU 13/70 não existe mais na OLT (trocada ou removida); a lista da PON se atualiza na próxima coleta"
    assert coletor.mensagem_leitura(404, ausente).startswith("A ONU 13/70 não existe mais")
    assert coletor.mensagem_leitura(404, "nenhuma OLT coletada tem a ONU X") == "O Coletor de OLTs não conhece esta ONU."
    assert coletor.mensagem_leitura(502, "a OLT respondeu erro: x") == "A OLT respondeu erro: x."
    assert coletor.mensagem_leitura(502, "") == "Sem resposta da OLT. Tente novamente."


def test_portas_lan_sem_linhas_vazias_e_suporte_por_fabricante():
    dados = {"olt": {"nome": "OLT-1", "fabricante": "cdata"}, "onu": {"portas_eth_em": "2026-12-01T12:00:00Z", "portas_eth": [
        {"porta": 1, "tipo": "GE", "velocidade_mbps": 1000, "duplex": "full", "link": "up"},
        {"porta": 2, "tipo": None, "velocidade_mbps": None, "duplex": None, "link": None},
    ]}}
    r = coletor.resumir(dados, 24)
    assert r["portas_lan_suportadas"] is True
    assert r["portas_lan"] == [{"porta": 1, "tipo": "GE", "velocidade_mbps": 1000, "duplex": "full", "link": "up"}]
    assert r["portas_lan_em"] == "2026-12-01T12:00:00Z"
    vazio = coletor.resumir({"olt": {"fabricante": "intelbras"}}, 24)
    assert vazio["portas_lan_suportadas"] is False and vazio["portas_lan"] is None


def test_ler_agora_liberado_sem_permissao_do_coletor(monkeypatch):
    from app import permissoes

    monkeypatch.setattr(coletor, "COLETOR_URL", "")
    monkeypatch.setattr(permissoes, "pode", lambda usuario, acao: acao != "coletor")
    app = _cliente(monkeypatch)
    try:
        r = TestClient(app).post("/onu/historico/atualizar", params={"sn": "ABCD1234"})
        # Sem coletor configurado: 400 da leitura, nunca 403 de permissão.
        assert r.status_code == 400
    finally:
        app.dependency_overrides.clear()
