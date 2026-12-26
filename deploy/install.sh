#!/usr/bin/env bash
#
# Instalador do PWA SUPERSONIC Técnico num servidor Debian — pensado para
# rodar em PARALELO com o portal do cliente (instalado pelo instalador
# daquele projeto): usa outro diretório
# (/opt/supersonic-tecnico), outro vhost (tecnico.provedorsupersonic.com.br em vez de
# cliente.provedorsupersonic.com.br), outro backend próprio (nada de systemd/porta
# compartilhada com o app cliente, que nem tem backend próprio) e NUNCA
# mexe em site/vhost/serviço já existente no servidor.
#
# Diferença chave em relação ao instalador do app cliente: lá é só site
# estático fazendo reverse proxy DIRETO para o Controllr. Aqui tem duas
# partes: o build estático do frontend (Vite) E um processo Python
# (FastAPI/uvicorn) que fica rodando o tempo todo como serviço systemd —
# o Nginx/Apache faz proxy de /api/* para esse processo LOCAL
# (127.0.0.1:$BACKEND_PORT), não para o Controllr direto.
#
# Uso:
#   sudo bash install.sh
#
# Rodar de novo (mesmo servidor) atualiza tudo: git pull, reinstala
# dependências Python/Node, rebuilda o frontend, reinicia o serviço do
# backend e republica o build — sem reemitir certificado nem reconfigurar
# o que já está pronto. Domínio e porta escolhidos na primeira vez ficam
# salvos em /opt/supersonic-tecnico/config/install.conf — só aparecem como sugestão
# (Enter aceita), não precisa redigitar toda vez.

set -euo pipefail

