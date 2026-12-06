-- Relatório de amostras na importação
ALTER TYPE "TipoImportacao" ADD VALUE IF NOT EXISTS 'AMOSTRAS';

ALTER TABLE "amostra" ADD COLUMN "importacao_id" TEXT;
ALTER TABLE "amostra" ADD CONSTRAINT "amostra_importacao_id_fkey" FOREIGN KEY ("importacao_id") REFERENCES "importacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "amostra_importacao_id_idx" ON "amostra"("importacao_id");
