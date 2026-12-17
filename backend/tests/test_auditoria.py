"""IP real na auditoria, arquivos por mês, consulta e limite de login."""

import json
from types import SimpleNamespace

import pytest

from app import config
from fastapi.testclient import TestClient

from app import audit, limite_login
from app.sessions import TechnicianSession


def req(headers=None, host="127.0.0.1"):
    return SimpleNamespace(headers={k.lower(): v for k, v in (headers or {}).items()},
                           client=SimpleNamespace(host=host))


@pytest.mark.parametrize("headers,esperado", [
    ({"X-Real-IP": "200.1.1.1"}, "200.1.1.1"),
    # Cabeçalhos que o navegador inventa não valem mais que o do proxy.
    ({"X-Real-IP": "200.1.1.1", "CF-Connecting-IP": "6.6.6.6", "X-Forwarded-For": "6.6.6.6, 200.1.1.1"}, "200.1.1.1"),
    # Apache antigo mandava "(null)": vale o último do X-Forwarded-For (o que o proxy acrescentou).
    ({"X-Real-IP": "(null)", "X-Forwarded-For": "6.6.6.6, 200.1.1.1"}, "200.1.1.1"),
    ({"CF-Connecting-IP": "6.6.6.6"}, "127.0.0.1"),
    ({"X-Forwarded-For": "2804:abc::1"}, "2804:abc::1"),
])
def test_ip_origem(headers, esperado):
    assert audit.obter_ip_origem(req(headers)) == esperado


@pytest.fixture
def pasta(tmp_path, monkeypatch):
    monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(tmp_path / "auditoria.jsonl"))
    monkeypatch.setattr(audit, "_ultimo_mes_limpo", None)
    return tmp_path


def sessao(nome="joao"):
    return TechnicianSession(session_id="s", username=nome, controllr_cookie="c", created_at=0)


def test_grava_por_mes_e_consulta(pasta, monkeypatch):
    # Arquivo único antigo continua aparecendo na consulta.
    (pasta / "auditoria.jsonl").write_text(json.dumps(
        {"quando": "2026-09-01 10:00:00", "tecnico": "maria", "acao": "onu.reiniciar", "alvo": {}}) + "\n",
        encoding="utf-8")
    audit.registrar_auditoria(req({"X-Real-IP": "200.1.1.1"}), sessao(), "onu.remover", {"onu_pk": 1})
    mes = audit.time.strftime("%Y-%m")
    linhas = (pasta / f"auditoria-{mes}.jsonl").read_text(encoding="utf-8").splitlines()
    ev = json.loads(linhas[0])
    assert ev["ip"] == "200.1.1.1" and ev["acao"] == "onu.remover" and ev["tecnico"] == "joao"

    tudo, mais = audit.consultar()
    assert [e["tecnico"] for e in tudo] == ["joao", "maria"] and not mais
    assert [e["tecnico"] for e in audit.consultar(tecnico="MAR")[0]] == ["maria"]
    assert [e["acao"] for e in audit.consultar(acao="onu.rein")[0]] == ["onu.reiniciar"]
    assert audit.consultar(de="2026-09-01", ate="2026-09-01")[0][0]["tecnico"] == "maria"
    assert audit.consultar(limite=1) == (tudo[:1], True)


def test_retencao(pasta, monkeypatch):
    monkeypatch.setattr(audit, "AUDITORIA_RETENCAO_MESES", 12)
    for mes in ("2025-09", "2025-10", "2026-09"):
        (pasta / f"auditoria-{mes}.jsonl").write_text("", encoding="utf-8")
    audit._limpar_antigos("2026-10")
    assert sorted(p.name for p in pasta.glob("auditoria-*.jsonl")) == ["auditoria-2025-10.jsonl",
                                                                         "auditoria-2026-09.jsonl"]


def test_limite_login(monkeypatch):
    monkeypatch.setattr(limite_login, "_falhas", {})
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_PAR", 3)
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_IP", 5)
    for _ in range(3):
        assert not limite_login.bloqueado("1.1.1.1", "joao")
        limite_login.falhou("1.1.1.1", "JOAO")
    assert limite_login.bloqueado("1.1.1.1", "joao")         # par IP + usuário bloqueado
    assert not limite_login.bloqueado("2.2.2.2", "joao")     # o dono, de outro IP, continua entrando
    assert not limite_login.bloqueado("1.1.1.1", "maria")    # outro usuário no mesmo IP ainda pode
    limite_login.falhou("1.1.1.1", "maria")
    limite_login.falhou("1.1.1.1", "pedro")
    assert limite_login.bloqueado("1.1.1.1", "ana")          # 5 erros no IP: bloqueia o IP todo
    limite_login.acertou("1.1.1.1", "ana")
    assert limite_login.bloqueado("1.1.1.1", "ana")          # login certo não zera o contador do IP
    limite_login.acertou("2.2.2.2", "joao")
    assert not limite_login.bloqueado("2.2.2.2", "joao")


