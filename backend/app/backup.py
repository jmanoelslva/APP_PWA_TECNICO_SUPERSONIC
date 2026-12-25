"""Backup num arquivo só (.bkp), cifrado com a senha de backup, e a importação dele (tela Ferramentas › Backup).

Formato: cabeçalho (marca, sal, conferência da senha, prefixo do nonce) e blocos AES-256-GCM numerados, com o último
marcado: byte alterado, bloco trocado de lugar ou arquivo cortado é recusado. Dentro, um tar.gz com manifesto.json.
"""
from __future__ import annotations

import contextlib
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import struct
import tarfile
import tempfile
import time
from collections.abc import Iterator
from pathlib import Path
from typing import IO, Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from . import audit, campo_db, config, permissoes, projeto_rede

MARCA = b"SPSBKP1\n"
BLOCO = 1024 * 1024
_TAG = 16
_CABECALHO = len(MARCA) + 16 + 16 + 7
SENHA_MINIMA = 10
# Margem que sempre fica livre no disco.
FOLGA_DISCO = 1024**3

# Configuração que volta do backup. Domínio, caminhos, endereço do Controllr e chave das sessões são os da instalação.
CHAVES_ENV = frozenset({
    "ADMIN_USUARIOS", "ANEXO_MAX_MB", "AUDITORIA_RETENCAO_MESES", "AUDITORIA_USUARIOS", "AVISOS_INTERVALO_SEGUNDOS",
    "COLETOR_SERVICO_TOKEN", "COLETOR_URL", "COLETOR_USUARIOS", "CONTROLLR_CONSULTA_SENHA", "CONTROLLR_CONSULTA_USUARIO",
    "CONTROLLR_LIVENESS_CHECK_SECONDS", "CONTROLLR_RENOVACAO_SEGUNDOS", "FIRMWARE_MAX_MB", "IPIFY_API_KEY",
    "LOGIN_BLOQUEIO_MINUTOS", "LOGIN_TENTATIVAS_IP", "LOGIN_TENTATIVAS_PAR", "LOGIN_TENTATIVAS_USUARIO",
    "SESSAO_INATIVIDADE_MINUTOS", "SESSION_COOKIE_MAX_AGE_SECONDS", "VAPID_CONTATO", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY",
})
# Únicos caminhos aceitos dentro do arquivo.
_ACEITOS = re.compile(
    r"^(manifesto\.json|config/(backend\.env|permissoes\.json|projeto\.kmz(\.anterior)?)"
    r"|config/historico/[A-Za-z0-9_-][A-Za-z0-9._-]*\.(json|kmz)|logs/\d{4}-\d{2}\.jsonl"
    r"|dados/(campo\.db|[A-Za-z0-9_-]+\.json)|dados/fotos/[A-Za-z0-9_-]+\.(jpg|png|webp))$"
)


class ErroBackup(ValueError):
    """Arquivo, senha ou situação que impede o backup ou a importação."""


# ------------------------------------------------------------------ senha

def _derivar(senha: str, sal: bytes) -> bytes:
    """64 bytes: 32 da chave, 16 da conferência da senha, 16 sem uso."""
    return hashlib.scrypt(senha.encode("utf-8"), salt=sal, n=2**15, r=8, p=1, maxmem=64 * 1024**2, dklen=64)


def _arquivo_chave() -> Path:
    return Path(config.CONFIG_DIR) / "backup.chave"


def ler_chave() -> tuple[bytes, bytes] | None:
    """(sal, material). Só a chave derivada fica no servidor, para o backup diário; a senha não."""
    try:
        dados = json.loads(_arquivo_chave().read_text(encoding="utf-8"))
        return bytes.fromhex(dados["sal"]), bytes.fromhex(dados["material"])
    except FileNotFoundError:
        return None


