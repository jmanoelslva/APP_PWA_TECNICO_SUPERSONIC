"""Registros de campo: rompimentos, ficha, potência por porta, preventivas, OS e indicadores."""

import json
from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import audit, avisos, campo_db, config, leituras, permissoes
from app.brbyteapi.controllr import AsyncControllr
from app.deps import get_current_session
from app.main import app
from app.routers import campo_os
from app.sessions import TechnicianSession

JPG = b"\xff\xd8\xff\xe0" + b"0" * 64
PONTO = {"cabo": "VSJ-H05-06FO-790M", "lat": -9.7, "lng": -36.1, "texto": "430 m de VSJ-SPL-H05", "texto_faixa": "Faixa provável: 80 m",
         "perto": "VSJ-CTO-5.3", "perto_m": 40, "faixa": [[[-9.7, -36.1], [-9.71, -36.11]]]}


@pytest.fixture
def entrar(tmp_path, monkeypatch):
    monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(tmp_path / "logs" / "auditoria.jsonl"))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})

    def como(usuario, *liberar):
        permissoes.visto(usuario, usuario.capitalize())
        for acao in liberar:
            permissoes.definir_excecao("chefe", usuario, acao, True)
        app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", usuario, "c", 1, 0)
        return TestClient(app)

    yield como
    app.dependency_overrides.clear()


def auditados():
    return [e["acao"] for e in audit.consultar(limite=100)[0]]


def foto(cliente, alvo, tipo="Rompimento", conteudo=JPG):
    return cliente.post("/campo/fotos", data={"alvo": alvo, "tipo": tipo}, files={"file": ("x.jpg", conteudo, "image/jpeg")})


# ------------------------------------------------------------------ rompimentos


def test_rompimento_so_conclui_com_causa_e_fotos(entrar):
    c = entrar("rafael", "tela_rede")
    pk = c.post("/campo/rompimentos", json=PONTO).json()["id"]
    assert c.post(f"/campo/rompimentos/{pk}/concluir").json()["detail"].startswith("Escolha a causa")
    assert c.put(f"/campo/rompimentos/{pk}", json={"causa": "Caminhão", "equipe_no_local": True}).status_code == 200
    for tipo in ("Rompimento", "Emenda"):
        assert foto(c, f"rompimento:{pk}", tipo).status_code == 200
    assert "Cabo no poste" in c.post(f"/campo/rompimentos/{pk}/concluir").json()["detail"]
    foto(c, f"rompimento:{pk}", "Cabo no poste")
    assert c.post(f"/campo/rompimentos/{pk}/concluir").status_code == 200
    assert c.put(f"/campo/rompimentos/{pk}", json={"causa": "Poda"}).status_code == 409
    visto = c.get(f"/campo/rompimentos/{pk}").json()
    assert visto["rompimento"]["tecnico"] == "Rafael" and visto["rompimento"]["faixa"] == PONTO["faixa"] and len(visto["fotos"]) == 3
    assert {"campo.rompimento_registrar", "campo.rompimento_concluir"} <= set(auditados())


def test_rompimento_exige_rede_optica_e_dono_para_excluir(entrar):
    assert entrar("diego").post("/campo/rompimentos", json=PONTO).status_code == 403
    pk = entrar("rafael", "tela_rede").post("/campo/rompimentos", json=PONTO).json()["id"]
    assert entrar("carlos", "tela_rede").delete(f"/campo/rompimentos/{pk}").status_code == 403
    assert entrar("rafael").delete(f"/campo/rompimentos/{pk}").status_code == 200


def test_cabo_repetido(entrar):
    c = entrar("rafael", "tela_rede")
    for causa in ("Caminhão", "Caminhão", "Poda"):
        pk = c.post("/campo/rompimentos", json=PONTO).json()["id"]
        c.put(f"/campo/rompimentos/{pk}", json={"causa": causa})
    assert c.get("/campo/rompimentos").json()["repetidos"] == [{"cabo": PONTO["cabo"], "vezes": 3, "causa": "Caminhão", "vezes_causa": 2}]


