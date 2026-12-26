"""Backup diário do app: guarda o último arquivo no servidor e o envia ao MEGA, ao Google Drive e a servidor FTP.

deploy/gerar-backup.sh gera o .bkp, já cifrado, em backup/gerado. Cada destino tem horário e quantidade de cópias próprios.
Os firmwares seguem em arquivo separado, só quando mudam.

  --devido      termina com 0 se há backup a fazer agora (usado pelo systemd)
"""
import copy
import datetime as dt
import hashlib
import json
import logging
import os
import sys
import tarfile
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
import nuvem  # noqa: E402

BASE = Path(os.environ.get("BACKUP_BASE", RAIZ / "backup"))
GERADO = BASE / "gerado"
ESTADO = BASE / "estado" / "estado.json"
PEDIDO = ESTADO.with_name("agora")
FAZER = ESTADO.with_name("fazer.json")
AJUSTES = nuvem.PASTA_CONFIG / "ajustes.json"
# Só a existência é consultada: sem a senha de backup, o app não gera o arquivo.
CHAVE_APP = Path(os.environ.get("BACKUP_CHAVE_APP", RAIZ / "config" / "backup.chave"))
FIRMWARES = Path(os.environ.get("FIRMWARES", RAIZ / "firmwares"))
PADRAO = {"servidor": {"hora": 5}, "mega": {"hora": 5, "manter": 7}, "drive": {"hora": 5, "manter": 7}, "ftp": {"hora": 5, "manter": 7}}
MANTER_FIRMWARES = 2
TENTATIVAS = 4
log = logging.getLogger("envio")


def gravar_json(arquivo, dados, modo=0o600):
    """Troca atômica: ninguém lê o arquivo pela metade."""
    tmp = arquivo.with_suffix(".tmp")
    with open(os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, modo), "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(arquivo)


def validar_ajustes(d):
    """{"servidor": {"hora"}, demais destinos: {"hora", "manter"}}"""
    v = {}
    for destino in [*PADRAO, *(x for x in d if x in nuvem.DESTINOS and x not in PADRAO)]:
        c = d.get(destino) if isinstance(d.get(destino), dict) else {}
        v[destino] = {k: c.get(k) for k in PADRAO[nuvem.DESTINOS.get(destino, destino)]}
        if any(type(x) is not int for x in v[destino].values()) or not 0 <= v[destino]["hora"] <= 23 or not 1 <= v[destino].get("manter", 1) <= 60:
            raise nuvem.Falha("Informe um horário válido e de 1 a 60 cópias.")
    return v


