-- Projetos comerciais (clientes grandes do ano) na mesma tabela dos projetos de produtos
CREATE TYPE "AreaProjeto" AS ENUM ('PRODUTO', 'COMERCIAL');
ALTER TABLE "projeto_ano" ADD COLUMN "area" "AreaProjeto" NOT NULL DEFAULT 'PRODUTO';
ALTER TABLE "projeto_ano" ADD COLUMN "cliente_id" TEXT;
ALTER TABLE "projeto_ano" ADD COLUMN "cliente_nome" TEXT;
ALTER TABLE "projeto_ano" ADD COLUMN "ordem" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "projeto_ano" ADD CONSTRAINT "projeto_ano_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP INDEX "projeto_ano_ano_idx";
CREATE INDEX "projeto_ano_ano_area_idx" ON "projeto_ano"("ano", "area");
