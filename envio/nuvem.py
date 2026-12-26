"""Cópia do backup no MEGA, no Google Drive e em servidor FTP, pelo rclone.

Cada conta fica em backup/contas/rclone-<destino>.conf (mega, mega-2, ...), legível só pelo serviço de envio. O .bkp já sai cifrado.
"""
import configparser
import io
import json
import logging
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import mega

PASTA_CONFIG = Path(os.environ.get("ENVIO_CONFIG", "/opt/supersonic-tecnico/backup/contas"))
DESTINO = "SUPERSONIC_TECNICO"
# Só estes arquivos são contados e apagados na pasta de destino.
NOME = re.compile(r"(backup)-\d{4}-\d{2}-\d{2}\.bkp|(firmwares)-\d{4}-\d{2}-\d{2}\.tar\.gz")
TIPOS = {"mega": "MEGA", "drive": "Google Drive", "ftp": "Servidor FTP"}
CONTAS_POR_TIPO = 9
DESTINOS = {t if n == 1 else f"{t}-{n}": t for t in TIPOS for n in range(1, CONTAS_POR_TIPO + 1)}  # destino: tipo
# Só os arquivos criados por este sistema: o restante do Drive fica fora do alcance.
ESCOPO = "https://www.googleapis.com/auth/drive.file"
GOOGLE = "https://oauth2.googleapis.com/"
# O MEGA bloqueia entradas em sequência rápida.
PAUSA_S = 3
log = logging.getLogger("nuvem")


class Falha(Exception):
    """Erro com mensagem para a tela."""


def arquivo_conta(destino):
    if destino not in DESTINOS:
        raise Falha("Destino desconhecido.")
    return PASTA_CONFIG / f"rclone-{destino}.conf"


def _pendente():
    return PASTA_CONFIG / "drive-pendente.json"


def _rclone(*args, conta, entrada=None, limite_s=100):  # abaixo da espera do app (110 s)
    cmd = ["rclone", "--config", str(conta), "--retries", "2", "--low-level-retries", "3", "--contimeout", "20s",
           "--mega-use-https", "--mega-hard-delete", "--drive-use-trash=false", *args]
    try:
        r = subprocess.run(cmd, input=entrada, capture_output=True, text=True, timeout=limite_s)
    except FileNotFoundError:
        raise Falha("O rclone não está instalado no servidor. Rode o instalador de novo.")
    except subprocess.TimeoutExpired:
        raise Falha("O destino demorou demais para responder. Tente de novo.")
    if r.returncode:
        log.error("rclone %s: %s", args[0], r.stderr.strip()[-600:])
        raise Falha(_explicar(r.stderr, _ler(conta).get("type")))
    return r.stdout


def _explicar_ftp(e):
    if re.search(r"\b530\b", e):
        return "Usuário ou senha recusados pelo servidor FTP."
    if "x509" in e or "certificate" in e:
        return "O certificado do servidor FTP não é válido para este endereço."
    # Recusa ainda na conexão, antes de gravar: é a negociação da cifra.
    if "tls" in e or re.search(r"ftp connection to .*: 5\d\d ", e):
        return "O servidor FTP não aceitou a conexão. Se escolheu FTPS, confirme se ele oferece essa cifra."
    if re.search(r"\b(550|553)\b", e):
        return "O usuário do FTP não tem permissão para gravar."
    if re.search(r"\b(452|552)\b", e):
        return "Não há espaço livre no servidor FTP."
    return None


def _explicar(erro, tipo=None):
    e = erro.lower()
    # Nas nuvens, os mesmos números e palavras têm outro sentido.
    if tipo == "ftp" and (texto := _explicar_ftp(e)):
        return texto
    if "node or user) not found" in e or "couldn't login" in e and "not found" in e:
        return "E-mail ou senha recusados pelo MEGA."
    if "multi-factor" in e or "2fa" in e:
        return "Esta conta do MEGA usa verificação em duas etapas, que não funciona com envio automático. Use uma conta só para o backup, sem ela."
    if "over quota" in e or "storagequotaexceeded" in e or "quota exceeded" in e:
        return "Não há espaço livre na conta da nuvem."
    if "invalid_grant" in e or "token expired" in e:
        return "O Google encerrou a autorização. Conecte a conta de novo."
    if "accessnotconfigured" in e or "has not been used in project" in e:
        return "A API do Google Drive não está ativada no projeto do Google Cloud."
    if any(x in e for x in ("no such host", "connection refused", "network is unreachable", "i/o timeout", "dial tcp", "tls handshake")):
        return "Sem conexão com o destino. Verifique o endereço, a porta e a internet do servidor."
    return "O destino recusou a operação. Veja o registro do serviço supersonic-tecnico-envio."


def _linha(valor, campo, maximo=320):
    v = str(valor or "").strip()
    if not v or len(v) > maximo or not v.isprintable():
        raise Falha(f"{campo}: valor inválido.")
    return v


