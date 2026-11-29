-- Cotação do dólar automática: guarda a fonte e a hora da última atualização.
ALTER TABLE "public"."cotacao_dolar" ADD COLUMN "fonte" TEXT;
ALTER TABLE "public"."cotacao_dolar" ADD COLUMN "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