# O script se atualiza com "git pull" (passo 2b) e recomeça se o próprio instalador mudou. O bash lê o
# arquivo aos poucos, então o corpo todo fica dentro de { ... } para ser lido inteiro antes de começar —
# senão a versão nova poderia ser executada pela metade, a partir da posição em que a antiga estava.
{

# --------------------------------------------------------------------------
# Configuração fixa
# --------------------------------------------------------------------------
REPO_URL="${REPO_URL:-https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC.git}"
CONTROLLR_URL="${CONTROLLR_URL:-https://controllr.provedorsupersonic.com.br:8443}"
# Chave da Geolocation API do ipify (geo.ipify.org), usada pela ferramenta
# "Meu IP". Repositório público: a chave não fica aqui. Instalação nova:
# rode com IPIFY_API_KEY=... no ambiente ou preencha depois em $ENV_FILE
# (sem ela só o "Meu IP" fica indisponível). Servidor já instalado mantém
# a chave que já está no arquivo de ambiente.
IPIFY_API_KEY="${IPIFY_API_KEY:-}"
INSTALL_DIR="/opt/supersonic-tecnico"
ACME_WEBROOT="/var/www/certbot-acme"
SERVICE_USER="supersonic-tecnico"
SERVICE_NAME="supersonic-tecnico-api"
CONFIG_DIR="$INSTALL_DIR/config"
ENV_FILE="$CONFIG_DIR/backend.env"
# Guarda o domínio/porta escolhidos na primeira instalação, para rodar de
# novo (atualização) não pedir de novo nem arriscar "esquecer" e voltar
# para o padrão — sem isso, quem escolheu uma porta não-padrão (ex: 8517)
# teria que digitá-la de cabeça em toda atualização futura.
STATE_FILE="$CONFIG_DIR/install.conf"
# Até a 1.35 a configuração ficava em /etc/supersonic-tecnico: move para $CONFIG_DIR.
CONF_ANTIGA="/etc/supersonic-tecnico"
if [ -d "$CONF_ANTIGA" ]; then
  mkdir -p "$CONFIG_DIR"
  cp -an "$CONF_ANTIGA/." "$CONFIG_DIR/"
  [ -f "$CONFIG_DIR/backend.env" ] && sed -i "s#$CONF_ANTIGA/#$CONFIG_DIR/#g" "$CONFIG_DIR/backend.env"
  rm -rf "$CONF_ANTIGA"
fi
DEFAULT_DOMAIN="tecnico.provedorsupersonic.com.br"
DEFAULT_PORT="8000"
if [ -f "$STATE_FILE" ]; then
  # shellcheck source=/dev/null
  source "$STATE_FILE"
  DEFAULT_DOMAIN="${DOMINIO_SALVO:-$DEFAULT_DOMAIN}"
  DEFAULT_PORT="${BACKEND_PORT_SALVO:-$DEFAULT_PORT}"
fi
# jsdom (devDependency do frontend, só usado por "npm test" — nunca em
# produção) exige Node 22.22.2+/24.15+/26+; Node 24 é a LTS "Active" atual
# e evita o aviso EBADENGINE do "npm ci" no passo de build abaixo (mesmo
# critério do install.sh do app cliente).
NODE_MAJOR="24"
PYTHON_BIN="python3"
# Envio do backup ao MEGA, ao Google Drive e a FTP. O pacote do Debian é antigo demais para o MEGA.
RCLONE_VERSAO="1.76.1"
declare -A RCLONE_SHA=(
  [amd64]="4518e2fe43af85d241153f03e85e0fc16f52d89c07425fc500cfa23b8b59d108"
  [arm64]="9265560cfed1f2aad3f1db645cc807df1d635e7d0db276343f1f5d3dd94b9163"
)

# --------------------------------------------------------------------------
# Saída formatada
# --------------------------------------------------------------------------
if [ -t 1 ]; then
  C_INFO='\033[36m'; C_OK='\033[32m'; C_WARN='\033[33m'; C_ERR='\033[31m'; C_RESET='\033[0m'
else
  C_INFO=''; C_OK=''; C_WARN=''; C_ERR=''; C_RESET=''
fi
info()  { printf '%b[info]%b %s\n'  "$C_INFO" "$C_RESET" "$1"; }
ok()    { printf '%b[ok]%b %s\n'    "$C_OK"   "$C_RESET" "$1"; }
warn()  { printf '%b[atencao]%b %s\n' "$C_WARN" "$C_RESET" "$1"; }
err()   { religar_servico; printf '%b[erro]%b %s\n'  "$C_ERR"  "$C_RESET" "$1" >&2; exit 1; }
# Serviço parado para a atualização e erro no meio: sobe de novo com o código anterior (o app não fica fora do ar).
SERVICO_PARADO=0
religar_servico() {
  if [ "$SERVICO_PARADO" = 1 ]; then systemctl start "$SERVICE_NAME" 2>/dev/null || true; fi
}
trap 'err "Instalação interrompida (linha $LINENO). Nada foi desfeito — corrija o problema acima e rode o script de novo, ele retoma de onde parou."' ERR

# --------------------------------------------------------------------------
# 1. Intro
# --------------------------------------------------------------------------
cat <<'BANNER'
==========================================================================
 Instalador do PWA SUPERSONIC Técnico
==========================================================================
 Este script vai, nesta ordem:
   1. Instalar dependências (Node.js, Python 3, git, rsync, Apache OU
      Nginx, certbot) — sem tocar em nada que já esteja instalado/rodando
   2. Clonar/atualizar o projeto, criar o venv Python do backend e gerar
      o build de produção do frontend
   3. Criar um usuário de sistema dedicado e um serviço systemd para o
      backend (FastAPI/uvicorn), rodando só em 127.0.0.1 — nunca exposto
      direto à internet
   4. Publicar o frontend e configurar o servidor web com reverse proxy
      para o backend LOCAL (não para o Controllr direto)
   5. Emitir um certificado Let's Encrypt para o domínio informado e ativar
      a renovação automática

 Feito para rodar em PARALELO com o portal do cliente, se
 já estiver no mesmo servidor: usa outro diretório, outro domínio, outro
 serviço — não mexe em nenhum site/vhost/serviço já existente, só
 adiciona os arquivos referentes a este app.
==========================================================================
BANNER

# --------------------------------------------------------------------------
# 2. Pré-requisitos básicos
# --------------------------------------------------------------------------
if [ "$(id -u)" -ne 0 ]; then
  err "Rode este script como root (ex: sudo bash install.sh)."
fi

if ! command -v apt-get >/dev/null 2>&1; then
  err "Este instalador é só para Debian/Ubuntu (precisa de apt-get)."
fi

# --------------------------------------------------------------------------
# 2b. Instalador sempre na versão do repositório
# --------------------------------------------------------------------------
# O git pull do passo 5 traria um install.sh novo que só valeria na execução seguinte. Atualiza aqui e, se o
# próprio instalador mudou, recomeça com a versão nova — antes das perguntas, então a entrada segue intacta.
# INSTALADOR_REINICIADO evita recomeçar em laço.
if [ -z "${INSTALADOR_REINICIADO:-}" ] && [ -d "$INSTALL_DIR/.git" ] && command -v git >/dev/null 2>&1; then
  git_pre() { git -c safe.directory="$INSTALL_DIR" -C "$INSTALL_DIR" "$@"; }
  info "Buscando a versão mais recente do projeto..."
  [ -z "$(git_pre status --porcelain --untracked-files=no)" ] || git_pre checkout -- .
  # Rodando o arquivo do repositório (o normal), o pull troca esse arquivo: compara antes e depois.
  # Rodando uma cópia de outro lugar, compara a cópia com a do repositório.
  antes="$(git_pre hash-object deploy/install.sh 2>/dev/null || true)"
  git_pre pull --ff-only --quiet || warn "Não foi possível atualizar o projeto agora; seguindo com o instalador atual."
  depois="$(git_pre hash-object deploy/install.sh 2>/dev/null || true)"
  if [ "$antes" != "$depois" ] || ! cmp -s "$0" "$INSTALL_DIR/deploy/install.sh"; then
    info "Instalador atualizado no repositório; recomeçando com a versão nova..."
    trap - ERR
    exec env INSTALADOR_REINICIADO=1 bash "$INSTALL_DIR/deploy/install.sh" "$@"
  fi
fi

# --------------------------------------------------------------------------
# 3. Perguntas
# --------------------------------------------------------------------------
DOMAIN_REGEX='^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'

if [ -f "$STATE_FILE" ]; then
  ok "Instalação existente detectada (domínio '$DEFAULT_DOMAIN', porta '$DEFAULT_PORT') — Enter mantém, ou digite um novo valor para mudar."
fi

read -rp "Domínio deste portal (Enter para usar '$DEFAULT_DOMAIN'): " DOMINIO
DOMINIO="${DOMINIO:-$DEFAULT_DOMAIN}"
if [[ ! "$DOMINIO" =~ $DOMAIN_REGEX ]]; then
  err "Domínio inválido: '$DOMINIO' (sem http://, sem barra no fim)."
fi

read -rp "Porta local do backend (Enter para usar '$DEFAULT_PORT'): " BACKEND_PORT
BACKEND_PORT="${BACKEND_PORT:-$DEFAULT_PORT}"
if [[ ! "$BACKEND_PORT" =~ ^[0-9]+$ ]]; then
  err "Porta inválida: '$BACKEND_PORT'."
fi

# Numa atualização, o serviço já pode estar ouvindo nessa mesma porta —
# para ele ANTES de checar disponibilidade, senão a checagem abaixo
# sempre falharia achando que a porta está "ocupada por outro processo"
# quando na verdade é o nosso próprio serviço de uma instalação anterior.
if systemctl list-unit-files "$SERVICE_NAME.service" 2>/dev/null | grep -q "$SERVICE_NAME.service"; then
  info "Parando $SERVICE_NAME temporariamente para liberar a porta durante a atualização..."
  systemctl stop "$SERVICE_NAME" || true
  SERVICO_PARADO=1
fi

if ss -ltn "( sport = :$BACKEND_PORT )" 2>/dev/null | grep -q LISTEN; then
  err "A porta $BACKEND_PORT já está em uso por outro processo neste servidor. Rode de novo escolhendo outra porta."
fi

mkdir -p "$(dirname "$STATE_FILE")"
cat > "$STATE_FILE" <<EOF
DOMINIO_SALVO=$DOMINIO
BACKEND_PORT_SALVO=$BACKEND_PORT
EOF

read -rp "E-mail para avisos do Let's Encrypt (opcional, Enter para pular): " EMAIL

if getent hosts "$DOMINIO" >/dev/null 2>&1; then
  ok "$DOMINIO resolve no DNS."
else
  warn "$DOMINIO não resolveu no DNS deste servidor agora. Se o registro"
  warn "ainda não propagou, a emissão do certificado abaixo vai falhar."
  read -rp "Continuar mesmo assim? [s/N] " resposta
  [[ "${resposta,,}" == "s" ]] || err "Cancelado — ajuste o DNS e rode de novo."
fi

# Detecta automaticamente o servidor web já em uso no servidor (ex: pelo
# app cliente já instalado) em vez de perguntar e arriscar um choque —
# "rodar em paralelo" significa usar o MESMO Apache/Nginx que já está de
# pé, só com mais um vhost. Só pergunta se nenhum dos dois estiver ativo.
apache_rodando()  { command -v apache2ctl >/dev/null 2>&1 && systemctl is-active --quiet apache2; }
nginx_rodando()   { command -v nginx      >/dev/null 2>&1 && systemctl is-active --quiet nginx; }

WEBSERVER=""
if apache_rodando && nginx_rodando; then
  err "Apache e Nginx estão os dois ativos neste servidor — situação incomum, escolha manualmente rodando com WEBSERVER=apache ou WEBSERVER=nginx no ambiente antes do script."
elif apache_rodando; then
  WEBSERVER="apache"
  ok "Apache já está rodando neste servidor (provavelmente do portal do cliente) — vou usar o mesmo, só adicionando o vhost de $DOMINIO."
elif nginx_rodando; then
  WEBSERVER="nginx"
  ok "Nginx já está rodando neste servidor (provavelmente do portal do cliente) — vou usar o mesmo, só adicionando o vhost de $DOMINIO."
else
  while [ -z "$WEBSERVER" ]; do
    read -rp "Nenhum servidor web ativo ainda. Usar Apache ou Nginx? [apache/nginx] " resposta
    case "${resposta,,}" in
      apache) WEBSERVER="apache" ;;
      nginx)  WEBSERVER="nginx" ;;
      *) warn "Digite 'apache' ou 'nginx'." ;;
    esac
  done