def _gravar(arquivo, texto):
    tmp = arquivo.with_name(arquivo.name + ".tmp")
    with open(os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        f.write(texto)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(arquivo)


def _ler(arquivo):
    c = configparser.RawConfigParser()
    c.read(arquivo, encoding="utf-8")
    return dict(c["nuvem"]) if c.has_section("nuvem") else {}


def contas():
    """{destino: identificação} das contas conectadas, sem segredo."""
    return {d: _identificacao(_ler(arquivo_conta(d))) for d in DESTINOS if arquivo_conta(d).exists()}


def _identificacao(c):
    return f"{c.get('user')} em {c.get('host')}" if c.get("type") == "ftp" else c.get("user", "")


def _escolher(tipo, destino):
    """O destino a reconectar ou, sem ele, o primeiro livre do tipo."""
    em_uso = contas()
    if destino is not None:
        if DESTINOS.get(destino) != tipo or destino not in em_uso:
            raise Falha("Esta conta não está conectada.")
        return destino
    for d, t in DESTINOS.items():
        if t == tipo and d not in em_uso:
            return d
    raise Falha(f"O limite é de {CONTAS_POR_TIPO} contas de cada tipo.")


def _conectar(tipo, campos, destino=None):
    """Só troca a conta em uso depois que a nova responde. Devolve o destino."""
    destino, nova = _escolher(tipo, destino), _identificacao(campos).lower()
    # Dois destinos na mesma pasta apagariam as cópias um do outro.
    if nova and any(DESTINOS[d] == tipo and d != destino and c.lower() == nova for d, c in contas().items()):
        raise Falha("Esta conta já está conectada.")
    c = configparser.RawConfigParser()
    c["nuvem"] = campos
    texto = io.StringIO()
    c.write(texto)
    prova = PASTA_CONFIG / "prova.conf"
    try:
        _gravar(prova, texto.getvalue())
        _rclone("mkdir", f"nuvem:{DESTINO}", conta=prova)
        prova.replace(arquivo_conta(destino))
    finally:
        prova.unlink(missing_ok=True)
    return destino


def conectar_mega(email, senha, destino=None):
    email = _linha(email, "E-mail")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise Falha("E-mail inválido.")
    return _conectar("mega", {"type": "mega", "user": email, "pass": _ocultar(senha, "Senha do MEGA")}, destino)


def _ocultar(senha, nome):
    if not isinstance(senha, str) or not 1 <= len(senha) <= 200 or not senha.isprintable():
        raise Falha(f"{nome} inválida.")
    # Pela entrada: a senha não aparece na lista de processos.
    return _rclone("obscure", "-", conta="/dev/null", entrada=senha).strip()


def conectar_ftp(servidor, porta, usuario, senha, seguro, destino=None):
    servidor, usuario = _linha(servidor, "Endereço", 253), _linha(usuario, "Usuário", 128)
    if not re.fullmatch(r"[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?", servidor):
        raise Falha("Endereço inválido. Informe só o IP ou o nome do servidor.")
    if type(porta) is not int or not 1 <= porta <= 65535:
        raise Falha("Porta inválida.")
    return _conectar("ftp", {"type": "ftp", "host": servidor, "port": str(porta), "user": usuario, "pass": _ocultar(senha, "Senha do FTP"),
                             "explicit_tls": "true" if seguro is True else "false"}, destino)


# ---- Google Drive: autorização por código, digitado no navegador de quem administra ----
def _google(caminho, campos):
    req = urllib.request.Request(GOOGLE + caminho, data=urllib.parse.urlencode(campos).encode())
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read(65536))
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read(65536))
        except ValueError:
            raise Falha("O Google recusou o pedido. Tente de novo.")
    except (OSError, ValueError):
        raise Falha("Sem conexão com o Google. Verifique a internet do servidor.")


