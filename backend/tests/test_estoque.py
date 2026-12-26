"""Estoque do técnico: pedido, abastecimento e baixa da OS, com o Controllr simulado."""

import asyncio
import json
from types import SimpleNamespace
from urllib.parse import parse_qsl

import pytest
from fastapi.testclient import TestClient

from app import audit, avisos, campo_db, config, estoque, permissoes, sessions
from app.brbyteapi.controllr import AsyncControllr
from app.deps import get_current_session
from app.main import app
from app.sessions import TechnicianSession

OS = {"op_pk": 1, "ticket_pk": 10, "client_pk": 7, "client_complete_name": "Ana", "task_name": "Suporte Técnico"}
CONECTOR = {"nome": "Conector", "quantidade": 2, "product_pk": 45}


class Controllr:
    """Depósito 1 = escritório, 5 = técnico."""

    def __init__(self):
        self.movimentos = {}
        self.proximo = 100
        self.recusar = set()
        self.perder_resposta = False
        self.usuarios = []

    def mover(self, deposito, sinal, produto, quantidade, descricao=""):
        self.proximo += 1
        self.movimentos[self.proximo] = {"control_pk": self.proximo, "storage_pk": deposito, "product_pk": produto,
                                         "valor": sinal * quantidade, "control_desc": descricao}
        return self.movimentos[self.proximo]

    def saldo(self, deposito, produto=45):
        return sum(m["valor"] for m in self.movimentos.values() if (m["storage_pk"], m["product_pk"]) == (deposito, produto))

    async def __call__(self, _api, caminho, body=None):
        c = dict(parse_qsl(body or ""))
        rota = caminho.split("/")[-2] + "/" + caminho.split("/")[-1]
        ok = lambda r: SimpleNamespace(success=True, results=r, total=len(r), errors=None)  # noqa: E731
        if rota in self.recusar:
            return SimpleNamespace(success=False, results=[], total=0, errors=None, message="negado", code=-2)
        if rota == "os/list":
            return ok([dict(OS)])
        if rota == "stock_storage/list":
            return ok([{"storage_pk": n, "storage_name": nome, "storage_active": True} for n, nome in ((1, "ESCRITORIO"), (5, "RAFAEL"))])
        if rota == "stock_storage_user/list":
            return ok([{"storage_pk": pk, "storage_name": nome, "storage_active": True, "storage_user_active": True, "user_username": u}
                       for pk, nome, u in self.usuarios])
        if rota == "stock_product/list_combo":
            produtos = [{"product_pk": pk, "product_name": nome, "product_unit": u}
                        for pk, nome, u in ((45, "Conector", 58), (46, "Cabo drop", 38))]
            if "storage_pk" not in c:
                return ok(produtos)
            d = int(c["storage_pk"])
            passou = {m["product_pk"] for m in self.movimentos.values() if m["storage_pk"] == d}
            return ok([{**p, "product_storage_qnt": str(self.saldo(d, p["product_pk"]))} for p in produtos if p["product_pk"] in passou])
        if rota == "stock_control/transfer":
            q = float(c["control_qnt"])
            return ok([self.mover(int(c["from_storage_pk"]), -1, int(c["product_pk"]), q),
                       self.mover(int(c["to_storage_pk"]), 1, int(c["product_pk"]), q)])
        if rota == "stock_control/create":
            m = self.mover(int(c["storage_pk"]), -1, int(c["product_pk"]), float(c["control_qnt"]), c["control_desc"])
            if self.perder_resposta:
                raise TimeoutError
            return ok([m])
        if rota == "stock_control/delete":
            return ok([self.movimentos.pop(int(c["control_pk"]))])
        if rota == "stock_control/list":
            where = json.loads(c.get("where", "[]"))
            pks = next((w["value"] for w in where if w.get("field") == "stock_control.control_pk"), None)
            return ok([m for m in self.movimentos.values() if pks is None or m["control_pk"] in pks])
        return ok([])


@pytest.fixture
def controllr(monkeypatch):
    falso = Controllr()

    async def post(self, caminho, body=None):
        return await falso(self, caminho, body)

    monkeypatch.setattr(AsyncControllr, "call_api_post", post)
    falso.mover(1, 1, 45, 100)
    return falso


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


@pytest.fixture
def com_deposito(entrar, controllr):
    entrar("rafael")
    assert entrar("henrique", "estoque_gerir").put("/estoque/vinculo", json={"tecnico": "rafael", "storage_pk": 5}).status_code == 200
    return entrar


