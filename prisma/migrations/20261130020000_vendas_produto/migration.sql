-- AlterEnum
ALTER TYPE "public"."TipoImportacao" ADD VALUE 'VENDAS_PRODUTO';

-- AlterTable
ALTER TABLE "public"."cliente" ADD COLUMN     "indice_relatorio" DECIMAL(10,4),
ADD COLUMN     "prazo" TEXT,
ADD COLUMN     "prazo_medio" INTEGER;

-- CreateTable
CREATE TABLE "public"."venda_mensal" (
    "id" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "vendedor_id" TEXT,
    "representante" TEXT NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "quantidade" DECIMAL(14,3) NOT NULL,
    "importacao_id" TEXT,

    CONSTRAINT "venda_mensal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."preco_cliente" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "vendedor_id" TEXT,
    "preco_atual" DECIMAL(14,4),
    "preco_atual_extra" DECIMAL(14,4),
    "mlr" DECIMAL(8,2),
    "preco_minimo" DECIMAL(14,4),
    "preco_minimo_extra" DECIMAL(14,4),
    "preco_ideal" DECIMAL(14,4),
    "preco_ideal_extra" DECIMAL(14,4),
    "frete" DECIMAL(8,2),
    "data_ref" DATE,
    "inativo" BOOLEAN NOT NULL DEFAULT false,
    "importacao_id" TEXT,

    CONSTRAINT "preco_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."total_relatorio" (
    "data" DATE NOT NULL,
    "representante" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "quantidade" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "total_relatorio_pkey" PRIMARY KEY ("data","representante","ano","mes")
);

-- CreateIndex
CREATE INDEX "venda_mensal_ano_mes_idx" ON "public"."venda_mensal"("ano", "mes");

-- CreateIndex
CREATE INDEX "venda_mensal_vendedor_id_idx" ON "public"."venda_mensal"("vendedor_id");

-- CreateIndex
CREATE INDEX "venda_mensal_produto_id_idx" ON "public"."venda_mensal"("produto_id");

-- CreateIndex
CREATE UNIQUE INDEX "venda_mensal_ano_mes_cliente_id_produto_id_representante_key" ON "public"."venda_mensal"("ano", "mes", "cliente_id", "produto_id", "representante");

-- CreateIndex
CREATE INDEX "preco_cliente_cliente_id_produto_id_idx" ON "public"."preco_cliente"("cliente_id", "produto_id");

-- CreateIndex
CREATE INDEX "preco_cliente_vendedor_id_idx" ON "public"."preco_cliente"("vendedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "preco_cliente_data_cliente_id_produto_id_key" ON "public"."preco_cliente"("data", "cliente_id", "produto_id");

-- AddForeignKey
ALTER TABLE "public"."venda_mensal" ADD CONSTRAINT "venda_mensal_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."venda_mensal" ADD CONSTRAINT "venda_mensal_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "public"."produto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."venda_mensal" ADD CONSTRAINT "venda_mensal_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."venda_mensal" ADD CONSTRAINT "venda_mensal_importacao_id_fkey" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."preco_cliente" ADD CONSTRAINT "preco_cliente_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."preco_cliente" ADD CONSTRAINT "preco_cliente_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "public"."produto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."preco_cliente" ADD CONSTRAINT "preco_cliente_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."preco_cliente" ADD CONSTRAINT "preco_cliente_importacao_id_fkey" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RLS: vendas e preços seguem a carteira (vendedor vê só os próprios clientes)
ALTER TABLE "venda_mensal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "venda_mensal" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_venda_mensal ON "venda_mensal" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));

ALTER TABLE "preco_cliente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "preco_cliente" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_preco_cliente ON "preco_cliente" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));

-- Totais da empresa: só quem vê tudo
ALTER TABLE "total_relatorio" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "total_relatorio" FORCE ROW LEVEL SECURITY;
CREATE POLICY empresa_total_relatorio ON "total_relatorio" USING (coalesce(current_setting('app.escopo_tudo', true), '') = '1') WITH CHECK (coalesce(current_setting('app.escopo_tudo', true), '') = '1');