def _email_google(acesso):
    """E-mail da conta autorizada, só para identificá-la na tela. Vazio se o Google não informar."""
    req = urllib.request.Request("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", headers={"Authorization": f"Bearer {acesso}"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return _linha(json.loads(r.read(65536))["user"]["emailAddress"], "E-mail")
    except (OSError, ValueError, KeyError, TypeError, Falha) as e:
        log.warning("E-mail da conta do Google não obtido: %s", e)
        return ""


def _completar_drive(destino):
    """Conta conectada sem e-mail: usa o acesso que o rclone acabou de renovar."""
    c = configparser.RawConfigParser()
    c.read(arquivo_conta(destino), encoding="utf-8")
    if not c.has_section("nuvem") or c["nuvem"].get("user") or "token" not in c["nuvem"]:
        return
    if email := _email_google(json.loads(c["nuvem"]["token"]).get("access_token")):
        c["nuvem"]["user"] = email
        texto = io.StringIO()
        c.write(texto)
        _gravar(arquivo_conta(destino), texto.getvalue())


def iniciar_drive(cliente, segredo, destino=None):
    _escolher("drive", destino)
    cliente, segredo = _linha(cliente, "ID do cliente"), _linha(segredo, "Chave secreta do cliente")
    if not re.fullmatch(r"[\w.-]+\.apps\.googleusercontent\.com", cliente):
        raise Falha("O ID do cliente deve terminar com .apps.googleusercontent.com.")
    r = _google("device/code", {"client_id": cliente, "scope": ESCOPO})
    if "device_code" not in r:
        log.error("Google device/code: %s", r.get("error"))
        raise Falha("O Google não aceitou o ID do cliente. A credencial deve ser do tipo “TVs e dispositivos de entrada limitada”.")
    _gravar(_pendente(), json.dumps({"cliente": cliente, "segredo": segredo, "codigo": r["device_code"], "destino": destino,
                                  "ate": time.time() + int(r.get("expires_in", 1800))}))
    endereco = str(r.get("verification_url", ""))
    return {"codigo": str(r["user_code"]), "endereco": endereco if endereco.startswith("https://") else "https://www.google.com/device",
            "intervalo": max(5, int(r.get("interval", 5)))}


def concluir_drive():
    """Devolve o destino ou, enquanto a pessoa não autoriza, None."""
    try:
        p = json.loads(_pendente().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise Falha("A autorização expirou. Comece de novo.")
    if time.time() > p["ate"]:
        _pendente().unlink(missing_ok=True)
        raise Falha("O código expirou. Comece de novo.")
    r = _google("token", {"client_id": p["cliente"], "client_secret": p["segredo"], "device_code": p["codigo"],
                          "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
    if r.get("error") in ("authorization_pending", "slow_down"):
        return None
    _pendente().unlink(missing_ok=True)
    if "refresh_token" not in r:
        log.error("Google token: %s", r.get("error"))
        raise Falha("A autorização foi negada no Google." if r.get("error") == "access_denied"
                    else "O Google não concluiu a autorização. Confira a chave secreta e tente de novo.")
    vence = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + int(r.get("expires_in", 3600))))
    token = {"access_token": r["access_token"], "token_type": r.get("token_type", "Bearer"), "refresh_token": r["refresh_token"], "expiry": vence}
    return _conectar("drive", {"type": "drive", "client_id": p["cliente"], "client_secret": p["segredo"], "scope": "drive.file",
                               "token": json.dumps(token), "user": _email_google(r["access_token"])}, p.get("destino"))


def desconectar(destino):
    arquivo_conta(destino).unlink(missing_ok=True)


# ---- uso ----
def listar(destino, tipo="backup"):
    """{nome: tamanho} do que há lá deste tipo (backup ou firmwares)."""
    itens = json.loads(_rclone("lsjson", "--files-only", "--no-modtime", f"nuvem:{DESTINO}", conta=arquivo_conta(destino)) or "[]")
    return {x["Name"]: x["Size"] for x in itens if (m := NOME.fullmatch(x["Name"])) and tipo in m.groups()}


def espaco(destino):
    if DESTINOS[destino] == "ftp":  # o protocolo não informa
        return {}
    try:
        r = json.loads(_rclone("about", "--json", "nuvem:", conta=arquivo_conta(destino)))
    except (Falha, ValueError):
        return {}
    return {k: r[k] for k in ("total", "used", "free") if isinstance(r.get(k), int)}


def enviar(destino, arquivo, manter):
    """Envia, confere o tamanho no destino e só então apaga as cópias que passam do limite."""
    arquivo = Path(arquivo)
    nome = NOME.fullmatch(arquivo.name)
    if not nome or not 1 <= manter <= 60:
        raise ValueError("nome ou quantidade inválida")
    _rclone("copyto", str(arquivo), f"nuvem:{DESTINO}/{arquivo.name}", "--ignore-times", conta=arquivo_conta(destino), limite_s=3 * 3600)
    time.sleep(PAUSA_S)
    la = listar(destino, nome[1] or nome[2])
    if la.get(arquivo.name) != arquivo.stat().st_size:
        raise Falha("A cópia no destino não confere com o arquivo enviado.")
    for velho in sorted(la)[:-manter]:
        time.sleep(PAUSA_S)
        log.info("Apagando de %s: %s", destino, velho)
        _rclone("deletefile", f"nuvem:{DESTINO}/{velho}", conta=arquivo_conta(destino))
    aviso = None
    if DESTINOS[destino] == "mega":
        try:
            mega.marcar(_ler(arquivo_conta(destino)), DESTINO, arquivo)
        except Exception as e:
            log.error("Impressão digital do MEGA: %s", e)
            aviso = "Cópia guardada, mas o aplicativo do MEGA pode recusar o download. Baixe pelo site."
    elif DESTINOS[destino] == "drive":
        _completar_drive(destino)
    time.sleep(PAUSA_S)
    return {"copias": min(len(la), manter), "aviso": aviso, **espaco(destino)}
