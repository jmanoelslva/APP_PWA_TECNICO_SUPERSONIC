"""Monta a nota de cada release do GitHub a partir do CHANGELOG.md.

    python tools/notas_release.py 1.6.1              # mostra a nota
    python tools/notas_release.py 1.6.1 --aplicar    # atualiza título e nota no GitHub (gh)
    python tools/notas_release.py --todas --aplicar  # todas as versões do CHANGELOG

Título: "v1.6.1 · <assunto do commit da tag>" (ou de TITULOS). As linhas do CHANGELOG são
quebradas por largura; aqui cada item vira uma linha só (no GitHub, quebra de
linha dentro do texto da release aparece como quebra mesmo).
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
REPO = "https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC"
PRODUTO = "App Técnico SUPERSONIC"
ATUALIZAR = "sudo bash /opt/supersonic-tecnico/deploy/install.sh"

# Versões cujo commit da tag não resume a versão.
TITULOS = {
    "1.52.0": "Backup no MEGA, Google Drive e FTP, material só do estoque e texto da OS",
    "1.51.0": "OTDR na rota do cabo, dois rompimentos e backup do app",
    "1.50.0": "Registros de campo, OS sem internet, estoque do técnico e Voltar no topo",
    "1.48.0": "Rede óptica, log do Controllr, suportes fechados, OS perto de mim e buscas padronizadas",
    "1.43.0": "Motivo do cliente offline, situação do cliente na OS e localização na auditoria",
    "1.42.0": "Abas da OS reorganizadas, volta à OS após CTO e ONU e dependências atualizadas",
    "1.41.0": "Conexão certa na OS, Wi-Fi como SSID | SENHA e TX da PON pelo Coletor",
    "1.40.0": "Registrar cliente na ONU com novo layout e janelas acima do teclado",
    "1.39.1": "Atalho Conexão após associar ONU ao cliente",
    "1.39.0": "Excluir CTO com permissão própria, conexão única com o Controllr e varreduras recebem 404",
    "1.38.0": "Quedas da OLT numa lista só, portas LAN, Wi-Fi do roteador com QR Code e auditoria pelo Controllr",
    "1.37.0": "Última queda lida na OLT, Ler agora pelo Coletor e causa da queda no diagnóstico",
    "1.36.0": "Permissões por perfil, OS atrasada com o tempo de atraso e interface padronizada",
    "1.35.0": "Clientes offline no mapa e cadastro do cliente sem desativados",
    "1.34.0": "Login novo, barra do atendimento, diagnóstico, cadastro de CTO e código revisado",
    "1.31.0": "Clientes Offline como diagnóstico, endereço com mapa e portas da CTO",
    "1.27.0": "Voltar como app nativo, auditoria completa e Mapa de CTOs",
    "1.22.0": "Interface de campo, Conexão em abas, Configurações e jeito de app nativo",
    "1.18.1": "App do técnico da SUPERSONIC, puxar para atualizar e anexos da OS",
    "1.20.0": "Busca geral, Conexão em abas, Configurações e interface para campo",
    "1.23.0": "Fotos obrigatórias por Tarefa, câmera no app e carimbo nas fotos",
    "1.23.1": "Número da OS no carimbo e seleção de texto só nos campos",
    "1.23.2": "Botões da OS em grade, etiquetas visíveis e sem menu ao segurar",
    "1.23.3": "Voltar como app nativo, teclado certo nos campos e tela de trás parada",
    "1.25.0": "Auditoria completa: CTO, observação, etapas da OS, liberação financeira e login",
    "1.26.0": "Mapa de CTOs com busca de cliente e portas livres",
    "1.28.0": "Clientes Offline como diagnóstico, traçado até a CTO e app padronizado",
    "1.29.0": "OS pronta para fechar, portas da CTO, quedas recentes e buscas maiores",
    "1.30.0": "Endereço em tela cheia com mapa e CEP, botões padronizados e senhas na auditoria",
    "1.30.1": "ONU certa pelo PPPoE e Antes de finalizar com atalhos direto no item",
    "1.30.2": "Mapa, pinça e listas roladas sem arrastar a janela",
    "1.31.1": "Lista de OS completa, sem limite de 100",
    "1.32.2": "OS transferida mostra as etapas já feitas e Complemento em três linhas",
    "1.33.0": "Barra do atendimento, diagnóstico da conexão, Mapa de CTOs com cadastro de CTO e potência óptica",
    "1.32.3": "Instalador recria o venv quando o Python do servidor muda",
    "1.32.1": "Nome do técnico nas mensagens ao cliente e telefones da OS em lista",
    "1.32.0": "Registrar ONU nova na OLT com template, login novo e mensagens prontas",
    "1.24.0": "Mensagem e anexo no chamado, atalhos sem texto cortado e botões sem degradê",
    "1.0.0": "Primeira versão estável",
    "1.4.0": "Sessão do Controllr pelo cookie do login e detecção de sessão encerrada",
    "1.5.0": "Motivo e data/hora da última queda da ONU",
    # Versões que juntaram outras menores (1.6.0, 1.7.0–1.7.1, 1.8.0–1.9.1,
    # 1.12.0–1.12.1, 1.13.0 e 1.14.0 deixaram de ter release própria).
    "1.6.1": "Integração com o Coletor de OLTs",
    "1.7.2": "Consulta da auditoria, limite de login e IP real",
    "1.10.0": "Minhas OS de hoje, auditoria com antes e depois e anexo seguro",
    "1.12.2": "Avisos de OS nova no celular e Minhas OS pelo técnico responsável",
    "1.13.1": "Visual mais limpo, etapa nas OS e tela de login revisada",
    "1.14.1": "Filtros na OS, WhatsApp em todos os números e certificado",
}

SECOES = {
    "Adicionado": "✨ Novidades",
    "Alterado": "🔧 Mudanças",
    "Corrigido": "🐞 Correções",
    "Removido": "🗑️ Removido",
    "Revertido": "↩️ Revertido",
    "Obsoleto": "⚠️ Obsoleto",
    "Segurança": "🔒 Segurança",
}

# O que mais o técnico precisa saber ao atualizar para a versão.
EXTRA_ATUALIZAR = {
    "1.0.0": "Primeira instalação: clone o repositório e rode `sudo bash deploy/install.sh`.",
    "1.28.0": "Esta versão muda o próprio instalador: rode o comando **duas vezes** (a primeira atualiza o código; a segunda aplica a chave das sessões e o novo serviço).",
}

# Releases unificadas: a versão mantida leva as notas das absorvidas (só a tag
# delas continua no GitHub; o CHANGELOG.md segue com todas).
GRUPOS: dict[str, list[str]] = {
    "1.18.1": ["1.18.0"],
    "1.22.0": ["1.20.0"],
    "1.27.0": ["1.26.0", "1.25.0", "1.24.0", "1.23.3", "1.23.2", "1.23.1", "1.23.0"],
    "1.31.0": ["1.30.2", "1.30.1", "1.30.0", "1.29.0", "1.28.0"],
    "1.34.0": ["1.33.0", "1.32.3", "1.32.2", "1.32.1", "1.32.0", "1.31.1"],
}
ABSORVIDAS = {v for vs in GRUPOS.values() for v in vs}

# Depois de atualizar o servidor, o PWA instalado no celular pode seguir na versão em cache.
DEPOIS = "Depois, feche e abra o app no celular (ou recarregue a página) para sair da versão em cache."


def versoes(changelog: str) -> list[tuple[str, str, str]]:
    """[(versão, data, corpo)] na ordem do arquivo (mais nova primeiro)."""
    partes = re.split(r"^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\n", changelog, flags=re.M)
    out = []
    for i in range(1, len(partes), 3):
        corpo = re.split(r"^(?:## |\[)", partes[i + 2], maxsplit=1, flags=re.M)[0]
        out.append((partes[i], partes[i + 1], corpo.strip()))
    return out


def desquebrar(texto: str) -> str:
    """Junta as linhas de continuação de cada item/parágrafo numa linha só."""
    linhas: list[str] = []
    for bruta in texto.splitlines():
        linha = bruta.rstrip()
        if not linha:
            linhas.append("")
        elif linha.startswith(("- ", "* ", "### ")) or not linhas or not linhas[-1]:
            linhas.append(linha)
        else:
            linhas[-1] += " " + linha.strip()
    return "\n".join(linhas)


def mesclar(corpos: list[str]) -> str:
    """Junta os corpos de várias versões por seção, na ordem de SECOES."""
    soltos: list[str] = []
    secoes: dict[str, list[str]] = {}
    for corpo in corpos:
        atual = None
        for linha in desquebrar(corpo).splitlines():
            if linha.startswith("### "):
                atual = linha[4:].strip()
                secoes.setdefault(atual, [])
            elif linha.strip():
                destino = secoes[atual] if atual else soltos
                if linha not in destino:
                    destino.append(linha)
    ordem = list(SECOES) + [k for k in secoes if k not in SECOES]
    partes = soltos[:]
    for k in ordem:
        if secoes.get(k):
            partes += ([""] if partes else []) + [f"### {k}", ""] + secoes[k]
    return "\n".join(partes)


def assunto(versao: str) -> str:
    if versao in TITULOS:
        return TITULOS[versao]
    try:
        s = subprocess.run(["git", "log", "-1", "--format=%s", f"v{versao}"], cwd=RAIZ,
                           capture_output=True, text=True, encoding="utf-8", check=True).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""
    s = s.strip().lstrip("﻿")
    s = re.sub(r"^Versão \S+:\s*", "", s)
    return s[:1].upper() + s[1:]


def nota(versao: str, data: str, corpo: str, anterior: str | None, desde: str | None = None) -> tuple[str, str]:
    corpo = desquebrar(corpo)
    corpo = re.sub(r"^### (.+)$", lambda m: f"### {SECOES.get(m[1].strip(), m[1].strip())}", corpo, flags=re.M)
    d = date.fromisoformat(data).strftime("%d/%m/%Y")
    cab = f"versões {desde} a {versao}" if desde else f"versão {versao}"
    partes = [f"**{PRODUTO}** · {cab} · {d}", "", corpo, "", "### 🚀 Como atualizar",
              "", "```bash", ATUALIZAR, "```"]
    partes += ["", DEPOIS]
    for v in [versao, *GRUPOS.get(versao, [])]:
        if v in EXTRA_ATUALIZAR:
            partes += ["", EXTRA_ATUALIZAR[v]]
    partes += ["", "---", ""]
    if anterior:
        partes.append(f"[Comparar com a {anterior}]({REPO}/compare/v{anterior}...v{versao}) · "
                      f"[Histórico completo]({REPO}/blob/main/CHANGELOG.md)")
    else:
        partes.append(f"[Histórico completo]({REPO}/blob/main/CHANGELOG.md)")
    titulo = f"v{versao}" + (f" · {a}" if (a := assunto(versao)) else "")
    return titulo, "\n".join(partes).strip() + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("versao", nargs="?", help="ex.: 1.6.7")
    ap.add_argument("--todas", action="store_true")
    ap.add_argument("--aplicar", action="store_true", help="grava título e nota na release do GitHub")
    args = ap.parse_args()
    if not args.versao and not args.todas:
        ap.error("informe a versão ou --todas")

    todas = versoes((RAIZ / "CHANGELOG.md").read_text(encoding="utf-8"))
    corpos = {v: c for v, _, c in todas}
    lista = [x for x in todas if x[0] not in ABSORVIDAS]
    anteriores = {v: (lista[i + 1][0] if i + 1 < len(lista) else None) for i, (v, _, _) in enumerate(lista)}
    alvo = lista if args.todas else [x for x in lista if x[0] == args.versao]
    if not alvo:
        print(f"versão {args.versao} não está no CHANGELOG.md (ou foi unificada)", file=sys.stderr)
        return 1

    for v, d, corpo in alvo:
        grupo = GRUPOS.get(v, [])
        if grupo:
            corpo = mesclar([corpo, *(corpos[g] for g in grupo)])
        anterior = anteriores[v]
        if anterior and subprocess.run(["git", "rev-parse", "-q", "--verify", f"refs/tags/v{anterior}"], cwd=RAIZ,
                                       capture_output=True).returncode != 0:
            anterior = None  # sem a tag (histórico recriado), o link de comparação quebraria
        titulo, texto = nota(v, d, corpo, anterior, grupo[-1] if grupo else None)
        if not args.aplicar:
            print(f"# {titulo}\n\n{texto}")
            continue
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".md", delete=False) as f:
            f.write(texto)
        r = subprocess.run(["gh", "release", "edit", f"v{v}", "--title", titulo, "--notes-file", f.name],
                           cwd=RAIZ, capture_output=True, text=True, encoding="utf-8")
        Path(f.name).unlink(missing_ok=True)
        print(f"v{v}: {'ok' if r.returncode == 0 else 'ERRO ' + r.stderr.strip()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