fi

WWW_ROOT="/var/www/$DOMINIO"
PUBLISH_DIR="$WWW_ROOT/dist"
TEMPLATE_DIR="$INSTALL_DIR/deploy"

echo
info "Domínio:            $DOMINIO"
info "Backend Controllr:  $CONTROLLR_URL (fixo, ver backend/.env.example)"
info "Backend local:      127.0.0.1:$BACKEND_PORT (serviço systemd $SERVICE_NAME)"
info "Servidor web:       $WEBSERVER"
info "Build publicado em: $PUBLISH_DIR"
echo

# --------------------------------------------------------------------------
# 4. Dependências base
# --------------------------------------------------------------------------
info "Atualizando lista de pacotes..."
# Repositório de terceiros fora do ar (ex.: espelho em sincronização) não impede a atualização do app.
apt-get update -y || warn "apt-get update com erro em algum repositório; seguindo com as listas atuais."

info "Instalando dependências base (curl, git, rsync, certbot, Python 3)..."
apt-get install -y curl git rsync ca-certificates gnupg certbot python3 python3-venv python3-pip

# --------------------------------------------------------------------------
# 5. Clonar/atualizar o projeto
# --------------------------------------------------------------------------
if [ -d "$INSTALL_DIR/.git" ]; then
  info "Projeto já clonado em $INSTALL_DIR, atualizando..."
  # Esta pasta é só um artefato de deploy, nunca editada à mão — descarta
  # qualquer modificação local antes de atualizar (mesmo critério do
  # install.sh do app cliente: evita "pull --ff-only" falhar exigindo
  # intervenção manual por causa de um lockfile reescrito no servidor).
  if [ -n "$(git -C "$INSTALL_DIR" status --porcelain)" ]; then
    warn "Descartando alterações locais em $INSTALL_DIR (artefato de deploy, não deveria ter edição manual)..."
    git -C "$INSTALL_DIR" checkout -- .
  fi
  git -C "$INSTALL_DIR" pull --ff-only
