-- Projetos do ano (Planejamento > Projetos do ano): produtos a desenvolver ou estudar, da empresa toda
CREATE TYPE "TipoProjeto" AS ENUM ('PRODUTO_NOVO', 'DESENVOLVIMENTO', 'ESTUDO', 'MELHORIA', 'OUTRO');

CREATE TABLE "projeto_ano" (
    "id" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "tipo" "TipoProjeto" NOT NULL DEFAULT 'PRODUTO_NOVO',
    "produto" TEXT,
    "clientes" TEXT,
    "descricao" TEXT,
    "status" "StatusEstrategia" NOT NULL DEFAULT 'A_FAZER',
    "responsaveis" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "prazo" DATE,
    "potencial" DECIMAL(14,2),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_por" TEXT,
    CONSTRAINT "projeto_ano_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projeto_ano_ano_idx" ON "projeto_ano"("ano");
ALTER TABLE "projeto_ano" ADD CONSTRAINT "projeto_ano_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