# ------------------------------------------------------------------ fotos e ficha


def test_foto_confere_conteudo_alvo_e_dono(entrar, tmp_path):
    c = entrar("rafael")
    assert foto(c, "cto:5", conteudo=b"<html><script>").status_code == 422
    assert foto(c, "cto:../../etc").status_code == 422
    assert foto(c, "ceo:VSJ-CEO-08").status_code == 403  # sem a Rede óptica
    pk = foto(c, "cto:5", "Aberta").json()["id"]
    vista = c.get(f"/campo/fotos/{pk}")
    assert vista.content == JPG and vista.headers["content-type"] == "image/jpeg" and vista.headers["x-content-type-options"] == "nosniff"
    assert entrar("carlos").delete(f"/campo/fotos/{pk}").status_code == 403
    assert entrar("rafael").delete(f"/campo/fotos/{pk}").status_code == 200
    assert not list((tmp_path / "dados" / "fotos").iterdir())


def test_ficha_junta_historico(entrar):
    c = entrar("rafael", "tela_rede")
    c.post("/campo/rompimentos", json=PONTO)
    c.put("/campo/ficha", json={"alvo": "cto:5", "nome": "VSJ-CTO-5.3", "texto": "Escada pelo lado da casa"})
    c.post("/campo/ficha/servico", json={"alvo": "cto:5", "nome": "VSJ-CTO-5.3", "texto": "Adaptador da porta 3 trocado"})
    c.post("/campo/cto/5/portas", json={"porta": 7, "dbm": -24.3})
    c.post("/campo/cto/5/portas", json={"porta": 7, "dbm": -18.6})
    foto(c, "cto:5", "Aberta")
    ficha = c.get("/campo/ficha", params={"alvo": "cto:5", "nome": "VSJ-CTO-5.3"}).json()
    assert ficha["nota"]["texto"] == "Escada pelo lado da casa" and len(ficha["fotos"]) == 1
    assert {h["tipo"] for h in ficha["historico"]} == {"servico", "potencia", "foto", "rompimento"}
    assert [(p["porta"], p["dbm"]) for p in c.get("/campo/cto/5/portas").json()["results"]] == [(7, -18.6)]
    # Sem a Rede óptica, o rompimento não aparece.
    ficha = entrar("diego").get("/campo/ficha", params={"alvo": "cto:5", "nome": "VSJ-CTO-5.3"}).json()
    assert "rompimento" not in {h["tipo"] for h in ficha["historico"]}


def test_ficha_bloqueada_no_perfil(entrar):
    c = entrar("rafael")
    permissoes.definir_excecao("chefe", "rafael", "ficha_editar", False)
    assert c.put("/campo/ficha", json={"alvo": "cto:5", "texto": "x"}).status_code == 403
    assert c.post("/campo/cto/5/portas", json={"porta": 1, "dbm": -18}).status_code == 403


# ------------------------------------------------------------------ sinal e preventivas


def semear(dias=20):
    """CTO 1: três clientes piorando; CTO 2: um cliente de três; CTO 3: estável."""
    conexoes = [{"cpe_pk": dp * 10 + i, "client_pk": dp * 100 + i, "cliente": f"Cliente {dp}{i}", "pppoe": f"u{dp}{i}", "sn": None,
                 "dp_pk": dp, "dp_nome": f"VSJ-CTO-1.{dp}", "porta": i, "rx": None} for dp in (1, 2, 3) for i in (1, 2, 3)]
    for d in range(dias, -1, -1):
        dia = (date.today() - timedelta(days=d)).isoformat()
        piora = -4 * (dias - d) / dias
        for c in conexoes:
            c["rx"] = round(-20 + (piora if c["dp_pk"] == 1 or c["cpe_pk"] == 21 else 0), 2)
        leituras.gravar(dia, conexoes, {11: {"dias": {}, "quedas": 6}, 12: {"dias": {}, "quedas": 7}, 13: {"dias": {}, "quedas": 5}})