else
  info "Clonando $REPO_URL em $INSTALL_DIR..."
  # $INSTALL_DIR já pode existir só com config/.
  git clone "$REPO_URL" "$INSTALL_DIR.clone"
  mkdir -p "$INSTALL_DIR"
  cp -a "$INSTALL_DIR.clone/." "$INSTALL_DIR/"
  rm -rf "$INSTALL_DIR.clone"
fi

# --------------------------------------------------------------------------
# 6. Node.js (só é usado aqui para buildar o frontend — nada de Node roda
#    em produção; quem fica de pé o tempo todo é o backend Python)
# --------------------------------------------------------------------------
instalar_node() {
  if command -v node >/dev/null 2>&1; then
    local major
    major="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
    if [ "$major" -ge 22 ] 2>/dev/null; then
      ok "Node.js $(node -v) já instalado."
      return
    fi
  fi
  info "Instalando Node.js ${NODE_MAJOR}.x (NodeSource)..."
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y nodejs
}
instalar_node

# --------------------------------------------------------------------------
# 7. Usuário de sistema dedicado para o backend (sem login, sem home de
#    verdade) — nunca roda o uvicorn como root nem reaproveita o
#    www-data do servidor web.
#    --home-dir aponta para o diretório backend/ do próprio projeto (que já
#    existe e vai ficar de propriedade deste usuário logo abaixo, ver
#    chown) em vez do padrão "/home/$SERVICE_USER" que o
#    --no-create-home NUNCA cria — sem isso, o $HOME do usuário aponta
#    para um diretório inexistente/sem permissão e "pip install" (rodado
#    como esse usuário, ver passo 8) desliga o próprio cache sozinho com
#    um warning (~/.cache/pip sem onde escrever). "usermod" cobre quem
#    já tinha o usuário criado antes dessa correção — sem ele, uma
#    atualização não corrigiria o HOME de uma instalação já feita.
# --------------------------------------------------------------------------
if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
  info "Criando usuário de sistema '$SERVICE_USER'..."
  useradd --system --no-create-home --home-dir "$INSTALL_DIR/backend" --shell /usr/sbin/nologin "$SERVICE_USER"
else
  ok "Usuário '$SERVICE_USER' já existe."
  usermod --home "$INSTALL_DIR/backend" "$SERVICE_USER" 2>/dev/null || true
fi
chown -R "$SERVICE_USER:$SERVICE_USER" "$INSTALL_DIR/backend"

# --------------------------------------------------------------------------
# 8. Backend: venv + dependências Python
# --------------------------------------------------------------------------
info "Preparando o ambiente Python do backend..."
# Depois de um upgrade do sistema (ex.: Debian 12 -> 13, Python 3.11 -> 3.13),
# o venv antigo continua apontando para /usr/bin/python3, mas as bibliotecas
# ficam em lib/python<versão antiga> e o serviço não sobe. Se não houver a
# pasta da versão atual do Python, o venv é recriado do zero.
PY_VER="$("$PYTHON_BIN" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
if [ -d "$INSTALL_DIR/backend/.venv" ] && [ ! -d "$INSTALL_DIR/backend/.venv/lib/python$PY_VER" ]; then
  warn "O venv do backend foi criado com outro Python. Recriando para o Python $PY_VER..."
  rm -rf "$INSTALL_DIR/backend/.venv"
