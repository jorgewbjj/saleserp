-- Remove o conceito de equipes (times): cada pessoa é só vendedor ou técnico.
-- Gerentes passam a enxergar todas as carteiras.
ALTER TABLE "public"."vendedor" DROP CONSTRAINT IF EXISTS "vendedor_equipe_id_fkey";
ALTER TABLE "public"."vendedor" DROP COLUMN IF EXISTS "equipe_id";
DROP TABLE IF EXISTS "public"."equipe";
