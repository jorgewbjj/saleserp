-- Relatório de solicitações de amostra: nº da solicitação, solicitante e validade
ALTER TABLE "amostra" ADD COLUMN "numero" TEXT;
ALTER TABLE "amostra" ADD COLUMN "solicitante" TEXT;
ALTER TABLE "amostra" ADD COLUMN "validade" DATE;
CREATE INDEX "amostra_numero_idx" ON "amostra"("numero");

-- Nomes do cliente em outros relatórios (para achar o cliente na importação)
ALTER TABLE "cliente" ADD COLUMN "apelidos" TEXT[] DEFAULT ARRAY[]::TEXT[];
