-- Novo tipo de pessoa: Laboratório (igual ao técnico, muda só o rótulo)
ALTER TYPE "public"."TipoPessoa" ADD VALUE IF NOT EXISTS 'LABORATORIO';