fi
if [ ! -d "$INSTALL_DIR/backend/.venv" ]; then
  sudo -H -u "$SERVICE_USER" "$PYTHON_BIN" -m venv "$INSTALL_DIR/backend/.venv"
fi
sudo -H -u "$SERVICE_USER" "$INSTALL_DIR/backend/.venv/bin/pip" install --quiet --upgrade pip
# Tudo na versão mais nova, como o CI instala e testa (requirements só tem mínimos).
sudo -H -u "$SERVICE_USER" "$INSTALL_DIR/backend/.venv/bin/pip" install --quiet --upgrade --upgrade-strategy eager \
  -r "$INSTALL_DIR/backend/requirements.txt"
ok "Dependências Python instaladas."

# --------------------------------------------------------------------------
# 9. Arquivo de ambiente do backend — em $CONFIG_DIR (fora do git, no
#    .gitignore), para o "git pull" não apagar ajustes manuais.
# --------------------------------------------------------------------------
mkdir -p "$(dirname "$ENV_FILE")"
if [ ! -f "$ENV_FILE" ]; then
  info "Criando $ENV_FILE..."
  cat > "$ENV_FILE" <<EOF
CONTROLLR_URL=$CONTROLLR_URL
SESSION_COOKIE_MAX_AGE_SECONDS=86400
CONTROLLR_LIVENESS_CHECK_SECONDS=60
CORS_ALLOW_ORIGINS=https://$DOMINIO
IPIFY_API_KEY=$IPIFY_API_KEY
EOF
else
  ok "$ENV_FILE já existe, mantendo como está (edite manualmente se precisar mudar algo)."
fi
# Auditoria no app (Ferramentas → Auditoria): pergunta uma vez quem pode ver.
if ! grep -q "^AUDITORIA_USUARIOS=" "$ENV_FILE"; then
  echo "Usuários do Controllr que podem consultar a auditoria no app (quem reiniciou/removeu ONU, mudou Wi-Fi...),"
  echo "separados por vírgula. * ou todos = qualquer técnico. Enter = ninguém (o log continua gravado no servidor)."
  read -rp "Usuários da auditoria: " AUDITORIA_USUARIOS
  AUDITORIA_USUARIOS="$(echo "$AUDITORIA_USUARIOS" | tr -d ' ')"
  [[ "$AUDITORIA_USUARIOS" =~ ^[A-Za-z0-9._@,*-]*$ ]] || err "Usuários inválidos: '$AUDITORIA_USUARIOS'."
  echo "AUDITORIA_USUARIOS=$AUDITORIA_USUARIOS" >> "$ENV_FILE"
fi
# Coletor de OLTs (/olt/): ninguém até liberar (só vale na 1ª subida; depois, tela Permissões).
if ! grep -q "^COLETOR_USUARIOS=" "$ENV_FILE"; then
  echo "COLETOR_USUARIOS=" >> "$ENV_FILE"
fi
# Admins (vírgulas): têm todos os acessos. Vazio = ninguém abre Permissões nem Backup.
if ! grep -q "^ADMIN_USUARIOS=" "$ENV_FILE"; then
  echo "Administrador do app: usuário do Controllr que abre Permissões e Backup (vírgula separa mais de um)."
  read -rp "Usuário administrador (Enter = ninguém): " ADMIN_USUARIOS
  ADMIN_USUARIOS="$(echo "$ADMIN_USUARIOS" | tr -d ' ')"
  [[ "$ADMIN_USUARIOS" =~ ^[A-Za-z0-9._@,-]*$ ]] || err "Usuário inválido: '$ADMIN_USUARIOS'."
  echo "ADMIN_USUARIOS=$ADMIN_USUARIOS" >> "$ENV_FILE"
  [ -n "$ADMIN_USUARIOS" ] || warn "ADMIN_USUARIOS vazio em $ENV_FILE: ninguém abre Permissões nem Backup até preencher."
fi
# Avisos de OS nova no celular (backend/app/vigia_os.py). Chaves do Web Push:
# geradas uma vez só — trocar depois desliga os avisos de todos os celulares.
if ! grep -q "^VAPID_PRIVATE_KEY=" "$ENV_FILE"; then
  info "Gerando as chaves dos avisos de OS (Web Push)..."
  "$INSTALL_DIR/backend/.venv/bin/python" - >> "$ENV_FILE" <<'PYCHAVES'
