"""Impressão digital dos arquivos enviados ao MEGA.

O rclone não a grava, e sem ela o aplicativo do MEGA recusa o download ("Arquivo sem impressão digital").
O cálculo é o de src/filefingerprint.cpp do SDK do MEGA; o atributo "c" é gravado pela sessão que o rclone já abriu.
"""
import base64
import ctypes
import json
import random
import struct
import time
import urllib.request
import zlib

API = "https://g.api.mega.co.nz/cs"
BLOCO, FAIXAS, POR_FAIXA = 64, 4, 32
TEMPORARIOS = (-3, -4, -6, -18)


class Recusa(Exception):
    pass


def b64(dados):
    return base64.urlsafe_b64encode(dados).rstrip(b"=").decode()


def de_b64(texto):
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def impressao(arquivo):
    """16 bytes de conferência por amostragem e a data do arquivo."""
    st = arquivo.stat()
    n = st.st_size
    with open(arquivo, "rb") as f:
        if n <= 16:
            somas = f.read().ljust(16, b"\0")
        elif n <= BLOCO * FAIXAS * POR_FAIXA:
            d = f.read()
            somas = b"".join(struct.pack(">I", zlib.crc32(d[i * n // FAIXAS:(i + 1) * n // FAIXAS])) for i in range(FAIXAS))
        else:
            somas = b""
            for i in range(FAIXAS):
                soma = 0
                for j in range(POR_FAIXA):
                    f.seek((n - BLOCO) * (i * POR_FAIXA + j) // (FAIXAS * POR_FAIXA - 1))
                    soma = zlib.crc32(f.read(BLOCO), soma)
                somas += struct.pack(">I", soma)
    data = int(st.st_mtime)
    quando = data.to_bytes((data.bit_length() + 7) // 8, "little")
    return b64(somas + bytes([len(quando)]) + quando)


def aes(chave, dados, cifrar):
    """AES-128-CBC com vetor zero e sem preenchimento, pela libcrypto do sistema."""
    if len(chave) != 16 or len(dados) % 16:
        raise Recusa("chave ou bloco de tamanho inválido")
    c = ctypes.CDLL("libcrypto.so.3")
    c.EVP_CIPHER_CTX_new.restype = c.EVP_aes_128_cbc.restype = ctypes.c_void_p
    ctx, saida, n = ctypes.c_void_p(c.EVP_CIPHER_CTX_new()), ctypes.create_string_buffer(len(dados) + 16), ctypes.c_int()
    try:
        ok = (c.EVP_CipherInit_ex(ctx, ctypes.c_void_p(c.EVP_aes_128_cbc()), None, chave, bytes(16), int(cifrar))
              and c.EVP_CIPHER_CTX_set_padding(ctx, 0) and c.EVP_CipherUpdate(ctx, saida, ctypes.byref(n), dados, len(dados)))
    finally:
        c.EVP_CIPHER_CTX_free(ctx)
    if not ok or n.value != len(dados):
        raise Recusa("falha na cifra")
    return saida.raw[:n.value]


def chave_do_no(mestra, texto):
    """'dono:chave', cifrada com a chave mestra. Arquivo tem 32 bytes; pasta, 16."""
    cifrada = de_b64(texto.split("/")[0].split(":")[-1])
    k = b"".join(aes(mestra, cifrada[i:i + 16], False) for i in range(0, len(cifrada), 16))
    return bytes(a ^ b for a, b in zip(k[:16], k[16:])) if len(k) == 32 else k


def ler_atributos(chave, texto):
    claro = aes(chave, de_b64(texto), False)
    if not claro.startswith(b"MEGA{"):
        raise Recusa("atributos ilegíveis")
    return json.loads(claro[4:].split(b"\0")[0])


def escrever_atributos(chave, atributos):
    claro = b"MEGA" + json.dumps(atributos, ensure_ascii=False, separators=(",", ":")).encode()
    return b64(aes(chave, claro + bytes(-len(claro) % 16), True))


def _pedir(sessao, comando):
    corpo = json.dumps([comando]).encode()
    for espera in (1, 2, 4, 8, 0):
        req = urllib.request.Request(f"{API}?id={random.randrange(10 ** 9)}&sid={sessao}", data=corpo, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                d = json.loads(r.read())
        except (OSError, ValueError) as e:
            # Sem a URL: ela leva a sessão.
            raise Recusa(f"sem resposta ({getattr(e, 'code', type(e).__name__)})") from None
        d = d[0] if isinstance(d, list) else d
        if d not in TEMPORARIOS or not espera:
            break
        time.sleep(espera)
    if isinstance(d, int) and d < 0:
        raise Recusa(f"erro {d}")
    return d


def _localizar(sessao, mestra, pasta, nome):
    """(identificador, chave, atributos) do arquivo na pasta de primeiro nível."""
    nos = _pedir(sessao, {"a": "f", "c": 1, "r": 1})["f"]
    raiz = next(n["h"] for n in nos if n["t"] == 2)

    def abrir(tipo, pai, procurado):
        for n in nos:
            if n["t"] == tipo and n["p"] == pai:
                try:
                    chave = chave_do_no(mestra, n["k"])
                    atributos = ler_atributos(chave, n["a"])
                except (Recusa, ValueError, KeyError):
                    continue
                if atributos.get("n") == procurado:
                    return n["h"], chave, atributos
        raise Recusa(f"{procurado} não encontrado")
    return abrir(0, abrir(1, raiz, pasta)[0], nome)


def marcar(conta, pasta, arquivo):
    """Grava a impressão digital e confere, lendo de volta."""
    try:
        sessao, mestra = conta["session_id"], base64.b64decode(conta["master_key"])
    except KeyError:
        raise Recusa("o rclone não guardou a sessão") from None
    valor = impressao(arquivo)
    ident, chave, atributos = _localizar(sessao, mestra, pasta, arquivo.name)
    if atributos.get("c") != valor:
        _pedir(sessao, {"a": "a", "n": ident, "at": escrever_atributos(chave, {**atributos, "c": valor})})
        if _localizar(sessao, mestra, pasta, arquivo.name)[2].get("c") != valor:
            raise Recusa("a impressão digital não foi gravada")
