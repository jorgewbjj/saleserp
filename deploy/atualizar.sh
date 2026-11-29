#!/usr/bin/env bash
# Atualização automática do Hanier ERP no VPS.
# Roda a cada 5 minutos (systemd timer). Se houver versão nova na branch main:
#   1) faz backup do banco, 2) baixa o código, 3) reconstrói e sobe, 4) registra no log.
# Se nada mudou, não faz nada. O .env e o banco nunca são apagados.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH="${BRANCH:-main}"
LOG="$HOME/saleserp-deploy.log"
BACKUPS="$HOME/backups-erp"
cd "$DIR"

exec 9>"/tmp/saleserp-deploy.lock"
flock -n 9 || exit 0   # já tem uma atualização rodando

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }
APP_PORT="$(grep -E '^APP_PORT=' .env 2>/dev/null | cut -d= -f2 || true)"

git fetch --quiet origin "$BRANCH"
ATUAL="$(git rev-parse HEAD)"
NOVO="$(git rev-parse "origin/$BRANCH")"
[ "$ATUAL" = "$NOVO" ] && [ "${1:-}" != "--forcar" ] && exit 0

log "Nova versão: ${ATUAL:0:7} -> ${NOVO:0:7}"

# 1) Backup do banco (mantém os 20 mais recentes)
mkdir -p "$BACKUPS"
if docker compose ps --status running db 2>/dev/null | grep -q db; then
  ARQ="$BACKUPS/hanier_erp-$(date +%F-%H%M).sql.gz"
  docker compose exec -T db pg_dump -U postgres hanier_erp | gzip > "$ARQ"
  log "Backup: $ARQ"
  ls -1t "$BACKUPS"/*.sql.gz 2>/dev/null | tail -n +21 | xargs -r rm -f
fi

# 2) Código novo (o .env não é versionado, então fica intacto)
git reset --hard --quiet "origin/$BRANCH"

# 3) Reconstrói e sobe (as migrações do banco rodam sozinhas ao iniciar)
if docker compose up -d --build >> "$LOG" 2>&1; then
  sleep 10
  if curl -fsS -o /dev/null "http://127.0.0.1:${APP_PORT:-3080}/login"; then
    log "OK: versão ${NOVO:0:7} no ar."
  else
    log "ATENÇÃO: subiu, mas o site não respondeu. Veja: docker compose logs --tail 50 app"
  fi
else
  log "ERRO no build da versão ${NOVO:0:7}. Voltando para ${ATUAL:0:7}."
  git reset --hard --quiet "$ATUAL"
  docker compose up -d --build >> "$LOG" 2>&1 || true
fi
