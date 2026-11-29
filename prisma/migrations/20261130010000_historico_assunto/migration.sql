-- AlterTable
ALTER TABLE "public"."agenda_visita" ADD COLUMN     "assunto" TEXT;

-- CreateTable
CREATE TABLE "public"."historico_diario" (
    "data" DATE NOT NULL,
    "meta" DECIMAL(14,2),
    "faturado" DECIMAL(14,2) NOT NULL,
    "programado" DECIMAL(14,2),
    "forecast" DECIMAL(14,2),

    CONSTRAINT "historico_diario_pkey" PRIMARY KEY ("data")
);

-- CreateTable
CREATE TABLE "public"."historico_mensal" (
    "ano" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "meta" DECIMAL(14,2),
    "faturado" DECIMAL(14,2),
    "dias_uteis" INTEGER,
    "situacao" TEXT,

    CONSTRAINT "historico_mensal_pkey" PRIMARY KEY ("ano","mes")
);

-- Totais da empresa: só quem vê tudo (diretoria, admin, financeiro)
ALTER TABLE "historico_diario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "historico_diario" FORCE ROW LEVEL SECURITY;
CREATE POLICY empresa_historico_diario ON "historico_diario" USING (coalesce(current_setting('app.escopo_tudo', true), '') = '1') WITH CHECK (coalesce(current_setting('app.escopo_tudo', true), '') = '1');
ALTER TABLE "historico_mensal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "historico_mensal" FORCE ROW LEVEL SECURITY;
CREATE POLICY empresa_historico_mensal ON "historico_mensal" USING (coalesce(current_setting('app.escopo_tudo', true), '') = '1') WITH CHECK (coalesce(current_setting('app.escopo_tudo', true), '') = '1');
