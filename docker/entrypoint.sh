#!/bin/sh
set -e
# Aplica as migrações pendentes (tabelas e políticas de segurança) antes de subir
npx prisma migrate deploy
exec "$@"