def test_limite_login_ipv6_por_prefixo_e_teto_do_usuario(monkeypatch):
    monkeypatch.setattr(limite_login, "_falhas", {})
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_PAR", 3)
    monkeypatch.setattr(limite_login, "LOGIN_TENTATIVAS_USUARIO", 5)
    # Trocar o endereço dentro do mesmo /64 não zera o bloqueio.
    for final in ("1", "2", "3"):
        limite_login.falhou(f"2804:7ce0:1:2::{final}", "joao")
    assert limite_login.bloqueado("2804:7ce0:1:2::99", "joao")
    assert not limite_login.bloqueado("2804:7ce0:1:3::1", "joao")
    # Somando IPs diferentes, o teto do usuário bloqueia.
    limite_login.falhou("1.1.1.1", "joao")
    limite_login.falhou("2.2.2.2", "joao")
    assert limite_login.bloqueado("3.3.3.3", "joao")
    assert limite_login.origem("::ffff:1.2.3.4") == "1.2.3.4"


def test_controllr_indisponivel_no_login_nao_conta_tentativa(monkeypatch):
    from app.main import app
    from app.routers import auth

    monkeypatch.setattr(limite_login, "_falhas", {})

    async def fora_do_ar(url, usuario, senha):
        return SimpleNamespace(success=False, cookie_header=None, indisponivel=True)

    monkeypatch.setattr(auth.ControllrLogin, "login", fora_do_ar)
    r = TestClient(app).post("/auth/login", json={"username": "joao", "password": "x"}, headers={"X-Real-IP": "9.9.9.9"})
    assert r.json() == {**r.json(), "success": False, "message": "Servidor indisponível. Tente novamente em instantes."}
    assert limite_login._falhas == {}


def test_login_bloqueado_nem_chama_o_controllr(monkeypatch):
    from app.main import app
    from app.routers import auth

    monkeypatch.setattr(limite_login, "_falhas", {})
    chamadas = []

    async def falso_login(url, usuario, senha):
        chamadas.append(usuario)
        return SimpleNamespace(success=False, cookie_header=None, indisponivel=False)

    monkeypatch.setattr(auth.ControllrLogin, "login", falso_login)
    c = TestClient(app)
    for _ in range(limite_login.LOGIN_TENTATIVAS_PAR):
        r = c.post("/auth/login", json={"username": "joao", "password": "x"}, headers={"X-Real-IP": "9.9.9.9"})
        assert r.json()["message"] == "Usuário ou senha incorretos."
    r = c.post("/auth/login", json={"username": "joao", "password": "x"}, headers={"X-Real-IP": "9.9.9.9"})
    assert "Excesso de tentativas" in r.json()["message"] and not r.json()["success"]
    assert len(chamadas) == limite_login.LOGIN_TENTATIVAS_PAR


def test_rota_so_para_usuarios_liberados(pasta, monkeypatch):
    from app.deps import get_current_session
    from app.main import app
    from app.routers import auditoria

    monkeypatch.setattr(config, "AUDITORIA_USUARIOS", {"chefe"})
    c = TestClient(app)
    try:
        app.dependency_overrides[get_current_session] = lambda: sessao("joao")
        assert c.get("/auditoria/acesso").json() == {"permitido": False}
        assert c.get("/auditoria").status_code == 403
        app.dependency_overrides[get_current_session] = lambda: sessao("Chefe")
        assert c.get("/auditoria/acesso").json() == {"permitido": True}
        assert c.get("/auditoria", params={"de": "05/10/2026"}).status_code == 400
        assert c.get("/auditoria").json() == {"eventos": [], "mais": False}
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("termo", ["*", "todos"])
def test_termo_libera_todos(pasta, monkeypatch, termo):
    from app.deps import get_current_session
    from app.main import app
    from app.routers import auditoria

    monkeypatch.setattr(config, "AUDITORIA_USUARIOS", {"chefe", termo})
    app.dependency_overrides[get_current_session] = lambda: sessao("qualquer")
    try:
        c = TestClient(app)
        assert c.get("/auditoria/acesso").json() == {"permitido": True}
        assert c.get("/auditoria").status_code == 200
    finally:
        app.dependency_overrides.clear()


def test_alvo_da_onu_com_nome_da_olt():
    from app.routers.onu import _alvo_onu

    assert _alvo_onu(55, 3, 2, 12, "ZTEG00000001", olt_nome="OLT-FLX", onu_name="CLIENTE", nome_anterior=None) == {
        "onu_pk": 55, "olt_pk": 3, "olt_nome": "OLT-FLX", "porta": 2, "onu_id": 12,
        "serial": "ZTEG00000001", "onu_name": "CLIENTE"}