def ler_ajustes():
    base = copy.deepcopy(PADRAO | {d: PADRAO[nuvem.DESTINOS[d]] for d in nuvem.contas()})
    try:
        d = json.loads(AJUSTES.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return base
    return validar_ajustes({**base, **{k: v for k, v in d.items() if k in base}})


def ler_estado():
    """"destinos": {destino: agendado (dia), tentativas, quando, erro e, fora do servidor, copias, aviso, firmwares e espaço}."""
    try:
        return {"destinos": {}, **json.loads(ESTADO.read_text(encoding="utf-8"))}
    except (FileNotFoundError, ValueError):
        return {"destinos": {}}


def gravar_estado(destino=None, **campos):
    """Relê antes de gravar: a tela também altera o arquivo. Valor None apaga o campo."""
    e = ler_estado()
    alvo = e["destinos"].setdefault(destino, {}) if destino else e
    alvo.update(campos)
    for k in [k for k, v in alvo.items() if v is None]:
        del alvo[k]
    gravar_json(ESTADO, e)


def ativos():
    return ["servidor", *nuvem.contas()]


def devidos(agora, estado, ajustes, destinos):
    """Um envio por dia em cada destino, a partir do horário dele. Com falha, tenta de novo a cada hora, até o limite."""
    def devido(d):
        e = estado["destinos"].get(d, {})
        if agora.hour < ajustes[d]["hora"]:
            return False
        return e.get("agendado") != agora.date().isoformat() or bool(e.get("erro")) and e.get("tentativas", 0) < TENTATIVAS
    return [d for d in destinos if devido(d)]


def preparar(agora):
    """Decide os destinos desta rodada e os deixa em FAZER. O pedido da tela vale para todos.

    O pedido é consumido aqui: se outro chegar durante o backup, o systemd inicia de novo ao terminar.
    """
    pedido = PEDIDO.exists()
    PEDIDO.unlink(missing_ok=True)
    FAZER.unlink(missing_ok=True)
    if not CHAVE_APP.exists():
        return []
    destinos = ativos() if pedido else devidos(agora, ler_estado(), ler_ajustes(), ativos())
    if destinos:
        gravar_json(FAZER, destinos)
    return destinos


def em_andamento(estado, agora):
    """Depois do limite do serviço (5 h), o registro é de um backup interrompido, como por queda de energia."""
    inicio = estado.get("andamento")
    return bool(inicio) and agora - dt.datetime.fromisoformat(inicio) < dt.timedelta(hours=5)


def arquivo_gerado():
    """O .bkp desta rodada. "pronto" só existe se a geração terminou."""
    if not (GERADO / "pronto").exists():
        raise nuvem.Falha("O backup não foi gerado. Veja o registro do serviço supersonic-tecnico-envio.")
    return max(GERADO.glob("backup-*.bkp"))


def lista_firmwares():
    return sorted(a for a in FIRMWARES.rglob("*") if a.is_file() and not a.is_symlink() and not a.name.endswith((".parcial", ".tmp")))


def marca_firmwares():
    """Muda quando um firmware entra, sai ou é trocado. None: não há nenhum."""
    itens = [f"{a.relative_to(FIRMWARES).as_posix()} {a.stat().st_size} {a.stat().st_mtime_ns}" for a in lista_firmwares()]
    return hashlib.sha256("\n".join(itens).encode()).hexdigest() if itens else None


def enviar_firmwares(destino, pasta, agora, enviada):
    """Envia se algo mudou desde o último envio a este destino. Devolve a marca enviada."""
    marca = marca_firmwares()
    if not marca or marca == enviada:
        return enviada
    arquivo = pasta / f"firmwares-{agora:%Y-%m-%d}.tar.gz"
    if not arquivo.exists():  # o mesmo arquivo serve a todos os destinos
        with tarfile.open(arquivo, "w:gz") as tar:
            for a in lista_firmwares():
                tar.add(a, "firmwares/" + a.relative_to(FIRMWARES).as_posix(), recursive=False)
    nuvem.enviar(destino, arquivo, MANTER_FIRMWARES)
    log.info("Firmwares enviados para %s", destino)
    return marca


def _mensagem(e, padrao):
    return str(e) if isinstance(e, nuvem.Falha) else padrao


def main(agora=None):
    agora = agora or dt.datetime.now()
    hoje, ajustes, antes = agora.date().isoformat(), ler_ajustes(), ler_estado()["destinos"]
    texto = lambda: dt.datetime.now().isoformat(" ", "seconds")  # noqa: E731
    try:
        destinos = json.loads(FAZER.read_text(encoding="utf-8"))
    except FileNotFoundError:
        destinos = ativos()
    destinos = [d for d in destinos if d in ativos()]  # um deles pode ter sido desconectado agora
    FAZER.unlink(missing_ok=True)
    gravar_estado(andamento=texto())
    bem = True
    try:
        for d in destinos:
            # Feito pela tela antes do horário não dispensa o do dia.
            if agora.hour >= ajustes[d]["hora"]:
                e = antes.get(d, {})
                gravar_estado(d, agendado=hoje, tentativas=e.get("tentativas", 0) + 1 if e.get("agendado") == hoje and e.get("erro") else 1)
        try:
            arquivo = arquivo_gerado()
        except Exception as e:
            log.error("Backup não gerado: %s", e)
            for d in {"servidor", *destinos}:
                gravar_estado(d, erro=_mensagem(e, "O backup não foi gerado. Veja o registro do serviço supersonic-tecnico-envio."))
            return False
        gravar_estado(arquivo=arquivo.name, bytes=arquivo.stat().st_size)
        gravar_estado("servidor", quando=texto(), erro=None)
        with tempfile.TemporaryDirectory(prefix="firmwares-") as pasta:
            for d in destinos:
                if d == "servidor":
                    continue
                try:
                    r = nuvem.enviar(d, arquivo, ajustes[d]["manter"])
                    log.info("Enviado para %s", d)
                    gravar_estado(d, **{"aviso": None, **r}, quando=texto(), erro=None)
                except Exception as e:
                    log.error("%s: %s", d, e)
                    gravar_estado(d, erro=_mensagem(e, "O envio falhou. Veja o registro do serviço supersonic-tecnico-envio."))
                    bem = False
                    continue
                try:
                    gravar_estado(d, firmwares=enviar_firmwares(d, Path(pasta), agora, antes.get(d, {}).get("firmwares")))
                except Exception as e:
                    log.error("Firmwares, %s: %s", d, e)
                    gravar_estado(d, aviso=f"Backup enviado, mas os firmwares não. {_mensagem(e, 'Nova tentativa no próximo envio.')}")
                    bem = False
    finally:
        # Destino desconectado não pode contar como atrasado.
        restantes = {d: e for d, e in ler_estado()["destinos"].items() if d in ativos()}
        gravar_estado(andamento=None, destinos=restantes)
    return bem


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if "--devido" in sys.argv[1:]:
        sys.exit(0 if preparar(dt.datetime.now()) else 1)
    sys.exit(0 if main() else 1)