def test_tendencia_separa_cto_de_cliente():
    semear()
    t = leituras.tendencia(30)
    assert [(c["nome"], c["piores"], c["total"]) for c in t["ctos"]] == [("VSJ-CTO-1.1", 3, 3)]
    assert t["ctos"][0]["db"] <= -3 and t["ctos"][0]["pontos"][0] > t["ctos"][0]["pontos"][-1]
    assert [c["cpe_pk"] for c in t["clientes"]] == [21]


def test_poucos_dias_nao_viram_tendencia():
    semear(dias=2)
    assert leituras.tendencia(30)["ctos"] == [] and leituras.tendencia(30)["clientes"] == []


def test_leitura_junta_pela_pppoe_e_ignora_onu_fora_do_ar():
    cpes = [{"cpe_pk": 1, "cpe_username": "ana", "dp_pk": 5}, {"cpe_pk": 2, "cpe_username": "bia"}, {"cpe_pk": 3, "cpe_username": "caio"}]
    onus = [{"onu_wancfg_pppoe_username": "ANA ", "onu_omddm_rx_power": -20.456, "onu_state": "Online", "onu_serial": "abcd1"},
            {"cpe_username": "bia", "onu_omddm_rx_power": -21.0, "onu_state": "Offline", "onu_serial": "abcd2"}]
    assert [(c["cpe_pk"], c["rx"], c["sn"]) for c in leituras.juntar(cpes, onus)] == [(1, -20.46, "ABCD1"), (2, None, "ABCD2"), (3, None, None)]


def test_coletor_completa_dias_anteriores_sem_trocar_leitura():
    semear(dias=1)
    hoje, antigo = date.today().isoformat(), (date.today() - timedelta(days=10)).isoformat()
    conexoes = [{"cpe_pk": 11, "client_pk": 1, "cliente": "A", "pppoe": "a", "sn": "S", "dp_pk": 1, "dp_nome": "X", "porta": 1, "rx": -22.0}]
    ontem = (date.today() - timedelta(days=1)).isoformat()
    leituras.gravar(hoje, conexoes, {11: {"dias": {antigo: -19.0, ontem: -50.0}, "quedas": 0}})
    lidas = {s["dia"]: s["rx"] for s in campo_db.linhas("SELECT dia, rx FROM sinais WHERE cpe_pk = 11")}
    assert lidas == {antigo: -19.0, ontem: -20.0, hoje: -22.0}


def test_horario_da_proxima_leitura():
    assert leituras._ate_a_proxima(datetime(2026, 12, 24, 4, 0), False) == 3600
    assert leituras._ate_a_proxima(datetime(2026, 12, 24, 9, 0), False) == 60
    assert leituras._ate_a_proxima(datetime(2026, 12, 24, 5, 0), True) == 86_400


