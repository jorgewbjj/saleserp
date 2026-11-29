-- CreateEnum
CREATE TYPE "public"."Papel" AS ENUM ('ADMIN', 'DIRETOR', 'GERENTE', 'VENDEDOR', 'FINANCEIRO', 'FATURAMENTO');

-- CreateEnum
CREATE TYPE "public"."StatusProgramacao" AS ENUM ('PREVISTO', 'FATURADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "public"."TipoImportacao" AS ENUM ('FATURAMENTO', 'PROGRAMACAO', 'CLIENTES');

-- CreateEnum
CREATE TYPE "public"."StatusImportacao" AS ENUM ('PREVIA', 'CONFIRMADA', 'DESCARTADA');

-- CreateTable
CREATE TABLE "public"."usuario" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "senha_hash" TEXT NOT NULL,
    "papel" "public"."Papel" NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "vendedor_id" TEXT,
    "permissoes_extra" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "permissoes_removidas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."equipe" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "gerente_id" TEXT,

    CONSTRAINT "equipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."vendedor" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "equipe_id" TEXT,

    CONSTRAINT "vendedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."cliente" (
    "id" TEXT NOT NULL,
    "codigo" TEXT,
    "razao_social" TEXT NOT NULL,
    "nome_fantasia" TEXT,
    "cnpj" TEXT,
    "cidade" TEXT,
    "uf" CHAR(2),
    "vendedor_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."contato" (
    "id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "cargo" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "aniversario" DATE,

    CONSTRAINT "contato_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."produto" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "grupo" TEXT,
    "unidade" TEXT,
    "preco" DECIMAL(14,4),
    "custo" DECIMAL(14,4),
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "produto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."nota_fiscal" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "serie" TEXT NOT NULL DEFAULT '1',
    "data_emissao" DATE NOT NULL,
    "valor_total" DECIMAL(14,2) NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "vendedor_id" TEXT,
    "importacao_id" TEXT,

    CONSTRAINT "nota_fiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."programacao" (
    "id" TEXT NOT NULL,
    "data_prevista" DATE NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "status" "public"."StatusProgramacao" NOT NULL DEFAULT 'PREVISTO',
    "cliente_id" TEXT NOT NULL,
    "vendedor_id" TEXT,
    "importacao_id" TEXT,

    CONSTRAINT "programacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."meta" (
    "id" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "vendedor_id" TEXT,

    CONSTRAINT "meta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."dia_nao_util" (
    "data" DATE NOT NULL,
    "descricao" TEXT NOT NULL,

    CONSTRAINT "dia_nao_util_pkey" PRIMARY KEY ("data")
);

-- CreateTable
CREATE TABLE "public"."importacao" (
    "id" TEXT NOT NULL,
    "tipo" "public"."TipoImportacao" NOT NULL,
    "arquivo_nome" TEXT NOT NULL,
    "status" "public"."StatusImportacao" NOT NULL DEFAULT 'PREVIA',
    "linhas" INTEGER NOT NULL DEFAULT 0,
    "conteudo" JSONB NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "importacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."auditoria" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "acao" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidade_id" TEXT,
    "dados" JSONB,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuario_email_key" ON "public"."usuario"("email");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_vendedor_id_key" ON "public"."usuario"("vendedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "equipe_nome_key" ON "public"."equipe"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "vendedor_codigo_key" ON "public"."vendedor"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "cliente_codigo_key" ON "public"."cliente"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "cliente_cnpj_key" ON "public"."cliente"("cnpj");

-- CreateIndex
CREATE INDEX "cliente_vendedor_id_idx" ON "public"."cliente"("vendedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "produto_codigo_key" ON "public"."produto"("codigo");

-- CreateIndex
CREATE INDEX "nota_fiscal_data_emissao_idx" ON "public"."nota_fiscal"("data_emissao");

-- CreateIndex
CREATE INDEX "nota_fiscal_vendedor_id_idx" ON "public"."nota_fiscal"("vendedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "nota_fiscal_numero_serie_key" ON "public"."nota_fiscal"("numero", "serie");

-- CreateIndex
CREATE INDEX "programacao_data_prevista_idx" ON "public"."programacao"("data_prevista");

-- CreateIndex
CREATE INDEX "programacao_vendedor_id_idx" ON "public"."programacao"("vendedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "meta_ano_mes_vendedor_id_key" ON "public"."meta"("ano", "mes", "vendedor_id");

-- CreateIndex
CREATE INDEX "auditoria_entidade_entidade_id_idx" ON "public"."auditoria"("entidade", "entidade_id");

-- AddForeignKey
ALTER TABLE "public"."usuario" ADD CONSTRAINT "usuario_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."equipe" ADD CONSTRAINT "equipe_gerente_id_fkey" FOREIGN KEY ("gerente_id") REFERENCES "public"."usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."vendedor" ADD CONSTRAINT "vendedor_equipe_id_fkey" FOREIGN KEY ("equipe_id") REFERENCES "public"."equipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."cliente" ADD CONSTRAINT "cliente_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."contato" ADD CONSTRAINT "contato_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."nota_fiscal" ADD CONSTRAINT "nota_fiscal_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."nota_fiscal" ADD CONSTRAINT "nota_fiscal_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."nota_fiscal" ADD CONSTRAINT "nota_fiscal_importacao_id_fkey" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."programacao" ADD CONSTRAINT "programacao_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."programacao" ADD CONSTRAINT "programacao_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."programacao" ADD CONSTRAINT "programacao_importacao_id_fkey" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."meta" ADD CONSTRAINT "meta_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."importacao" ADD CONSTRAINT "importacao_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