def finalizar(cliente, *material):
    return cliente.post("/os/10/finalizar", json={"op_os_pk": 1, "op_desc": "ok", "registro": {"material": list(material)}})


def baixas():
    return campo_db.linhas("SELECT * FROM estoque_baixas ORDER BY id")


def test_setor_so_com_permissao(entrar, controllr):
    c = entrar("rafael")
    assert c.get("/estoque/setor").status_code == 403
    assert c.post("/estoque/abastecer", json={"tecnico": "rafael", "origem": 1, "itens": [{"product_pk": 45, "quantidade": 1}]}).status_code == 403
    assert c.get("/estoque/meu").json()["deposito"] is None
    assert c.post("/estoque/pedidos", json={"itens": [{"product_pk": 45, "quantidade": 1}]}).status_code == 409


def test_deposito_tem_um_dono(com_deposito, controllr):
    com_deposito("bruno")
    r = com_deposito("henrique").put("/estoque/vinculo", json={"tecnico": "bruno", "storage_pk": 5})
    assert r.status_code == 409 and "Rafael" in r.json()["detail"]


def test_pedido_e_abastecimento(com_deposito, controllr, monkeypatch):
    enviados = []

    async def enviar_para(usuario, aviso):
        enviados.append((usuario, aviso["titulo"]))
        return 1

    monkeypatch.setattr(avisos, "configurado", lambda: True)
    monkeypatch.setattr(avisos, "enviar_para", enviar_para)
    c = com_deposito("rafael")
    itens = [{"product_pk": 45, "quantidade": 10}]
    pk = c.post("/estoque/pedidos", json={"itens": itens}).json()["id"]
    assert c.post("/estoque/pedidos", json={"itens": itens}).status_code == 409
    assert ("henrique", "Pedido de material") in enviados and not any(u == "rafael" for u, _ in enviados)

    h = com_deposito("henrique")
    assert h.get("/estoque/setor").json()["pedidos"][0]["itens"][0]["nome"] == "Conector"
    demais = {"tecnico": "rafael", "origem": 1, "pedido": pk}
    assert "Sem saldo" in h.post("/estoque/abastecer", json={**demais, "itens": [{"product_pk": 45, "quantidade": 101}]}).json()["detail"]
    assert h.post("/estoque/abastecer", json={**demais, "itens": itens}).json()["enviados"] == 1
    assert (controllr.saldo(1), controllr.saldo(5)) == (90, 10)
    assert h.post("/estoque/abastecer", json={**demais, "itens": itens}).status_code == 409
    assert ("rafael", "Material no seu estoque") in enviados

    meu = com_deposito("rafael").get("/estoque/meu").json()
    assert next(i for i in meu["itens"] if i["product_pk"] == 45)["saldo"] == 10
    assert meu["pedidos"][0]["situacao"] == "atendido"


def test_baixa_reenvio_e_desfazer(com_deposito, controllr):
    controllr.mover(5, 1, 45, 10)
    c = com_deposito("rafael", "os_desfazer")
    assert finalizar(c, CONECTOR, {"nome": "Fita", "quantidade": 1}).status_code == 200
    assert controllr.saldo(5) == 8 and [b["nome"] for b in baixas()] == ["Conector"]
    finalizar(c, CONECTOR)
    assert controllr.saldo(5) == 8
    assert c.post("/os/10/desfazer-finalizacao", json={"op_os_pk": 1, "op_desc": "erro"}).status_code == 200
    assert controllr.saldo(5) == 10 and baixas() == []
    finalizar(c, {**CONECTOR, "quantidade": 3})
    assert controllr.saldo(5) == 7


def test_baixa_excluida_no_controllr_sai_de_novo(com_deposito, controllr):
    controllr.mover(5, 1, 45, 10)
    c = com_deposito("rafael")
    finalizar(c, CONECTOR)
    controllr.movimentos.pop(baixas()[0]["control_pk"])
    assert controllr.saldo(5) == 10
    finalizar(c, CONECTOR)
    assert controllr.saldo(5) == 8 and len(baixas()) == 1
    # Sem conseguir consultar, não arrisca baixar em dobro.
    controllr.recusar.add("stock_control/list")
    finalizar(c, CONECTOR)
    assert controllr.saldo(5) == 8