def test_preventiva_do_agendamento_ao_resultado(entrar):
    semear()
    c = entrar("rafael", "preventiva_agendar")
    grupos = {s["grupo"]: s for s in c.get("/campo/preventivas").json()["sugeridas"]}
    assert grupos["Sinal piorando"]["alvo"] == "cto:1" and grupos["Muitas quedas"]["alvo"] == "cto:1"
    d = c.get("/campo/preventivas/detalhe", params={"alvo": "cto:1", "motivo": "Sinal piorando"}).json()
    assert d["nome"] == "VSJ-CTO-1.1" and d["agendada"] is None and d["visita"] is None and "clientes" in d["detalhe"]
    assert len(d["falta"]) == 3 and [x["afetado"] for x in d["clientes"]] == [True] * 3 and d["clientes"][0]["db"] <= -3
    d = c.get("/campo/preventivas/detalhe", params={"alvo": "cto:3", "motivo": "Sem visita"}).json()
    assert not any(x["afetado"] for x in d["clientes"]) and d["clientes"][0]["para"] == -20
    assert c.get("/campo/preventivas/detalhe", params={"alvo": "x", "motivo": "Sem visita"}).status_code == 422
    permissoes.visto("carlos", "Carlos")
    pedido = {"alvo": "cto:1", "nome": "VSJ-CTO-1.1", "motivo": "Sinal piorando", "tecnico": "carlos", "data": date.today().isoformat()}
    pk = c.post("/campo/preventivas", json=pedido).json()["id"]
    assert c.post("/campo/preventivas", json=pedido).status_code == 409
    assert c.post("/campo/preventivas", json={**pedido, "data": "2020-01-01"}).status_code == 422
    assert "Sinal piorando" not in {s["grupo"] for s in c.get("/campo/preventivas").json()["sugeridas"] if s["alvo"] == "cto:1"}
    assert entrar("diego").post(f"/campo/preventivas/{pk}/feita", json={"resultado": "Conector limpo"}).status_code == 403
    c = entrar("carlos")
    assert c.get("/campo/preventivas").json()["agendadas"][0]["minha"] is True
    assert c.get("/campo/preventivas/detalhe", params={"alvo": "cto:1", "motivo": "Sinal piorando"}).json()["agendada"]["minha"] is True
    assert c.post(f"/campo/preventivas/{pk}/feita", json={"resultado": "Conector limpo"}).status_code == 200
    assert c.get("/campo/preventivas").json()["feitas"][0]["resultado"] == "Conector limpo"
    assert c.get("/campo/ficha", params={"alvo": "cto:1"}).json()["historico"][0]["texto"] == "Preventiva: Conector limpo"
    assert c.post("/campo/preventivas", json=pedido).status_code == 403


# ------------------------------------------------------------------ OS

HOJE = datetime.now()


def dia(n):
    return (HOJE - timedelta(days=n)).strftime("%Y-%m-%d %H:%M:%S")


ATUAL = {"op_pk": 1, "ticket_pk": 10, "client_pk": 7, "client_complete_name": "Isabel", "task_name": "Suporte Técnico", "dp_pk": 5,
         "dp_name": "VSJ-CTO-5.3", "op_date_create": dia(0), "op_date_sched": dia(0), "staff_username": "rafael",
         "address_latitude": "-9.7", "address_longitude": "-36.1"}
ANTIGAS = [
    {**ATUAL, "op_pk": 2, "ticket_pk": 20, "op_date_create": dia(20), "op_date_sched": dia(20), "op_date_close": dia(20)},
    {**ATUAL, "op_pk": 3, "ticket_pk": 30, "op_date_create": dia(75), "op_date_sched": dia(75), "op_date_close": dia(75)},
    {**ATUAL, "op_pk": 4, "ticket_pk": 40, "op_date_create": dia(10), "op_date_sched": dia(10), "op_date_cancel": dia(9)},
    {**ATUAL, "op_pk": 5, "ticket_pk": 50, "op_date_create": dia(5), "op_date_sched": dia(5), "op_date_close": dia(5), "task_name": "Viabilidade"},
    # Ainda aberta: não é atendimento anterior.
    {**ATUAL, "op_pk": 6, "ticket_pk": 60, "op_date_create": dia(3), "op_date_sched": dia(3)},
]


@pytest.fixture
def controllr(monkeypatch):
    pedidos = []

    async def post(self, caminho, body=None):
        pedidos.append((caminho, body))
        if caminho == "/support_ctl/os/list":
            do_cliente = "client_pk" in (body or "")
            return SimpleNamespace(success=True, results=[dict(o) for o in ([ATUAL, *ANTIGAS] if do_cliente else [ATUAL])], total=1, errors=None)
        return SimpleNamespace(success=True, results=[], total=0, errors=None)

    monkeypatch.setattr(AsyncControllr, "call_api_post", post)
    return pedidos


def test_os_anteriores_contam_so_defeito_recente(entrar, controllr):
    r = entrar("rafael").get("/campo/os/10/anteriores", params={"op_os_pk": 1}).json()
    assert [o["op_pk"] for o in r["results"]] == [2, 3] and r["em_60_dias"] == 1