import base64
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()
chave = ec.generate_private_key(ec.SECP256R1())
publica = chave.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
print(f"VAPID_PUBLIC_KEY={b64(publica)}")
print(f"VAPID_PRIVATE_KEY={b64(chave.private_numbers().private_value.to_bytes(32, 'big'))}")
PYCHAVES
fi
# Sessões cifradas em disco (backend/app/sessions.py): atualizar o app não
# derruba os técnicos. Gerada uma vez só — trocar obriga todos a entrar de novo.
if ! grep -q "^SESSOES_CHAVE=" "$ENV_FILE"; then
  info "Gerando a chave das sessões..."
  echo "SESSOES_CHAVE=$("$INSTALL_DIR/backend/.venv/bin/python" -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')" >> "$ENV_FILE"
fi
# Usuário de consulta do Controllr: precisa ver as OS de todos os técnicos.
# Enter = sem avisos (dá para preencher depois no $ENV_FILE).
if ! grep -q "^CONTROLLR_CONSULTA_USUARIO=" "$ENV_FILE"; then
  echo "Avisos de OS nova no celular: usuário do Controllr só para consulta, que veja as OS de todos."
  read -rp "Usuário de consulta (Enter = sem avisos): " CONSULTA_USUARIO
  CONSULTA_USUARIO="$(echo "$CONSULTA_USUARIO" | tr -d ' ')"
  [[ "$CONSULTA_USUARIO" =~ ^[A-Za-z0-9._@-]*$ ]] || err "Usuário inválido: '$CONSULTA_USUARIO'."
  CONSULTA_SENHA=""
  if [ -n "$CONSULTA_USUARIO" ]; then
    read -rsp "Senha do usuário de consulta: " CONSULTA_SENHA
    echo
  fi
  # Entre aspas para o systemd (EnvironmentFile): só \ e " precisam de escape.
  CONSULTA_SENHA="$(printf '%s' "$CONSULTA_SENHA" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  {
    echo "CONTROLLR_CONSULTA_USUARIO=$CONSULTA_USUARIO"
    echo "CONTROLLR_CONSULTA_SENHA=\"$CONSULTA_SENHA\""
    echo "AVISOS_INTERVALO_SEGUNDOS=60"
  } >> "$ENV_FILE"
  unset CONSULTA_SENHA
fi
chmod 600 "$ENV_FILE"
chown "$SERVICE_USER:$SERVICE_USER" "$ENV_FILE"
# O backend grava permissoes.json aqui (tela Permissões).
chown "$SERVICE_USER:$SERVICE_USER" "$CONFIG_DIR"
chmod 755 "$CONFIG_DIR"
# Firmwares enviados pelo admin (Ferramentas › Firmwares).
mkdir -p "$INSTALL_DIR/firmwares"
chown "$SERVICE_USER:$SERVICE_USER" "$INSTALL_DIR/firmwares"

# --------------------------------------------------------------------------
# 10. Serviço systemd do backend
# --------------------------------------------------------------------------
# Código e venv são do root: o serviço lê e executa, mas não altera. Ele grava só em config, firmwares, logs e dados.
mkdir -p "$INSTALL_DIR/backend/logs" "$INSTALL_DIR/backend/dados"
chown -R root:root "$INSTALL_DIR/backend"
chmod -R go-w "$INSTALL_DIR/backend"
chown -R "$SERVICE_USER:$SERVICE_USER" "$INSTALL_DIR/backend/logs" "$INSTALL_DIR/backend/dados"
info "Configurando o serviço systemd $SERVICE_NAME..."
cat > "/etc/systemd/system/$SERVICE_NAME.service" <<EOF
[Unit]
Description=SUPERSONIC Técnico API (FastAPI/uvicorn)
After=network.target

[Service]
Type=simple
User=$SERVICE_USER
Group=$SERVICE_USER
WorkingDirectory=$INSTALL_DIR/backend
EnvironmentFile=$ENV_FILE
ExecStart=$INSTALL_DIR/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port $BACKEND_PORT --no-server-header
Restart=on-failure
RestartSec=3

# Grava só em dados, registros, configuração e firmwares; o código fica somente leitura.
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$CONFIG_DIR $INSTALL_DIR/firmwares $INSTALL_DIR/backend/logs $INSTALL_DIR/backend/dados

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"
systemctl restart "$SERVICE_NAME"

sleep 1
if ! systemctl is-active --quiet "$SERVICE_NAME"; then
  err "O serviço $SERVICE_NAME não subiu — rode 'journalctl -u $SERVICE_NAME -n 50' para ver o erro."
fi
ok "Backend rodando em 127.0.0.1:$BACKEND_PORT (serviço $SERVICE_NAME)."