def test_deposito_reconhecido_pelo_usuario(entrar, controllr):
    controllr.usuarios = [(5, "RAFAEL", "Rafael"), (1, "ESCRITORIO", "ana"), (1, "ESCRITORIO", "bia")]
    controllr.mover(5, 1, 45, 10)
    c = entrar("rafael")
    assert finalizar(c, CONECTOR).status_code == 200 and controllr.saldo(5) == 8
    assert c.get("/estoque/meu").json()["deposito"] == "RAFAEL"
    assert entrar("ana").get("/estoque/meu").json()["deposito"] is None
    # Falha na leitura mantém o reconhecido; o escolhido à mão prevalece.
    controllr.recusar.add("stock_storage_user/list")
    assert entrar("rafael").get("/estoque/meu").json()["deposito"] == "RAFAEL"
    controllr.recusar.clear()
    h = entrar("henrique", "estoque_gerir")
    quem = lambda: next(t for t in h.get("/estoque/setor").json()["tecnicos"] if t["usuario"] == "rafael")  # noqa: E731
    assert (quem()["storage_pk"], quem()["automatico"]) == (5, True)
    h.put("/estoque/vinculo", json={"tecnico": "rafael", "storage_pk": 1})
    assert (quem()["storage_pk"], quem()["automatico"]) == (1, False)
    h.put("/estoque/vinculo", json={"tecnico": "rafael", "storage_pk": None})
    assert (quem()["storage_pk"], quem()["automatico"]) == (5, True)


def test_tecnico_sem_permissao_e_vinculo_manual_antigo(entrar, controllr, monkeypatch):
    # Só a conta de consulta lê os vínculos.
    async def post(api, caminho, body=None):
        if caminho.endswith("stock_storage_user/list") and api._cookie_teste != "consulta":
            return SimpleNamespace(success=False, results=[], total=0, errors=None, message="negado", code=-2)
        return await controllr(api, caminho, body)

    original = AsyncControllr.__init__

    def init(self, *a, **k):
        self._cookie_teste = k.get("cookie")
        original(self, *a, **k)

    monkeypatch.setattr(AsyncControllr, "__init__", init)
    monkeypatch.setattr(AsyncControllr, "call_api_post", post)
    entrar("rafael")
    h = entrar("henrique", "estoque_gerir")
    assert h.put("/estoque/vinculo", json={"tecnico": "henrique", "storage_pk": 5}).status_code == 200
    controllr.usuarios = [(5, "RAFAEL", "Rafael")]
    assert entrar("rafael").get("/estoque/meu").json()["deposito"] is None
    monkeypatch.setitem(sessions._extras, sessions.COOKIE_CONSULTA, "consulta")
    assert entrar("rafael").get("/estoque/meu").json()["deposito"] == "RAFAEL"
    assert entrar("henrique").get("/estoque/meu").json()["deposito"] is None
    entrar("ana")
    r = entrar("henrique").put("/estoque/vinculo", json={"tecnico": "ana", "storage_pk": 5})
    assert r.status_code == 409


def test_banco_antigo_ganha_a_coluna(entrar, controllr):
    import sqlite3
    campo_db.caminho().parent.mkdir(parents=True, exist_ok=True)
    campo_db._prontos.clear()
    campo_db.caminho().unlink(missing_ok=True)
    db = sqlite3.connect(campo_db.caminho())
    db.execute("CREATE TABLE estoque_depositos (tecnico TEXT PRIMARY KEY, storage_pk INTEGER NOT NULL UNIQUE, nome TEXT)")
    db.execute("INSERT INTO estoque_depositos VALUES ('rafael', 5, 'RAFAEL')")
    db.commit()
    db.close()
    assert campo_db.linha("SELECT automatico FROM estoque_depositos")["automatico"] == 0


def test_deposito_novo_pode_pedir_qualquer_produto(com_deposito, controllr):
    c = com_deposito("rafael")
    assert [(i["nome"], i["saldo"]) for i in c.get("/estoque/meu").json()["itens"]] == [("Cabo drop", 0), ("Conector", 0)]
    assert c.post("/estoque/pedidos", json={"itens": [{"product_pk": 46, "quantidade": 500}]}).status_code == 200


def test_finaliza_sem_saldo(com_deposito, controllr):
    assert finalizar(com_deposito("rafael"), CONECTOR).status_code == 200
    assert controllr.saldo(5) == -2


def test_sem_permissao_no_controllr_fica_na_fila(com_deposito, controllr):
    controllr.recusar.add("stock_control/create")
    c = com_deposito("rafael")
    assert finalizar(c, CONECTOR).status_code == 200
    assert baixas()[0]["control_pk"] is None and baixas()[0]["erro"]
    assert c.get("/estoque/meu").json()["nao_lancadas"] == 1
    controllr.recusar.clear()
    h = com_deposito("henrique")
    assert len(h.get("/estoque/setor").json()["nao_lancadas"]) == 1
    assert h.post("/estoque/baixas").json()["erros"] == 0
    assert controllr.saldo(5) == -2