def test_registro_recusa_os_de_outro_chamado(entrar, controllr):
    assert entrar("rafael").put("/campo/os/10/registro", json={"op_os_pk": 99, "causa": "ONU"}).status_code == 400


def test_registro_completa_sem_apagar(entrar, controllr):
    c = entrar("rafael")
    c.put("/campo/os/10/registro", json={"op_os_pk": 1, "material": [{"nome": "Cabo drop", "quantidade": 80, "unidade": "m"}]})
    c.put("/campo/os/10/registro", json={"op_os_pk": 1, "causa": "Conector"})
    r = c.get("/campo/os/10/registro", params={"op_os_pk": 1}).json()["registro"]
    assert r["causa"] == "Conector" and r["material"][0]["quantidade"] == 80 and r["roteiro"] == {}


def test_finalizar_guarda_registro_e_hora_real(entrar, controllr):
    c = entrar("rafael")
    feito = (HOJE - timedelta(hours=2)).strftime("%Y-%m-%d %H:%M:%S")
    r = c.post("/os/10/finalizar", json={"op_os_pk": 1, "op_desc": "Drop trocado", "feito_em": feito, "registro": {
        "causa": "Drop rompido", "solucao": "Drop trocado", "material": [{"nome": "Cabo drop", "quantidade": 80, "unidade": "m"}]}})
    assert r.status_code == 200
    enviado = next(b for p, b in controllr if p.endswith("set_finish"))
    assert "enviado+depois" in enviado
    alvo = audit.consultar(acao="os.finalizar")[0][0]["alvo"]
    assert (alvo["causa"], alvo["material"], alvo["feito_em"]) == ("Drop rompido", "80 m Cabo drop", feito)
    guardado = campo_db.linha("SELECT * FROM registros_os WHERE op_pk = 1")
    assert (guardado["finalizado_em"], guardado["dp_nome"]) == (feito, "VSJ-CTO-5.3")


@pytest.mark.parametrize("feito", ["2020-01-01 08:00:00", "2099-01-01 08:00:00", "ontem"])
def test_hora_fora_do_prazo_nao_vale(entrar, controllr, feito):
    entrar("rafael").post("/os/10/finalizar", json={"op_os_pk": 1, "op_desc": "ok", "feito_em": feito})
    assert "feito_em" not in audit.consultar(acao="os.finalizar")[0][0]["alvo"]


def test_registro_invalido_nao_impede_finalizar(entrar, controllr):
    r = entrar("rafael").post("/os/10/finalizar", json={"op_os_pk": 1, "op_desc": "ok", "registro": {"material": "errado"}})
    assert r.status_code == 200 and "os.finalizar" in auditados()


def test_apoio_avisa_e_so_os_envolvidos_leem(entrar, controllr, monkeypatch):
    enviados = []

    async def enviar(usuario, aviso):
        enviados.append((usuario, aviso))
        return 1

    monkeypatch.setattr(avisos, "configurado", lambda: True)
    monkeypatch.setattr(campo_os.avisos, "enviar_para", enviar)
    permissoes.visto("carlos", "Carlos")
    pedido = {"para": ["carlos"], "motivo": "Fusão", "mensagem": "Drop rompido", "ticket_pk": 10, "op_os_pk": 1}
    c = entrar("rafael")
    assert c.post("/campo/apoio", json={**pedido, "para": []}).status_code == 422
    assert c.post("/campo/apoio", json={**pedido, "para": ["ninguem"]}).status_code == 422
    assert c.post("/campo/apoio", json=pedido).json()["enviados"] == 1
    # Nome do cliente não vai na tela bloqueada.
    assert "Isabel" not in json.dumps(enviados[0][1]) and enviados[0][1]["url"] == "/apoio/1"
    assert entrar("carlos").get("/campo/apoio/1").json()["apoio"]["cto"] == "VSJ-CTO-5.3"
    assert entrar("diego").get("/campo/apoio/1").status_code == 404


