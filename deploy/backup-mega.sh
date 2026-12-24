#!/usr/bin/env bash
# Backup diário do app no MEGA (conta já aberta no MEGAcmd).
# Restaurar: baixar do MEGA e extrair em /opt/supersonic-tecnico: tar -xzpf ARQUIVO.tar.gz
set -euo pipefail
umask 077

GUARDAR=7
GUARDAR_FIRMWARES=2

avisar() { echo "$(date '+%F %T') FALHOU: o backup não foi concluído."; }
trap avisar ERR
set -E

# A última cópia fica aqui e é sobrescrita na execução seguinte.
mkdir -p /var/lib/supersonic-tecnico-backup
cd /var/lib/supersonic-tecnico-backup

no_mega() { mega-ls /SUPERSONIC_TECNICO 2>/dev/null; }

# enviar <nome> <quantos guardar> <itens do app...>
enviar() {
  local nome="$1" guardar="$2" remoto velho
  shift 2
  remoto="$nome-$(date +%Y-%m-%d_%H%M).tar.gz"
  # Sessões abertas não entram: não servem para restaurar.
  tar -C /opt/supersonic-tecnico --exclude='sessoes.*' --exclude='*.parcial' --exclude='*.tmp' -czf "$nome.tar.gz" "$@" \
    || [ $? -eq 1 ] # 1 = arquivo mudou durante a leitura (registro em uso)
  no_mega >/dev/null || mega-mkdir -p /SUPERSONIC_TECNICO
  mega-put -q "$nome.tar.gz" "/SUPERSONIC_TECNICO/$remoto"
  # Cópia antiga só sai depois de confirmar a nova.
  for _ in $(seq 60); do
    if no_mega | grep -xF "$remoto" >/dev/null; then break; fi
    sleep 5
  done
  no_mega | grep -xF "$remoto" >/dev/null
  echo "$(date '+%F %T') $remoto enviado ($(stat -c %s "$nome.tar.gz") bytes)"
  no_mega | { grep -E "^$nome-[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}\.tar\.gz$" || true; } | sort -r | tail -n "+$((guardar + 1))" \
    | while IFS= read -r velho; do mega-rm -f "/SUPERSONIC_TECNICO/$velho"; done
}

mega-whoami >/dev/null
enviar dados "$GUARDAR" config backend/logs backend/dados

# Firmwares mudam pouco e são grandes: vão só quando algo muda.
atual="$(cd /opt/supersonic-tecnico && find firmwares -type f -printf '%P %s %T@\n' | sort | sha256sum)"
if [ "$atual" != "$(cat firmwares.estado 2>/dev/null || true)" ]; then
  enviar firmwares "$GUARDAR_FIRMWARES" firmwares
  echo "$atual" > firmwares.estado
fi
