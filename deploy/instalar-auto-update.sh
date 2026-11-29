#!/usr/bin/env bash
# Instala a atualização automática (roda uma vez). Uso: bash ~/saleserp/deploy/instalar-auto-update.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
USUARIO="$(whoami)"
cd "$DIR"

# Reaproveita o .env da instalação antiga (mesmas senhas = mesmo banco, nada se perde)
if [ ! -f .env ] && [ -f "$HOME/hanier-erp/.env" ]; then
  cp "$HOME/hanier-erp/.env" .env && chmod 600 .env
  echo "• .env copiado de ~/hanier-erp"
fi
[ -f .env ] || { echo "Falta o arquivo .env em $DIR"; exit 1; }
chmod +x deploy/atualizar.sh

sudo tee /etc/systemd/system/saleserp-update.service > /dev/null <<UNIT
[Unit]
Description=Atualiza o Hanier ERP a partir do GitHub
After=docker.service network-online.target

[Service]
Type=oneshot
User=$USUARIO
WorkingDirectory=$DIR
ExecStart=$DIR/deploy/atualizar.sh
UNIT

sudo tee /etc/systemd/system/saleserp-update.timer > /dev/null <<UNIT
[Unit]
Description=Verifica atualizações do Hanier ERP a cada 5 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now saleserp-update.timer

# Primeira subida a partir do GitHub (usa o mesmo banco de antes)
deploy/atualizar.sh --forcar
echo
tail -n 5 "$HOME/saleserp-deploy.log"
echo
echo "Pronto. O ERP agora se atualiza sozinho a cada 5 minutos quando houver versão nova."
echo "Ver o histórico: tail -n 30 ~/saleserp-deploy.log"