def test_apoio_sem_celular_avisado_nao_finge_envio(entrar, controllr, monkeypatch):
    monkeypatch.setattr(avisos, "configurado", lambda: False)
    permissoes.visto("carlos", "Carlos")
    r = entrar("rafael").post("/campo/apoio", json={"para": ["carlos"], "motivo": "Fusão", "mensagem": "x", "ticket_pk": 10, "op_os_pk": 1})
    assert r.status_code == 409 and campo_db.linhas("SELECT * FROM apoios") == []


# ------------------------------------------------------------------ indicadores


def test_indicadores_so_admin_e_contas(entrar, tmp_path):
    assert entrar("rafael").get("/campo/indicadores").status_code == 403
    (tmp_path / "logs").mkdir(exist_ok=True)
    eventos = [(2, "os.finalizar", 1, 7, 3600), (10, "os.finalizar", 2, 7, 1800), (3, "os.finalizar", 3, 8, 90_000),
               (4, "os.finalizar", 4, 9, 600), (4, "os.desfazer_finalizacao", 4, 9, None), (40, "os.finalizar", 5, 6, 600)]
    for n, acao, op, cliente, duracao in sorted(eventos, key=lambda e: -e[0]):
        quando = dia(n)
        alvo = {"op_os_pk": op, "client_pk": cliente, **({"duracao_s": duracao} if duracao else {})}
        with open(tmp_path / "logs" / f"auditoria-{quando[:7]}.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps({"quando": quando, "tecnico": "x", "acao": acao, "alvo": alvo}) + "\n")
    campo_db.executar("INSERT INTO registros_os (op_pk, ticket_pk, client_pk, dp_nome, tecnico, causa, atualizado_em) "
                      "VALUES (1, 1, 7, 'VSJ-CTO-5.3', 'x', 'Conector', '')")
    r = entrar("chefe").get("/campo/indicadores", params={"dias": "30"}).json()
    # Desfeita não conta; duração de mais de 12 h fica fora da média; cliente 7 voltou.
    assert (r["atual"]["finalizadas"], r["atual"]["tempo_medio_s"], r["atual"]["voltaram"]) == (3, 2700, 1)
    assert r["anterior"]["finalizadas"] == 1 and r["causas"] == [{"nome": "Conector", "total": 1}] and r["sem_causa"] == 2


def test_retirada_registra_o_recolhido(entrar, controllr, monkeypatch):
    from app import contexto_auditoria as contexto

    async def os_do_chamado(ctx, ticket_pk, op_os_pk):
        return {}, {"op_pk": 1, "ticket_pk": 10, "task_name": "Desinstalação Equipamento"}

    monkeypatch.setattr(contexto, "os_do_chamado", os_do_chamado)
    r = entrar("rafael").post("/os/10/finalizar", json={"op_os_pk": 1, "op_desc": "ok", "registro": {
        "material": [{"nome": "Huawei AX3000", "quantidade": 1, "codigo": "C4:D7"}]}})
    alvo = audit.consultar(acao="os.finalizar")[0][0]["alvo"]
    assert r.status_code == 200 and alvo["recolhido"] == "1 Huawei AX3000 (C4:D7)" and "material" not in alvo


def test_equipamentos_pelo_contrato_da_os(entrar, controllr, monkeypatch):
    async def os_do_tecnico(ctx, ticket_pk, op_os_pk):
        return {}, {"op_pk": op_os_pk, "contract_pk": 9}

    async def por_contrato(ctx, pks):
        return {9: [{"equipment_name": "AX1500"}]} if pks == [9] else {}

    monkeypatch.setattr(campo_os, "_os_do_tecnico", os_do_tecnico)
    monkeypatch.setattr(campo_os, "_equipamentos_por_contrato", por_contrato)
    r = entrar("rafael").get("/campo/os/10/equipamentos", params={"op_os_pk": 1}).json()
    assert r["results"][0]["equipment_name"] == "AX1500"
