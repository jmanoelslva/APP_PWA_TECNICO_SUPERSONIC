#!/usr/bin/env bash
# Backup diário do app no MEGA (conta já aberta no MEGAcmd).
# Restaurar os dados (.bkp): reinstalar com o install.sh, entrar no app e importar em Ferramentas › Backup.
# Sem o app: em /opt/supersonic-tecnico/backend, .venv/bin/python -m app.backup_cli abrir ARQUIVO.bkp PASTA_NOVA
# Firmwares (.tar.gz): extrair em /opt/supersonic-tecnico com tar -xzpf ARQUIVO.tar.gz
# Sem senha de backup definida na tela, os dados seguem em .tar.gz, sem cifra.
set -euo pipefail
umask 077

# Com uma conta conectada na tela Backup, quem envia é o serviço supersonic-tecnico-envio.
if compgen -G '/opt/supersonic-tecnico/backup/contas/rclone-*.conf' >/dev/null; then
  echo "$(date '+%F %T') envio feito pelo serviço supersonic-tecnico-envio; nada a fazer aqui"
  exit 0
fi

GUARDAR=7
GUARDAR_FIRMWARES=2

avisar() { echo "$(date '+%F %T') FALHOU: o backup não foi concluído."; }
trap avisar ERR
set -E

# A última cópia fica aqui e é sobrescrita na execução seguinte.
mkdir -p /var/lib/supersonic-tecnico-backup
cd /var/lib/supersonic-tecnico-backup

no_mega() { mega-ls /SUPERSONIC_TECNICO 2>/dev/null; }

# Roda como o usuário do serviço: o backend.env é gravável por ele e nunca passa pelo root.
app_backup() {
  (cd /opt/supersonic-tecnico/backend && runuser -u supersonic-tecnico -- .venv/bin/python -B -m app.backup_cli "$@")
}

# compactar <nome> <itens do app...>
compactar() {
  local nome="$1"
  shift
  # Sessões abertas não entram: não servem para restaurar.
  tar -C /opt/supersonic-tecnico --exclude='sessoes.*' --exclude='*.parcial' --exclude='*.tmp' --exclude='.backup' --exclude='*.bkp' -czf "$nome.tar.gz" "$@" \
    || [ $? -eq 1 ] # 1 = arquivo mudou durante a leitura (registro em uso)
}

# enviar <arquivo local> <nome> <extensão> <quantos guardar>
enviar() {
  local arquivo="$1" nome="$2" guardar="$4" remoto velho
  remoto="$nome-$(date +%Y-%m-%d_%H%M).$3"
  no_mega >/dev/null || mega-mkdir -p /SUPERSONIC_TECNICO
  mega-put -q "$arquivo" "/SUPERSONIC_TECNICO/$remoto"
  # Cópia antiga só sai depois de confirmar a nova.
  for _ in $(seq 60); do
    if no_mega | grep -xF "$remoto" >/dev/null; then break; fi
    sleep 5
  done
  no_mega | grep -xF "$remoto" >/dev/null
  tamanho="$(stat -c %s "$arquivo")"
  echo "$(date '+%F %T') $remoto enviado ($tamanho bytes)"
  no_mega | { grep -E "^$nome-[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}\.(tar\.gz|bkp)$" || true; } | sort -r | tail -n "+$((guardar + 1))" \
    | while IFS= read -r velho; do mega-rm -f "/SUPERSONIC_TECNICO/$velho"; done
}

mega-whoami >/dev/null
situacao=0
app_backup tem-senha || situacao=$?
if [ "$situacao" = 0 ]; then
  app_backup gerar > dados.bkp
  enviar dados.bkp dados bkp "$GUARDAR"
  rm -f dados.tar.gz
elif [ "$situacao" = 3 ]; then
  compactar dados config backend/logs backend/dados
  enviar dados.tar.gz dados tar.gz "$GUARDAR"
else
  # Falha ao consultar não pode virar envio sem cifra.
  false
fi
# Só informa a tela Backup: falhar aqui não invalida o envio.
app_backup enviado dados "$tamanho" || true

# Firmwares mudam pouco e são grandes: vão só quando algo muda.
atual="$(cd /opt/supersonic-tecnico && find firmwares -type f -printf '%P %s %T@\n' | sort | sha256sum)"
if [ "$atual" != "$(cat firmwares.estado 2>/dev/null || true)" ]; then
  compactar firmwares firmwares
  enviar firmwares.tar.gz firmwares tar.gz "$GUARDAR_FIRMWARES"
  echo "$atual" > firmwares.estado
fi
