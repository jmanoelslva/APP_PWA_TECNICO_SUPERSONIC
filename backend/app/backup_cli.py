"""Backup pelo terminal, dentro de backend/ (deploy/backup-mega.sh usa os três primeiros).

python -m app.backup_cli tem-senha              sai com 0 se há senha de backup e com 3 se não há
python -m app.backup_cli gerar                  escreve o .bkp na saída padrão
python -m app.backup_cli enviado ARQUIVO BYTES  anota o envio confirmado, para a tela Backup
python -m app.backup_cli abrir ARQUIVO.bkp PASTA_NOVA   pede a senha e extrai (restauração manual)
"""
import getpass
import os
import sys
from pathlib import Path


def _carregar_env() -> None:
    """O systemd entrega o backend.env ao serviço; aqui é lido como texto, sem passar pelo shell."""
    arquivo = Path(__file__).resolve().parents[2] / "config" / "backend.env"
    if not arquivo.exists() or not os.access(arquivo, os.R_OK):
        return
    for linha in arquivo.read_text(encoding="utf-8").splitlines():
        chave, igual, valor = linha.partition("=")
        # Só caminhos: o resto não influi no backup.
        if igual and chave.endswith(("_PATH", "_DIR")):
            os.environ.setdefault(chave, valor.strip().strip("\"'"))


def main(argumentos: list[str]) -> int:
    _carregar_env()
    from . import backup

    match argumentos:
        case ["tem-senha"]:
            return 0 if backup.ler_chave() else 3
        case ["gerar"]:
            backup.gerar(sys.stdout.buffer)
            sys.stdout.buffer.flush()
        case ["enviado", nome, tamanho]:
            backup.anotar("diario", {"arquivo": nome, "tamanho": int(tamanho)})
        case ["abrir", arquivo, pasta]:
            if Path(pasta).exists():
                print("A pasta já existe. Informe uma pasta nova.", file=sys.stderr)
                return 1
            try:
                manifesto = backup.abrir(Path(arquivo), getpass.getpass("Senha de backup: "), Path(pasta))
            except backup.ErroBackup as e:
                print(e, file=sys.stderr)
                return 1
            print(f"Backup de {manifesto['criado_em']} (versão {manifesto['versao']}) extraído em {pasta}")
        case _:
            print(__doc__, file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
