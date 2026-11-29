#!/bin/sh
# Roda só na primeira inicialização do banco.
# Cria o usuário da aplicação SEM superusuário: assim o PostgreSQL aplica o RLS (carteira por vendedor).
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE hanier_app LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE hanier_erp OWNER hanier_app;
SQL