def _gravar_privado(caminho: Path, conteudo: bytes) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    parcial = caminho.with_name(caminho.name + ".parcial")
    parcial.unlink(missing_ok=True)
    with os.fdopen(os.open(parcial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
        f.write(conteudo)
    os.replace(parcial, caminho)


def definir_senha(senha: str) -> None:
    if len(senha) < SENHA_MINIMA:
        raise ErroBackup(f"Use uma senha com pelo menos {SENHA_MINIMA} caracteres.")
    sal = secrets.token_bytes(16)
    material = _derivar(senha, sal)
    _gravar_privado(_arquivo_chave(), json.dumps({"sal": sal.hex(), "material": material.hex()}).encode())


# ------------------------------------------------------------------ cifra em blocos

class _Cifrador:
    """Destino de escrita: cifra em blocos de BLOCO bytes."""

    def __init__(self, saida: IO[bytes], sal: bytes, material: bytes) -> None:
        self._saida, self._aes, self._prefixo = saida, AESGCM(material[:32]), secrets.token_bytes(7)
        self._cabecalho = MARCA + sal + material[32:48] + self._prefixo
        self._numero, self._resto = 0, bytearray()
        saida.write(self._cabecalho)

    def _bloco(self, dados: bytes, ultimo: bool) -> None:
        nonce = self._prefixo + struct.pack(">IB", self._numero, ultimo)
        self._saida.write(self._aes.encrypt(nonce, dados, self._cabecalho))
        self._numero += 1

    def write(self, dados: bytes) -> int:
        self._resto += dados
        while len(self._resto) > BLOCO:
            self._bloco(bytes(self._resto[:BLOCO]), False)
            del self._resto[:BLOCO]
        return len(dados)

    def fechar(self) -> None:
        self._bloco(bytes(self._resto), True)


class _Decifrador:
    """Origem de leitura: só entrega bloco conferido."""

    def __init__(self, entrada: IO[bytes], senha: str) -> None:
        self._cabecalho = entrada.read(_CABECALHO)
        if len(self._cabecalho) != _CABECALHO or not self._cabecalho.startswith(MARCA):
            raise ErroBackup("Este arquivo não é um backup do app.")
        sal, conferencia, self._prefixo = self._cabecalho[8:24], self._cabecalho[24:40], self._cabecalho[40:]
        material = _derivar(senha, sal)
        if not hmac.compare_digest(material[32:48], conferencia):
            raise ErroBackup("Senha de backup incorreta.")
        self._entrada, self._aes = entrada, AESGCM(material[:32])
        self._numero, self._pronto, self._fim = 0, b"", False
        self._seguinte = entrada.read(BLOCO + _TAG)

    def _proximo(self) -> None:
        atual, self._seguinte = self._seguinte, self._entrada.read(BLOCO + _TAG)
        self._fim = not self._seguinte
        nonce = self._prefixo + struct.pack(">IB", self._numero, self._fim)
        try:
            self._pronto += self._aes.decrypt(nonce, atual, self._cabecalho)
        except (InvalidTag, ValueError) as e:
            raise ErroBackup("Arquivo alterado ou incompleto. Nada foi importado.") from e
        self._numero += 1

    def read(self, tamanho: int) -> bytes:
        while len(self._pronto) < tamanho and not self._fim:
            self._proximo()
        parte, self._pronto = self._pronto[:tamanho], self._pronto[tamanho:]
        return parte

    def conferir_ate_o_fim(self) -> None:
        while not self._fim:
            self._pronto = b""
            self._proximo()


# ------------------------------------------------------------------ gerar

def pasta_trabalho() -> Path:
    pasta = Path(config.AVISOS_DADOS_DIR) / ".backup"
    pasta.mkdir(parents=True, exist_ok=True, mode=0o700)
    return pasta


def limpar_trabalho() -> None:
    """Sobras de envio ou conferência interrompidos (chamado ao subir)."""
    shutil.rmtree(Path(config.AVISOS_DADOS_DIR) / ".backup", ignore_errors=True)


def copia_anterior() -> Path:
    return Path(config.AVISOS_DADOS_DIR) / "antes-da-importacao.bkp"


def nome_arquivo() -> str:
    return f"{config.EMPRESA.lower()}-tecnico-{time.strftime('%Y-%m-%d_%H%M')}.bkp"


def _arquivos() -> Iterator[tuple[str, Path]]:
    """(caminho no backup, arquivo do servidor), menos o campo.db, que é copiado pelo SQLite."""
    projeto = Path(config.MAPA_PROJETO_PATH)
    dados = Path(config.AVISOS_DADOS_DIR)
    base = Path(config.AUDIT_LOG_PATH)
    yield "config/backend.env", Path(config.BACKEND_ENV_PATH)
    yield "config/permissoes.json", Path(config.PERMISSOES_PATH)
    yield "config/projeto.kmz", projeto
    yield "config/projeto.kmz.anterior", Path(f"{projeto}.anterior")
    for a in sorted(Path(f"{projeto}.historico").glob("*")):
        yield f"config/historico/{a.name}", a
    for a in sorted(base.parent.glob(f"{base.stem}-*.jsonl")):
        yield f"logs/{a.stem.removeprefix(base.stem + '-')}.jsonl", a
    for a in sorted(dados.glob("*.json")):
        yield f"dados/{a.name}", a
    for a in sorted((dados / "fotos").glob("*")):
        yield f"dados/fotos/{a.name}", a


def _incluir(tar: tarfile.TarFile, nome: str, origem: Path) -> None:
    try:
        with origem.open("rb") as f:
            info = tarfile.TarInfo(nome)
            situacao = os.fstat(f.fileno())
            # Tamanho de agora: registro que cresce durante a leitura não quebra o arquivo.
            info.size, info.mtime = situacao.st_size, int(situacao.st_mtime)
            tar.addfile(info, f)
    except FileNotFoundError:
        pass  # excluído durante o backup


def gerar(saida: IO[bytes], chave: tuple[bytes, bytes] | None = None) -> None:
    chave = chave or ler_chave()
    if chave is None:
        raise ErroBackup("Defina a senha de backup primeiro.")
    cifrador = _Cifrador(saida, *chave)
    with tempfile.TemporaryDirectory(dir=pasta_trabalho()) as temporaria:
        banco = Path(temporaria) / "campo.db"
        # Cópia pelo próprio SQLite: íntegra mesmo com o app gravando.
        with campo_db.conexao():
            pass
        with contextlib.closing(sqlite3.connect(campo_db.caminho(), timeout=30)) as origem, \
                contextlib.closing(sqlite3.connect(banco)) as destino:
            origem.backup(destino)
        manifesto = {"empresa": config.EMPRESA, "versao": config.APP_VERSION, "criado_em": time.strftime("%Y-%m-%d %H:%M:%S")}
        arquivo = Path(temporaria) / "manifesto.json"
        arquivo.write_text(json.dumps(manifesto), encoding="utf-8")
        with tarfile.open(fileobj=cifrador, mode="w|gz", bufsize=BLOCO) as tar:  # type: ignore[call-overload]
            _incluir(tar, "manifesto.json", arquivo)
            _incluir(tar, "dados/campo.db", banco)
            for nome, origem_arquivo in _arquivos():
                if _ACEITOS.match(nome):
                    _incluir(tar, nome, origem_arquivo)
    cifrador.fechar()


def gerar_em(destino: Path, chave: tuple[bytes, bytes] | None = None) -> int:
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".parcial")
    try:
        with parcial.open("wb") as saida:
            os.chmod(parcial, 0o600)
            gerar(saida, chave)
        os.replace(parcial, destino)
    finally:
        parcial.unlink(missing_ok=True)
    return destino.stat().st_size


# ------------------------------------------------------------------ abrir e conferir

def abrir(arquivo: Path, senha: str, pasta: Path) -> dict[str, Any]:
    """Decifra e extrai em `pasta`; só fica se o arquivo inteiro conferir. Devolve o manifesto."""
    pasta.mkdir(parents=True, mode=0o700)
    try:
        with arquivo.open("rb") as entrada:
            origem = _Decifrador(entrada, senha)
            livre = shutil.disk_usage(pasta).free - FOLGA_DISCO
            with tarfile.open(fileobj=origem, mode="r|gz", bufsize=BLOCO) as tar:  # type: ignore[call-overload]
                for item in tar:
                    if not item.isreg() or not _ACEITOS.match(item.name):
                        raise ErroBackup(f"Item não reconhecido no backup: {item.name[:80]}.")
                    livre -= item.size
                    if livre < 0:
                        raise ErroBackup("Sem espaço no servidor para abrir o backup.")
                    destino = pasta / item.name
                    destino.parent.mkdir(parents=True, exist_ok=True)
                    conteudo = tar.extractfile(item)
                    assert conteudo is not None
                    with destino.open("wb") as saida:
                        shutil.copyfileobj(conteudo, saida)
            origem.conferir_ate_o_fim()
        return _ler_manifesto(pasta)
    except (tarfile.TarError, EOFError, OSError) as e:
        shutil.rmtree(pasta, ignore_errors=True)
        raise ErroBackup("Não foi possível abrir o backup. Gere outro arquivo e tente novamente.") from e
    except BaseException:
        shutil.rmtree(pasta, ignore_errors=True)
        raise


def _ler_manifesto(pasta: Path) -> dict[str, Any]:
    try:
        manifesto = json.loads((pasta / "manifesto.json").read_text(encoding="utf-8"))
        return {k: str(manifesto[k]) for k in ("empresa", "versao", "criado_em")}
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise ErroBackup("Backup sem identificação. Use um arquivo gerado pelo app.") from e


def _versao(texto: str) -> tuple[int, ...]:
    if not re.fullmatch(r"\d+(\.\d+){1,3}", texto):
        raise ErroBackup("Backup com versão não reconhecida.")
    return tuple(int(p) for p in texto.split("."))


def conferir(pasta: Path, manifesto: dict[str, Any]) -> dict[str, Any]:
    """Empresa, versão e conteúdo legível. Devolve o resumo mostrado antes de importar."""
    if manifesto["empresa"] != config.EMPRESA:
        raise ErroBackup("Este backup é de outra empresa.")
    if _versao(manifesto["versao"]) > _versao(config.APP_VERSION):
        raise ErroBackup(f"Backup da versão {manifesto['versao']}, mais nova que a instalada. Atualize o app primeiro.")
    banco = pasta / "dados/campo.db"
    try:
        with contextlib.closing(sqlite3.connect(banco)) as db:
            if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ErroBackup("O banco de campo deste backup está danificado.")
            db.execute("SELECT COUNT(*) FROM fotos")
        for a in (*(pasta / "config").glob("*.json"), *(pasta / "dados").glob("*.json")):
            json.loads(a.read_text(encoding="utf-8"))
        permissoes_lidas = pasta / "config/permissoes.json"
        tecnicos = len(json.loads(permissoes_lidas.read_text(encoding="utf-8"))["usuarios"]) if permissoes_lidas.exists() else 0
    except (sqlite3.Error, OSError, ValueError, KeyError, TypeError) as e:
        if isinstance(e, ErroBackup):
            raise
        raise ErroBackup("Há dados ilegíveis neste backup.") from e
    return {
        "versao": manifesto["versao"],
        "criado_em": manifesto["criado_em"],
        "tecnicos": tecnicos,
        "fotos": sum(1 for _ in (pasta / "dados/fotos").glob("*")),
        "projeto": (pasta / "config/projeto.kmz").exists(),
        "meses_auditoria": sum(1 for _ in (pasta / "logs").glob("*.jsonl")),
    }


# ------------------------------------------------------------------ importar

_LINHA_ENV = re.compile(r"^([A-Z][A-Z0-9_]*)=(.*)$")


def ler_env(texto: str) -> dict[str, str]:
    """Chave → valor como está na linha (com as aspas). Linha que continua na seguinte é ignorada."""
    valores = {}
    for linha in texto.split("\n"):
        achado = _LINHA_ENV.match(linha.rstrip("\r"))
        if achado and not achado[2].endswith("\\") and achado[2].isprintable():
            valores[achado[1]] = achado[2]
    return valores


def juntar_env(atual: str, do_backup: str, usuario: str) -> str:
    """Troca no arquivo atual só as CHAVES_ENV; quem importa continua admin."""
    novos = {k: v for k, v in ler_env(do_backup).items() if k in CHAVES_ENV}
    if "ADMIN_USUARIOS" in novos:
        admins = [a.strip() for a in novos["ADMIN_USUARIOS"].strip("\"'").split(",") if a.strip()]
        if usuario.strip().lower() not in {a.lower() for a in admins}:
            admins.append(usuario.strip())
        novos["ADMIN_USUARIOS"] = ",".join(admins)
    linhas = []
    for linha in atual.splitlines():
        achado = _LINHA_ENV.match(linha)
        if achado and achado[1] in novos:
            valor = novos.pop(achado[1])
            linha = f"{achado[1]}={valor}"
        linhas.append(linha)
    linhas += [f"{k}={v}" for k, v in novos.items()]
    return "\n".join(linhas) + "\n"


def juntar_auditoria(atual: str, do_backup: str) -> str:
    """Soma os registros: importar não apaga o que foi feito depois do backup."""
    linhas = dict.fromkeys(linha for linha in (do_backup + "\n" + atual).split("\n") if linha.strip())

    def quando(linha: str) -> str:
        try:
            return str(json.loads(linha).get("quando", ""))
        except (ValueError, AttributeError):
            return ""

    return "".join(f"{linha}\n" for linha in sorted(linhas, key=quando))


def _trocar(origem: Path, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".parcial")
    shutil.copyfile(origem, parcial)
    os.replace(parcial, destino)


def importar(pasta: Path, manifesto: dict[str, Any], senha: str, usuario: str) -> None:
    """Guarda o estado atual em copia_anterior() e troca os dados pelos do backup já conferido."""
    if ler_chave() is None:
        # Instalação nova: a senha do backup importado vale para os próximos.
        definir_senha(senha)
    gerar_em(copia_anterior())
    projeto = Path(config.MAPA_PROJETO_PATH)
    dados = Path(config.AVISOS_DADOS_DIR)
    base = Path(config.AUDIT_LOG_PATH)
    with campo_db._trava, permissoes._trava, projeto_rede._trava, audit._lock:
        for a in (pasta / "dados/fotos").glob("*"):
            _trocar(a, dados / "fotos" / a.name)
        for sufixo in ("-wal", "-shm", "-journal"):
            Path(f"{campo_db.caminho()}{sufixo}").unlink(missing_ok=True)
        _trocar(pasta / "dados/campo.db", campo_db.caminho())
        campo_db._prontos.clear()
        for a in (pasta / "dados").glob("*.json"):
            _trocar(a, dados / a.name)
        for a in (pasta / "config/historico").glob("*"):
            _trocar(a, Path(f"{projeto}.historico") / a.name)
        for nome, destino in (("projeto.kmz", projeto), ("projeto.kmz.anterior", Path(f"{projeto}.anterior")),
                              ("permissoes.json", Path(config.PERMISSOES_PATH))):
            if (pasta / "config" / nome).exists():
                _trocar(pasta / "config" / nome, destino)
        for a in (pasta / "logs").glob("*.jsonl"):
            destino = base.parent / f"{base.stem}-{a.name}"
            atual = destino.read_text(encoding="utf-8") if destino.exists() else ""
            _gravar_privado(destino, juntar_auditoria(atual, a.read_text(encoding="utf-8")).encode())
        env = pasta / "config/backend.env"
        if env.exists():
            destino = Path(config.BACKEND_ENV_PATH)
            atual = destino.read_text(encoding="utf-8") if destino.exists() else ""
            _gravar_privado(destino, juntar_env(atual, env.read_text(encoding="utf-8"), usuario).encode())
    permissoes.recarregar()
    anotar("importacao", {"usuario": usuario, "criado_em": manifesto["criado_em"]})


# ------------------------------------------------------------------ situação

def _arquivo_situacao() -> Path:
    return Path(config.CONFIG_DIR) / "backup.situacao.json"


def situacao() -> dict[str, Any]:
    try:
        lida = json.loads(_arquivo_situacao().read_text(encoding="utf-8"))
        return lida if isinstance(lida, dict) else {}
    except (OSError, ValueError):
        return {}


def anotar(tipo: str, dados: dict[str, Any]) -> None:
    """`tipo`: "importacao", "download" (pela tela) ou "diario" (envio ao MEGA confirmado)."""
    _gravar_privado(_arquivo_situacao(), json.dumps(
        {**situacao(), tipo: {"quando": time.strftime("%Y-%m-%d %H:%M:%S"), **dados}}, ensure_ascii=False).encode())
