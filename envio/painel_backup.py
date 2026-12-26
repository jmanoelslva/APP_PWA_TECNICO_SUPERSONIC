"""Atende a tela Backup: um pedido JSON pela entrada, uma resposta pela saída.

O systemd abre uma execução por conexão no soquete, que só o backend do app alcança. Assim, o app não guarda nem lê as
contas das nuvens: ele só entrega o que a pessoa digitou. Autorização e auditoria são feitas pelo app.
"""
import datetime as dt
import json
import logging
import sys

import envia_backup as envio
import nuvem

LIMITE = 16_384
log = logging.getLogger("painel")


def estado(_=None):
    e = envio.ler_estado()
    return {"ajustes": envio.ler_ajustes(), "contas": nuvem.contas(), "pedido": envio.PEDIDO.exists(),
            "andamento": envio.em_andamento(e, dt.datetime.now()), "destinos": e["destinos"], "bytes": e.get("bytes")}


def ajustes(d):
    """Horário e cópias de um destino."""
    atual, destino = envio.ler_ajustes(), d.get("destino")
    if destino not in atual:
        raise nuvem.Falha("Destino desconhecido.")
    atual[destino] = {k: d.get(k) for k in atual[destino]}
    envio.gravar_json(envio.AJUSTES, envio.validar_ajustes(atual))


def agora(_):
    if not envio.CHAVE_APP.exists():
        raise nuvem.Falha("Defina primeiro a senha de backup.")
    # O systemd observa este arquivo e inicia o backup.
    envio.PEDIDO.write_text("1")


def _esquecer(destino):
    """O último envio registrado é o da conta anterior."""
    envio.gravar_estado(destino, **dict.fromkeys(("agendado", "tentativas", "quando", "erro", "copias", "aviso", "firmwares", "total", "used", "free")))


def _conectada(destino):
    _esquecer(destino)
    return {"destino": destino}


def mega(d):
    return _conectada(nuvem.conectar_mega(d.get("email"), d.get("senha"), d.get("destino")))


def ftp(d):
    return _conectada(nuvem.conectar_ftp(d.get("servidor"), d.get("porta"), d.get("usuario"), d.get("senha"), d.get("seguro"), d.get("destino")))


def drive_iniciar(d):
    return nuvem.iniciar_drive(d.get("cliente"), d.get("segredo"), d.get("destino"))


def drive_concluir(_):
    destino = nuvem.concluir_drive()
    return {"conectado": True, **_conectada(destino)} if destino else {"conectado": False}


def testar(d):
    if d.get("destino") not in nuvem.contas():
        raise nuvem.Falha("Esta conta não está conectada.")
    return {"copias": len(nuvem.listar(d["destino"]))}


def desconectar(d):
    nuvem.desconectar(d.get("destino"))
    _esquecer(d["destino"])


ACOES = {f.__name__: f for f in (estado, ajustes, agora, mega, ftp, drive_iniciar, drive_concluir, testar, desconectar)}


def _com_trava(acao, d):
    import fcntl

    with open(nuvem.PASTA_CONFIG / "trava", "w") as trava:
        try:
            fcntl.flock(trava, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return {"erro": "Outra alteração está em andamento. Aguarde e tente de novo."}
        return acao(d) or {"ok": True}


def atender(texto):
    try:
        d = json.loads(texto)
        acao = ACOES[d["acao"]]
    except (ValueError, KeyError, TypeError):
        return {"erro": "Pedido inválido."}
    try:
        return estado() if acao is estado else _com_trava(acao, d)
    except nuvem.Falha as e:
        return {"erro": str(e)}
    except Exception:
        log.exception("Falha em %s", d["acao"])
        return {"erro": "Falha interna. Veja o registro do serviço supersonic-tecnico-backup."}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s", stream=sys.stderr)
    resposta = atender(sys.stdin.buffer.readline(LIMITE))
    sys.stdout.buffer.write(json.dumps(resposta, ensure_ascii=False).encode() + b"\n")
    sys.stdout.flush()