# --------------------------------------------------------------------------
# 10b. Backup diário (tela Ferramentas › Backup). Usuário próprio: o app não lê as contas dos destinos.
# --------------------------------------------------------------------------
instalar_rclone() { # a falha não impede o uso: só o envio aos destinos depende dele
  local arq tmp atual
  atual="$(dpkg-query -W -f='${Version}' rclone 2>/dev/null || true)"
  if [ -n "$atual" ] && dpkg --compare-versions "$atual" ge "$RCLONE_VERSAO"; then return 0; fi
  arq="$(dpkg --print-architecture)"
  if [ -z "${RCLONE_SHA[$arq]:-}" ]; then warn "Sem rclone para $arq: o envio do backup não vai funcionar."; return 0; fi
  tmp="$(mktemp -d)"
  if curl -fsSL "https://downloads.rclone.org/v$RCLONE_VERSAO/rclone-v$RCLONE_VERSAO-linux-$arq.deb" -o "$tmp/rclone.deb"; then
    echo "${RCLONE_SHA[$arq]}  $tmp/rclone.deb" | sha256sum -c --quiet - || err "O arquivo do rclone não confere com o esperado."
    dpkg -i "$tmp/rclone.deb" >/dev/null
    ok "rclone $RCLONE_VERSAO instalado."
  else
    warn "O rclone não foi baixado: o envio do backup não vai funcionar. Rode o instalador de novo quando houver internet."
  fi
  rm -rf "$tmp"
}
info "Configurando o backup diário..."
ENVIO_USER="$SERVICE_USER-envio"
id -u "$ENVIO_USER" >/dev/null 2>&1 \
  || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$ENVIO_USER"
install -d -o root -g root -m 755 "$INSTALL_DIR/backup"
install -d -o "$ENVIO_USER" -g "$ENVIO_USER" -m 700 "$INSTALL_DIR/backup/contas" "$INSTALL_DIR/backup/estado"
install -d -o root -g "$ENVIO_USER" -m 750 "$INSTALL_DIR/backup/gerado"
instalar_rclone
install -m 644 "$INSTALL_DIR"/deploy/sistema/supersonic-tecnico-* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --quiet --now supersonic-tecnico-backup.socket supersonic-tecnico-envio.path supersonic-tecnico-envio.timer
ok "Backup diário pronto (destinos e horários em Ferramentas > Admin > Backup)."

# --------------------------------------------------------------------------
# 11. Build do frontend
# --------------------------------------------------------------------------
info "Instalando dependências do frontend e gerando build de produção..."
# "npm ci" (não "npm install") instala exatamente o que está no
# package-lock.json commitado e nunca reescreve o arquivo.
( cd "$INSTALL_DIR/frontend" && npm ci && npm run build )
ok "Build gerado em $INSTALL_DIR/frontend/dist"

# --------------------------------------------------------------------------
# 12. Servidor web (instala só se ainda não estiver presente — ver
#     detecção automática no passo 3)
# --------------------------------------------------------------------------
if [ "$WEBSERVER" = "nginx" ]; then
  SERVICE_WEB="nginx"
  if ! dpkg -s nginx >/dev/null 2>&1; then
    info "Instalando Nginx..."
    apt-get install -y nginx
  else
    ok "Nginx já instalado."
  fi
else
  SERVICE_WEB="apache2"
  if ! dpkg -s apache2 >/dev/null 2>&1; then
    info "Instalando Apache..."
    apt-get install -y apache2
  else
    ok "Apache já instalado."
  fi
  a2enmod proxy proxy_http headers rewrite ssl >/dev/null
fi
systemctl enable --now "$SERVICE_WEB" >/dev/null

# --------------------------------------------------------------------------
# 13. Publica o build do frontend (estático — o único processo que roda o
#     tempo todo é o backend, via systemd, não o servidor web nem Node)
# --------------------------------------------------------------------------
info "Publicando o build em $PUBLISH_DIR..."
mkdir -p "$PUBLISH_DIR"
rsync -a --delete "$INSTALL_DIR/frontend/dist/" "$PUBLISH_DIR/"
chown -R www-data:www-data "$WWW_ROOT"

# --------------------------------------------------------------------------
# 14. Vhost provisório (só a porta 80, só para o desafio ACME do Let's
#     Encrypt) — não mexe em nenhum site já existente, só adiciona o
#     deste domínio.
# --------------------------------------------------------------------------
mkdir -p "$ACME_WEBROOT"

publicar_bootstrap_nginx() {
  cat > "/etc/nginx/sites-available/$DOMINIO.conf" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMINIO;

    location /.well-known/acme-challenge/ {
        root $ACME_WEBROOT;
    }

    location / {
        return 404;
    }
}
EOF
  ln -sf "/etc/nginx/sites-available/$DOMINIO.conf" "/etc/nginx/sites-enabled/$DOMINIO.conf"
  nginx -t
  systemctl reload nginx
}

publicar_bootstrap_apache() {
  cat > "/etc/apache2/sites-available/$DOMINIO.conf" <<EOF
<VirtualHost *:80>
    ServerName $DOMINIO
    DocumentRoot $ACME_WEBROOT
    <Directory $ACME_WEBROOT>
        Require all granted
    </Directory>
</VirtualHost>
EOF
  a2ensite "$DOMINIO" >/dev/null
  apache2ctl configtest
  systemctl reload apache2
}