def test_registro_antigo_completado_pela_onu(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app
    from app.routers import auditoria

    linhas = [
        {"quando": "2026-09-01 10:00:00", "tecnico": "maria", "acao": "onu.renomear",
         "alvo": {"onu_pk": 55, "onu_name": "CLIENTE"}},           # só o pk da ONU
        {"quando": "2026-09-01 09:00:00", "tecnico": "maria", "acao": "onu.remover",
         "alvo": {"onu_pk": 99, "olt_pk": 3}},                     # ONU já removida
    ]
    (pasta / "auditoria.jsonl").write_text("".join(json.dumps(x) + "\n" for x in linhas), encoding="utf-8")
    monkeypatch.setattr(config, "AUDITORIA_USUARIOS", {"chefe"})
    monkeypatch.setattr(auditoria, "_cache", {})
    onus = [{"pk": 55, "olt_pk": 3, "olt_name": "OLT-FLX", "pon": 2, "id": 12, "sn": "ZTEG00000001"},
            {"pk": 70, "olt_pk": 3, "olt_name": "OLT-FLX", "pon": 1, "id": 1, "sn": "ZTEG00000002"}]

    async def falsa_lista(self, body, model_return=False, model_extended=False):
        # Controllr "ignora" o filtro e devolve todas: só vale a que confere.
        return SimpleNamespace(success=True, results=[SimpleNamespace(model_dump=lambda mode=None, o=o: o) for o in onus])

    monkeypatch.setattr(AsyncControllr, "onu_list", falsa_lista)
    app.dependency_overrides[get_current_session] = lambda: sessao("chefe")
    try:
        evs = TestClient(app).get("/auditoria").json()["eventos"]
    finally:
        app.dependency_overrides.clear()
    assert evs[0]["alvo"] == {"onu_pk": 55, "onu_name": "CLIENTE", "olt_nome": "OLT-FLX",
                              "porta": 2, "onu_id": 12, "serial": "ZTEG00000001"}
    assert evs[1]["alvo"]["olt_nome"] == "OLT-FLX" and "onu_id" not in evs[1]["alvo"]


def test_cto_e_observacao_da_conexao_entram_na_auditoria(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    linhas = iter([
        {"cpe_pk": 9, "dp_name": "CTO-01", "cpe_dp_port": 3, "cpe_obs": "",
         "client_complete_name": "Maria da Silva", "cpe_username": "maria.silva"},
        {"cpe_pk": 9, "dp_name": "CTO-07", "cpe_dp_port": 5, "cpe_obs": ""},
        {"cpe_pk": 9, "cpe_obs": "poste 12", "client_complete_name": "Maria da Silva", "cpe_username": "maria.silva"},
        {"cpe_pk": 9, "cpe_obs": ""},
    ])

    async def falso_post(self, caminho, body):
        assert caminho == "/aaa_ctl/cpe/list"
        return SimpleNamespace(success=True, results=[next(linhas)])

    async def falso_update(self, body):
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "cpe_update", falso_update)
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    try:
        c = TestClient(app)
        assert c.put("/cpe/9/detalhes", json={"dp_pk": 70, "cpe_dp_port": 5}).status_code == 200
        assert c.put("/cpe/9/detalhes", json={"cpe_obs": ""}).status_code == 200
    finally:
        app.dependency_overrides.clear()

    obs, cto = audit.consultar()[0]
    assert cto["tecnico"] == "joao" and cto["acao"] == "cpe.editar_cto"
    assert cto["alvo"] == {"cpe_pk": 9, "cliente": "Maria da Silva", "pppoe": "maria.silva", "alteracoes": [
        {"rotulo": "CTO", "antes": "CTO-01", "depois": "CTO-07"},
        {"rotulo": "Porta da CTO", "antes": 3, "depois": 5},
    ]}
    assert obs["acao"] == "cpe.editar_observacao"
    assert obs["alvo"]["alteracoes"] == [{"rotulo": "Observação", "antes": "poste 12", "depois": "(vazia)"}]


def test_tirar_cto_registra_cto_vazia(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    linhas = iter([{"cpe_pk": 9, "dp_name": "CTO-01", "cpe_dp_port": 0, "cpe_username": "maria.silva"}, {"cpe_pk": 9}])
    enviados = []

    async def falso_post(self, caminho, body):
        return SimpleNamespace(success=True, results=[next(linhas)])

    async def falso_update(self, body):
        enviados.append(body)
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "cpe_update", falso_update)
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    try:
        assert TestClient(app).put("/cpe/9/detalhes", json={"dp_pk": 0}).status_code == 200
    finally:
        app.dependency_overrides.clear()

    assert "dp_pk=0" in enviados[0]
    (ev,), _ = audit.consultar()
    assert ev["alvo"]["alteracoes"] == [{"rotulo": "CTO", "antes": "CTO-01", "depois": "(vazia)"}]


def test_salvar_de_novo_sem_mudanca_nao_duplica_registro(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    linha = {"cpe_pk": 9, "dp_name": "CTO-07", "cpe_dp_port": 5, "cpe_obs": "",
             "client_complete_name": "Maria da Silva", "cpe_username": "maria.silva",
             "cpe_access_login": "admin", "cpe_access_password": "x", "cpe_access_port": 80}

    async def falso_post(self, caminho, body):
        return SimpleNamespace(success=True, results=[linha])

    async def falso_update(self, body):
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "cpe_update", falso_update)
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    mesmo_acesso = {"cpe_access_login": "admin", "cpe_access_password": "x", "cpe_access_port": 80}
    so_senha = {**mesmo_acesso, "cpe_access_password": "nova"}
    try:
        c = TestClient(app)
        # CTO e porta iguais às do Controllr: nada mudou.
        assert c.put("/cpe/9/detalhes", json={"dp_pk": 70, "cpe_dp_port": 5}).status_code == 200
        assert c.put("/cpe/9/detalhes", json=mesmo_acesso).status_code == 200
        # Só a senha de acesso trocada: registra.
        assert c.put("/cpe/9/detalhes", json=so_senha).status_code == 200
    finally:
        app.dependency_overrides.clear()

    eventos = audit.consultar()[0]
    assert len(eventos) == 1
    assert eventos[0]["acao"] == "cpe.editar_acesso_roteador"
    assert eventos[0]["alvo"]["senha_acesso_alterada"] is True


def test_etapas_da_os_liberacao_e_login_entram_na_auditoria(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app
    from app.routers import auth

    async def falso_post(self, caminho, body):
        if caminho == "/controllrctl/client/list":
            return SimpleNamespace(success=True, results=[{"client_pk": 5, "client_complete_name": "Maria da Silva"}])
        return SimpleNamespace(success=True, results=[])

    async def falsa_obs(self, body):
        return SimpleNamespace(success=True, status=200, results=[])

    async def falso_login(url, usuario, senha):
        return SimpleNamespace(success=True, cookie_header="BRBOSCookie=x")

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "observation_create", falsa_obs)
    monkeypatch.setattr(auth.ControllrLogin, "login", falso_login)
    monkeypatch.setattr(limite_login, "_falhas", {})
    c = TestClient(app)
    assert c.post("/auth/login", json={"username": "maria", "password": "x"}).status_code == 200
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    try:
        assert c.post("/os/7/finalizar", json={"op_os_pk": 70, "op_desc": "Troca de conector"}).status_code == 200
        assert c.post("/os/7/desfazer-finalizacao", json={"op_os_pk": 70, "op_desc": "Finalizei errado"}).status_code == 200
        assert c.post("/financeiro/observacoes", json={
            "client_pk": 5, "contract_pk": 6, "invoice_pk": 99, "obs_text": "Promessa de pagamento", "obs_period_dias": 3,
        }).status_code == 200
    finally:
        app.dependency_overrides.clear()

    lib, desfez, fim, entrou = audit.consultar()[0]
    assert (entrou["tecnico"], entrou["acao"], entrou["alvo"]) == ("maria", "auth.login", {})
    assert fim["acao"] == "os.finalizar" and fim["alvo"] == {"ticket_pk": 7, "op_os_pk": 70, "motivo": "Troca de conector", "sinal_critico_dbm": -25.0}
    assert desfez["acao"] == "os.desfazer_finalizacao"
    assert lib["acao"] == "financeiro.liberacao" and lib["alvo"] == {
        "client_pk": 5, "cliente": "Maria da Silva", "fatura": 99, "liberacao": "3 dia(s)", "observacao": "Promessa de pagamento"}


def test_wifi_e_acesso_gravam_antes_e_depois_sem_senha(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    enviados = []
    # Estado anterior lido no Controllr; o que o app mandar como "auditoria" é ignorado.
    antes = {"cpe_pk": 9, "client_complete_name": "Maria da Silva", "cpe_username": "maria.silva",
             "cpe_wifi_encryption_type": 0, "cpe_wifi_encryption_password": "velha1",
             "cpe_access_login": "admin", "cpe_access_port": 80, "cpe_access_password": "antiga9"}

    async def falso_post(self, caminho, body):
        return SimpleNamespace(success=True, results=[antes])

    async def falso_update(self, body):
        enviados.append(body)
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "cpe_update", falso_update)
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    contexto = {"cliente": "Maria da Silva", "pppoe": "maria.silva"}
    falso = {"auditoria": {"cliente": "Outro", "senha_wifi_anterior": "inventada"}}
    try:
        c = TestClient(app)
        assert c.put("/cpe/9/wifi", json={
            "wifi_encryption_type": 2, "wifi_encryption_password": "segredo1", **falso}).status_code == 200
        assert c.put("/cpe/9/detalhes", json={
            "cpe_access_login": "admin2", "cpe_access_password": "segredo2", "cpe_access_port": 8080, **falso,
        }).status_code == 200
    finally:
        app.dependency_overrides.clear()

    assert all("auditoria" not in b and "cliente" not in b for b in enviados)
    wifi, acesso = reversed(audit.consultar()[0])
    assert wifi["alvo"] == {"cpe_pk": 9, **contexto, "wifi_tipo_anterior": 0, "senha_wifi_alterada": True,
                            "senha_wifi_anterior": "velha1", "wifi_tipo": 2, "wifi_senha": "segredo1"}
    # Senhas de acesso ao roteador e do Wi-Fi gravadas (anterior e nova).
    assert acesso["alvo"] == {"cpe_pk": 9, **contexto, "login_anterior": "admin", "porta_anterior": 80,
                              "senha_acesso_alterada": True, "senha_acesso_anterior": "antiga9",
                              "cpe_access_login": "admin2", "cpe_access_port": 8080, "cpe_access_password": "segredo2"}


def test_login_cookie_seguro_e_sem_lista_de_usuarios(monkeypatch):
    from app.main import app
    from app.routers import auth

    monkeypatch.setattr(limite_login, "_falhas", {})

    async def falso_login(url, usuario, senha):
        return SimpleNamespace(success=True, cookie_header="BRBOSCookie=x")

    monkeypatch.setattr(auth.ControllrLogin, "login", falso_login)
    r = TestClient(app).post("/auth/login", json={"username": "joao", "password": "x"})
    assert r.json() == {"success": True, "message": None, "tecnico": {"username": "joao", "nome": None, "coletor_olt": False, "admin": False, "permissoes": {}, "sinal_critico_onu": -25.0}}
    cookie = r.headers["set-cookie"].lower()
    assert "secure" in cookie and "httponly" in cookie


def test_finalizar_registra_sinal_lido_pelo_servidor(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    async def falso_post(self, caminho, body):
        return SimpleNamespace(success=True, results=[])

    async def falsa_onu_list(self, body, model_return=False, model_extended=False):
        onu = SimpleNamespace(model_dump=lambda mode=None: {
            "sn": "ZTEG1234ABCD", "omddm_rx_power": -21.5, "olt_omddm_rx_power": -24.1})
        outra = SimpleNamespace(model_dump=lambda mode=None: {"sn": "OUTRA", "omddm_rx_power": -10.0})
        return SimpleNamespace(success=True, results=[outra, onu])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "onu_list", falsa_onu_list)
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    try:
        c = TestClient(app)
        assert c.post("/os/7/finalizar", json={"op_os_pk": 70, "op_desc": "Ok", "onu_serial": "zteg1234abcd"}).status_code == 200
    finally:
        app.dependency_overrides.clear()

    (fim,), _ = audit.consultar()
    assert fim["alvo"] == {"ticket_pk": 7, "op_os_pk": 70, "motivo": "Ok", "serial": "ZTEG1234ABCD",
                           "sinal_onu": -21.5, "sinal_olt": -24.1, "sinal_critico_dbm": -25.0}


def test_nome_do_usuario_pelo_username():
    from app.routers.auth import nome_do_usuario

    registros = [
        {"user_username": "camila", "user_name": "Camila"},
        {"user_username": "PedroCarlos", "user_name": " Pedro Carlos "},
        {"user_username": "semnome", "user_name": None},
    ]
    assert nome_do_usuario(registros, "pedrocarlos") == "Pedro Carlos"
    assert nome_do_usuario(registros, "semnome") == ""
    assert nome_do_usuario(registros, "outro") == ""



@pytest.mark.parametrize("valor,esperado", [
    ("-9.665800;-35.735300;12;30", {"lat": -9.6658, "lng": -35.7353, "precisao_m": 12, "idade_s": 30}),
    (None, None),
    ("abc", None),
    ("-9.6;-35.7;12", None),
    ("91;-35.7;12;30", None),
    ("-9.6;-35.7;12;-1", None),
])
def test_ler_localizacao(valor, esperado):
    assert audit.ler_localizacao(req({"X-Localizacao": valor} if valor else None)) == esperado


def test_localizacao_so_em_acao_de_campo(pasta):
    r = req({"X-Localizacao": "-9.6658;-35.7353;12;30"})
    audit.registrar_auditoria(r, sessao(), "os.iniciar", {"os": 1})
    audit.registrar_auditoria(r, sessao(), "financeiro.liberacao", {})
    audit.registrar_auditoria(req(), sessao(), "onu.reiniciar", {})
    eventos, _ = audit.consultar()
    por_acao = {e["acao"]: e for e in eventos}
    assert por_acao["os.iniciar"]["local"]["precisao_m"] == 12
    assert "local" not in por_acao["financeiro.liberacao"]
    assert por_acao["onu.reiniciar"]["local"] is None


def test_busca_por_cliente_ou_chamado(pasta):
    audit.registrar_auditoria(req(), sessao(), "os.iniciar", {"ticket_pk": 123, "cliente": "Maria da Silva"})
    audit.registrar_auditoria(req(), sessao(), "onu.reiniciar", {"pppoe": "joao@supersonic"})
    assert [e["acao"] for e in audit.consultar(busca="maria")[0]] == ["os.iniciar"]
    assert [e["acao"] for e in audit.consultar(busca="#123")[0]] == ["os.iniciar"]
    assert [e["acao"] for e in audit.consultar(busca="JOAO@")[0]] == ["onu.reiniciar"]


@pytest.mark.parametrize("lista, usuario, esperado", [
    (set(), "chefe", False), ({"chefe"}, "Chefe", True), ({"chefe"}, "joao", False), ({"*"}, "joao", True),
])
def test_me_informa_acesso_ao_coletor(monkeypatch, lista, usuario, esperado):
    from app.deps import get_auth_context
    from app.main import app
    from app.routers import auth

    async def sem_nome(_sessao):
        return None

    monkeypatch.setattr(config, "COLETOR_USUARIOS", lista)
    monkeypatch.setattr(auth, "resolver_nome", sem_nome)
    app.dependency_overrides[get_auth_context] = lambda: SimpleNamespace(session=sessao(usuario))
    try:
        assert TestClient(app).get("/auth/me").json()["coletor_olt"] is esperado
    finally:
        app.dependency_overrides.clear()


def test_finalizar_le_onu_pelo_pppoe_tempos_distancia_e_conexao(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    os_linha = {"ticket_pk": 7, "op_pk": 70, "client_pk": 5, "client_complete_name": "Maria", "task_name": "Instalação Fibra ",
                "cpe_pk": 9, "address_pk": 3}

    async def falso_post(self, caminho, body):
        if caminho == "/support_ctl/os/list":
            return SimpleNamespace(success=True, results=[os_linha])
        if caminho == "/aaa_ctl/cpe/list":
            return SimpleNamespace(success=True, results=[{"cpe_pk": 9, "cpe_username": "maria@supersonic"}])
        if caminho == "/controllrctl/addresses/list":
            return SimpleNamespace(success=True, results=[{"address_pk": 3, "address_latitude": "-9.6658", "address_longitude": "-35.7353"}])
        if caminho == "/aaa_ctl/session_online/list":
            return SimpleNamespace(success=True, results=[])
        return SimpleNamespace(success=True, results=[])

    async def falsa_onu_list(self, body, model_return=False, model_extended=False):
        # Pelo PPPoE acha a ONU nova (o app ainda tinha a antiga); OLT sem leitura (0) não vira sinal.
        if "pppoe" in body:
            onu = SimpleNamespace(wancfg_pppoe_username="maria@supersonic", model_dump=lambda mode=None: {
                "sn": "NOVA1234", "omddm_rx_power": -21.5, "olt_omddm_rx_power": 0})
            return SimpleNamespace(success=True, results=[onu])
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(AsyncControllr, "onu_list", falsa_onu_list)
    audit.registrar_auditoria(req(), sessao(), "os.responder", {"ticket_pk": 7, "op_os_pk": 70})
    audit.registrar_auditoria(req(), sessao(), "os.iniciar", {"ticket_pk": 7, "op_os_pk": 70})
    agora = audit.time.time()
    monkeypatch.setattr(audit.time, "time", lambda: agora)
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    try:
        c = TestClient(app)
        r = c.post("/os/7/finalizar", json={"op_os_pk": 70, "op_desc": "Ok", "onu_serial": "ANTIGA", "pendencias": ["Sinal da ONU"]},
                   headers={"X-Localizacao": "-9.6700;-35.7353;8;5", "X-App": "1.45.0;instalado",
                            "User-Agent": "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"})
        assert r.status_code == 200
    finally:
        app.dependency_overrides.clear()

    fim = audit.consultar(acao="os.finalizar")[0][0]
    alvo = fim["alvo"]
    assert (alvo["serial"], alvo["sinal_onu"], alvo["servico"], alvo["pppoe"]) == ("NOVA1234", -21.5, "Instalação Fibra", "maria@supersonic")
    assert "sinal_olt" not in alvo and alvo["conexao_online"] is False and alvo["pendencias"] == ["Sinal da ONU"]
    assert alvo["duracao_s"] >= 0 and alvo["deslocamento_s"] >= 0
    assert 450 < fim["distancia_cliente_m"] < 480
    assert (fim["app"], fim["app_modo"], fim["aparelho"]) == ("1.45.0", "instalado", "Android 14 · Chrome 131")


@pytest.mark.parametrize("ua,esperado", [
    ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 Version/17.2 Mobile/15E148 Safari/604.1",
     "iPhone · iOS 17.2 · Safari 17"),
    ("Mozilla/5.0 (Linux; Android 13; SM-A135M) AppleWebKit/537.36 SamsungBrowser/23.0 Chrome/115.0 Mobile Safari/537.36",
     "Android 13 · Samsung Internet 23"),
    ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0", "Windows · Edge 131"),
    ("", None),
])
def test_resumo_aparelho(ua, esperado):
    assert audit.resumo_aparelho(ua) == esperado


def test_busca_sem_acento_varias_palavras_e_campo_exato(pasta):
    audit.registrar_auditoria(req(), sessao(), "os.iniciar", {"ticket_pk": 8283, "cliente": "João Araújo", "serial": "VSOL1"})
    audit.registrar_auditoria(req(), sessao(), "os.iniciar", {"ticket_pk": 82830, "cliente": "Ana Araujo"})
    assert [e["alvo"]["ticket_pk"] for e in audit.consultar(busca="joao araujo")[0]] == [8283]
    assert len(audit.consultar(busca="ARAÚJO")[0]) == 2
    # Nome do campo não é valor.
    assert audit.consultar(busca="serial")[0] == []
    assert [e["alvo"]["ticket_pk"] for e in audit.consultar(campo="ticket_pk", valor="8283")[0]] == [8283]
    assert [e["alvo"]["ticket_pk"] for e in audit.consultar(campo="cliente", valor="joao araujo")[0]] == [8283]


def test_filtros_de_problema(pasta):
    perto = req({"X-Localizacao": "-9.6658;-35.7353;8;5"})
    audit.registrar_auditoria(req(), sessao(), "os.iniciar", {"ticket_pk": 1})
    audit.registrar_auditoria(perto, sessao(), "os.iniciar", {"ticket_pk": 2}, referencia=(-9.70, -35.7353))
    audit.registrar_auditoria(perto, sessao(), "os.finalizar", {"ticket_pk": 3, "sinal_onu": -26.1, "conexao_online": False},
                              referencia=(-9.6659, -35.7353))
    audit.registrar_auditoria(req(), sessao(), "auth.login", {})
    # -25 em ponto não é crítico; só abaixo.
    audit.registrar_auditoria(perto, sessao(), "os.finalizar", {"ticket_pk": 4, "sinal_onu": -25.0})
    def tickets(problema):
        return sorted(e["alvo"].get("ticket_pk") for e in audit.consultar(problema=problema)[0])
    assert tickets("sem_local") == [1]
    assert tickets("longe") == [2]
    assert tickets("sinal_ruim") == [3] and tickets("offline") == [3]


def test_acao_recusada_entra_na_auditoria(pasta, monkeypatch):
    from app import sessions
    from app.brbyteapi.controllr import AsyncControllr
    from app.main import app

    async def falso_post(self, caminho, body):
        if caminho == "/support_ctl/os/set_finish":
            return SimpleNamespace(success=False, results=[], status=400, message="OS já finalizada")
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    from app.deps import get_current_session

    monkeypatch.setattr(sessions, "get_session", lambda sid: sessao("joao"))
    app.dependency_overrides[get_current_session] = lambda: sessao("joao")
    try:
        c = TestClient(app)
        c.cookies.set("TECSESSION", "s")
        assert c.post("/os/7/finalizar", json={"op_os_pk": 70}).status_code == 400
        # Consulta por POST não conta.
        c.post("/cpe/offline/motivos", json={})
    finally:
        app.dependency_overrides.clear()
    eventos, _ = audit.consultar(acao="falha")
    assert len(eventos) == 1
    alvo = eventos[0]["alvo"]
    assert (alvo["rota"], alvo["status"], alvo["ticket_pk"]) == ("os/7/finalizar", 400, 7) and alvo["erro"]


def test_rota_aplica_filtro_exato_e_problema(pasta, monkeypatch):
    import asyncio
    from app.routers import auditoria as rota

    monkeypatch.setattr(rota, "_pode", lambda s: True)
    audit.registrar_auditoria(req(), sessao(), "os.iniciar", {"ticket_pk": 2348})
    audit.registrar_auditoria(req(), sessao(), "auth.login", {})
    ctx = SimpleNamespace(session=sessao(), controllr=None)
    r = asyncio.run(rota.listar(tecnico=None, acao=None, de="2026-01-01", ate=None, limite=10, busca=None,
                                campo="ticket_pk", valor="2348", problema=None, ctx=ctx))
    assert [e["acao"] for e in r["eventos"]] == ["os.iniciar"]
    r = asyncio.run(rota.listar(tecnico=None, acao=None, de=None, ate=None, limite=10, busca=None,
                                campo=None, valor=None, problema="sem_local", ctx=ctx))
    assert [e["acao"] for e in r["eventos"]] == ["os.iniciar"]


def test_aparelho_pelas_client_hints(pasta):
    ua = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"
    audit.registrar_auditoria(req({"User-Agent": ua, "X-Aparelho": "SM-A135M;14"}), sessao(), "auth.login")
    audit.registrar_auditoria(req({"User-Agent": ua, "X-Aparelho": "<script>;14"}), sessao(), "auth.login")
    eventos, _ = audit.consultar()
    assert sorted(e["aparelho"] for e in eventos) == ["Android 10 · Chrome 131", "SM-A135M · Android 14 · Chrome 131"]


def test_limite_critico_coletor_plano_ou_padrao(monkeypatch):
    import asyncio
    from app import limites_sinal as lim

    async def sem_coletor():
        return None

    async def plano_list(body):
        return SimpleNamespace(success=True, results=[{"plan_pk": 7, "plan_rx_min": -27}, {"plan_pk": 8, "plan_rx_min": 0}])

    ctx = SimpleNamespace(controllr=SimpleNamespace(plan_list=plano_list))
    monkeypatch.setattr(lim, "_planos", {})
    monkeypatch.setattr(lim, "do_coletor", sem_coletor)
    assert asyncio.run(lim.critico(ctx, 7)) == (-27.0, "controllr")
    # Plano sem limite (0) e sem plano: padrão.
    assert asyncio.run(lim.critico(ctx, 8)) == (-25.0, "padrao")
    assert asyncio.run(lim.critico()) == (-25.0, "padrao")

    async def coletor_28():
        return -28.0

    monkeypatch.setattr(lim, "do_coletor", coletor_28)
    assert asyncio.run(lim.critico(ctx, 7)) == (-28.0, "coletor")


def test_filtro_sinal_critico_usa_limite_gravado(pasta):
    audit.registrar_auditoria(req(), sessao(), "os.finalizar", {"ticket_pk": 1, "sinal_onu": -26.0, "sinal_critico_dbm": -27.0})
    audit.registrar_auditoria(req(), sessao(), "os.finalizar", {"ticket_pk": 2, "sinal_onu": -26.0})
    assert [e["alvo"]["ticket_pk"] for e in audit.consultar(problema="sinal_ruim")[0]] == [2]


def test_os_do_cliente_so_admin_e_campo_que_filtra(monkeypatch):
    from app import config
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app

    chamados = []

    async def falso_post(self, caminho, body):
        campo = "support_ticket.client_pk" if "support_ticket.client_pk" in body else "outro"
        chamados.append(campo)
        if campo == "support_ticket.client_pk":
            return SimpleNamespace(success=True, total=2, results=[{"client_pk": 5, "op_pk": 1}, {"client_pk": 5, "op_pk": 2}])
        return SimpleNamespace(success=True, total=1, results=[{"client_pk": 9}])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    c = TestClient(app)
    try:
        app.dependency_overrides[get_current_session] = lambda: sessao("joao")
        assert c.get("/os/cliente/5").status_code == 403
        app.dependency_overrides[get_current_session] = lambda: sessao("chefe")
        r = c.get("/os/cliente/5")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 200 and [o["op_pk"] for o in r.json()["results"]] == [1, 2]


def test_auditoria_completa_client_pk_pela_conexao_ou_pppoe(pasta, monkeypatch):
    from app.brbyteapi.controllr import AsyncControllr
    from app.deps import get_current_session
    from app.main import app
    from app.routers import auditoria as rota

    rota._conexoes.clear()
    monkeypatch.setattr(config, "AUDITORIA_USUARIOS", {"chefe"})
    linhas = {
        ("cpe_pk", 9): {"cpe_pk": 9, "client_pk": 5, "client_complete_name": "MARIA DA SILVA"},
        ("cpe_username", "joao"): {"cpe_username": "joao", "client_pk": 6, "client_complete_name": "João Souza"},
        ("cpe_username", "outro"): {"cpe_username": "outro", "client_pk": 7, "client_complete_name": "Dono Novo"},
    }

    async def falso_post(self, caminho, body):
        assert caminho == "/aaa_ctl/cpe/list"
        for (campo, valor), linha in linhas.items():
            if campo in body and str(valor) in body:
                return SimpleNamespace(success=True, results=[linha])
        return SimpleNamespace(success=True, results=[])

    monkeypatch.setattr(AsyncControllr, "call_api_post", falso_post)
    audit.registrar_auditoria(req(), sessao(), "onu.reiniciar", {"cliente": "Dono Antigo", "pppoe": "outro"})
    audit.registrar_auditoria(req(), sessao(), "onu.reiniciar", {"cliente": "JOAO SOUZA", "pppoe": "joao"})
    audit.registrar_auditoria(req(), sessao(), "cpe.editar_cto", {"cpe_pk": 9, "cliente": "Maria da Silva", "pppoe": "maria"})
    app.dependency_overrides[get_current_session] = lambda: sessao("chefe")
    try:
        evs = TestClient(app).get("/auditoria").json()["eventos"]
    finally:
        app.dependency_overrides.clear()
    # Nome diferente (conexão mudou de dono) não ganha link.
    assert [e["alvo"].get("client_pk") for e in evs] == [5, 6, None]


def test_falha_no_contexto_da_os_nao_derruba_a_finalizacao(monkeypatch):
    import asyncio
    from app.routers import ordens_servico as rota

    async def quebra(*_a, **_k):
        raise RuntimeError("inesperado")

    monkeypatch.setattr(rota, "_ler_contexto_etapa", quebra)
    payload = rota.AcaoOSPayload(op_os_pk=1, onu_serial=" zteg1 ")
    assert asyncio.run(rota._contexto_etapa(None, {}, payload, True)) == ({"serial": "ZTEG1"}, None)