def test_resposta_perdida_nao_baixa_duas_vezes(com_deposito, controllr):
    controllr.perder_resposta = True
    finalizar(com_deposito("rafael"), CONECTOR)
    assert controllr.saldo(5) == -2 and baixas()[0]["control_pk"] is None
    controllr.perder_resposta = False
    assert asyncio.run(estoque.processar(AsyncControllr(cookie="c", server_url="http://x"))) == 0
    assert controllr.saldo(5) == -2 and baixas()[0]["control_pk"]


def test_retirada_nao_baixa(com_deposito, controllr, monkeypatch):
    monkeypatch.setitem(OS, "task_name", "Desinstalação Equipamento")
    finalizar(com_deposito("rafael"), CONECTOR)
    assert baixas() == []


def _juntos(caminho, corpo, monkeypatch, vezes=2):
    """Pedidos simultâneos, com o Controllr lento."""
    import httpx

    original = estoque.saldo

    async def lento(*args):
        achados = await original(*args)
        await asyncio.sleep(0.05)
        return achados

    monkeypatch.setattr(estoque, "saldo", lento)

    async def enviar():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
            return sorted(r.status_code for r in await asyncio.gather(*(c.post(caminho, json=corpo) for _ in range(vezes))))

    return asyncio.run(enviar())


def test_pedido_atendido_por_dois_sai_uma_vez(com_deposito, controllr, monkeypatch):
    itens = [{"product_pk": 45, "quantidade": 10}]
    pk = com_deposito("rafael").post("/estoque/pedidos", json={"itens": itens}).json()["id"]
    com_deposito("henrique")
    assert _juntos("/estoque/abastecer", {"tecnico": "rafael", "origem": 1, "pedido": pk, "itens": itens}, monkeypatch) == [200, 409]
    assert controllr.saldo(5) == 10


def test_pedido_enviado_duas_vezes_fica_um(com_deposito, controllr, monkeypatch):
    com_deposito("rafael")
    assert _juntos("/estoque/pedidos", {"itens": [{"product_pk": 45, "quantidade": 1}]}, monkeypatch) == [200, 409]
    assert len(campo_db.linhas("SELECT 1 FROM estoque_pedidos")) == 1


def test_unidade_e_nome_longos_nao_perdem_o_registro(com_deposito, controllr):
    finalizar(com_deposito("rafael"), {**CONECTOR, "unidade": "pacote"}, {"nome": "x" * 90, "quantidade": 1, "unidade": "bobina", "product_pk": 46})
    assert len(baixas()) == 2 and campo_db.linha("SELECT material FROM registros_os WHERE op_pk = 1")["material"]


def test_recusadas_nao_travam_a_fila(com_deposito, controllr, monkeypatch):
    for n in range(estoque._MAX_TENTATIVAS_POR_VEZ + 1):
        campo_db.executar("INSERT INTO estoque_baixas (tecnico, ticket_pk, op_pk, product_pk, nome, quantidade, storage_pk, em) "
                          "VALUES ('rafael', 1, ?, ?, 'x', 1, 5, '2026-12-24 10:00:00')", 100 + n, 46 if n < estoque._MAX_TENTATIVAS_POR_VEZ else 45)
    lancar = estoque._lancar

    async def recusar(c, b):
        if b["product_pk"] == 46:
            raise estoque.ErroEstoque("recusado")
        await lancar(c, b)

    monkeypatch.setattr(estoque, "_lancar", recusar)
    for _ in range(2):
        asyncio.run(estoque.processar(AsyncControllr(cookie="c", server_url="http://x")))
    assert controllr.saldo(5) == -1


def test_tempos_da_os_feita_sem_internet(entrar, controllr):
    import time

    c = entrar("rafael")
    for etapa, atras in (("responder", 7200), ("iniciar", 5400), ("finalizar", 1800)):
        feito = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() - atras))
        assert c.post(f"/os/10/{etapa}", json={"op_os_pk": 1, "op_desc": "ok", "feito_em": feito}).status_code == 200
    alvo = audit.ultimo_evento("os.finalizar", ticket_pk=10, op_os_pk=1)["alvo"]
    assert abs(alvo["duracao_s"] - 3600) <= 2 and abs(alvo["deslocamento_s"] - 1800) <= 2