if [ ! -f "/etc/letsencrypt/live/$DOMINIO/fullchain.pem" ]; then
  info "Preparando vhost provisório na porta 80 (necessário para validar o domínio com o Let's Encrypt)..."
  if [ "$WEBSERVER" = "nginx" ]; then publicar_bootstrap_nginx; else publicar_bootstrap_apache; fi
fi

# --------------------------------------------------------------------------
# 15. Certificado Let's Encrypt (certbot só emite — o vhost final é o
#     nosso, feito a partir do exemplo em deploy/, não o que o certbot
#     geraria sozinho com --nginx/--apache).
# --------------------------------------------------------------------------
if [ -f "/etc/letsencrypt/live/$DOMINIO/fullchain.pem" ]; then
  ok "Já existe certificado Let's Encrypt para $DOMINIO, pulando emissão."
else
  info "Emitindo certificado Let's Encrypt para $DOMINIO..."
  certbot_args=(certonly --webroot -w "$ACME_WEBROOT" -d "$DOMINIO"
    --non-interactive --agree-tos --deploy-hook "systemctl reload $SERVICE_WEB")
  if [ -n "$EMAIL" ]; then
    certbot_args+=(-m "$EMAIL" --no-eff-email)
  else
    certbot_args+=(--register-unsafely-without-email)
  fi
  certbot "${certbot_args[@]}"
  ok "Certificado emitido."
fi

systemctl enable --now certbot.timer >/dev/null 2>&1 || true

# --------------------------------------------------------------------------
# 16. Vhost final — a partir do exemplo em deploy/, com o domínio, o
#     caminho do build e a porta do backend substituídos.
# --------------------------------------------------------------------------
publicar_final_nginx() {
  sed \
    -e "s/tecnico\.provedorsupersonic\.com\.br/$DOMINIO/g" \
    -e "s#/var/www/supersonic-tecnico/dist#$PUBLISH_DIR#g" \
    -e "s/127\.0\.0\.1:8000/127.0.0.1:$BACKEND_PORT/g" \
    "$TEMPLATE_DIR/nginx.conf.example" > "/etc/nginx/sites-available/$DOMINIO.conf"
  # Nginx < 1.25.1 não conhece "http2 on;": volta para "listen ... http2".
  printf '%s\n' 1.25.1 "$(nginx -v 2>&1 | grep -oE '[0-9]+(\.[0-9]+)+')" | sort -V -C ||
    sed -i -e '/^ *http2 on;$/d' -e 's/\(listen .*443 ssl\);/\1 http2;/' "/etc/nginx/sites-available/$DOMINIO.conf"
  # Ativa o site também aqui: com certificado já existente o vhost
  # provisório (que fazia isso) é pulado, e o site ficava sem a porta 443.
  ln -sf "/etc/nginx/sites-available/$DOMINIO.conf" "/etc/nginx/sites-enabled/$DOMINIO.conf"
  nginx -t
  systemctl reload nginx
}

publicar_final_apache() {
  sed \
    -e "s/tecnico\.provedorsupersonic\.com\.br/$DOMINIO/g" \
    -e "s#/var/www/supersonic-tecnico/dist#$PUBLISH_DIR#g" \
    -e "s/127\.0\.0\.1:8000/127.0.0.1:$BACKEND_PORT/g" \
    "$TEMPLATE_DIR/apache-vhost.conf.example" > "/etc/apache2/sites-available/$DOMINIO.conf"
  # Ativa o site também aqui: com certificado já existente o vhost
  # provisório (que fazia isso) é pulado, e o site ficava sem a porta 443.
  a2ensite "$DOMINIO" >/dev/null
  apache2ctl configtest
  systemctl reload apache2
}

info "Publicando o vhost definitivo (HTTPS + reverse proxy para o backend local)..."
if [ "$WEBSERVER" = "nginx" ]; then publicar_final_nginx; else publicar_final_apache; fi

# --------------------------------------------------------------------------
# 17. Resumo
# --------------------------------------------------------------------------
echo
ok "Instalação concluída."
cat <<RESUMO

  Portal:          https://$DOMINIO
  Backend local:   127.0.0.1:$BACKEND_PORT (via reverse proxy /api/*)
  Backend real:    $CONTROLLR_URL (configurado em $ENV_FILE)
  Build em:        $PUBLISH_DIR
  Servidor web:    $WEBSERVER (compartilhado com outros sites já instalados)
  Serviço:         systemctl status $SERVICE_NAME
  Logs do backend: journalctl -u $SERVICE_NAME -f
  Certificado:     renovação automática via certbot.timer

  Reinstalação:    entre no app e importe o backup em Ferramentas > Admin > Backup

  Pra atualizar depois (novo código + rebuild), rode este mesmo script de
  novo — ele detecta o que já está feito e só refaz o que mudou (git
  pull, pip install, npm ci, npm run build, reinicia o serviço, republica
  o dist/). Não reemite certificado nem mexe no vhost do app cliente.

RESUMO

exit 0
}
