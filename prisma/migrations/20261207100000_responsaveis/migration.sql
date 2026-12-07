-- Planejamento: vários responsáveis por estratégia (antes era um só)
-- A tabela tem RLS forçado: a migração enxerga todas as linhas
SELECT set_config('app.escopo_tudo', '1', false);
ALTER TABLE "public"."estrategia" ADD COLUMN "responsaveis" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "public"."estrategia" SET "responsaveis" = ARRAY["responsavel_id"] WHERE "responsavel_id" IS NOT NULL;
-- Estratégias sem responsável recebem o vendedor da carteira do cliente
UPDATE "public"."estrategia" SET "responsaveis" = ARRAY["vendedor_id"] WHERE cardinality("responsaveis") = 0 AND "vendedor_id" IS NOT NULL;
ALTER TABLE "public"."estrategia" DROP CONSTRAINT IF EXISTS "estrategia_responsavel_id_fkey";
ALTER TABLE "public"."estrategia" DROP COLUMN "responsavel_id";
