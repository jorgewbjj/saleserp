-- CreateEnum
CREATE TYPE "public"."StatusEstrategia" AS ENUM ('A_FAZER', 'EM_ANDAMENTO', 'CONCLUIDA', 'PAUSADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "public"."PrioridadeEstrategia" AS ENUM ('BAIXA', 'MEDIA', 'ALTA', 'URGENTE');

-- CreateTable
CREATE TABLE "public"."estrategia" (
    "id" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "vendedor_id" TEXT,
    "titulo" TEXT NOT NULL,
    "produto" TEXT,
    "descricao" TEXT,
    "status" "public"."StatusEstrategia" NOT NULL DEFAULT 'A_FAZER',
    "prioridade" "public"."PrioridadeEstrategia" NOT NULL DEFAULT 'MEDIA',
    "responsavel_id" TEXT,
    "prazo" DATE,
    "potencial" DECIMAL(14,2),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_por" TEXT,

    CONSTRAINT "estrategia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "estrategia_ano_cliente_id_idx" ON "public"."estrategia"("ano", "cliente_id");

-- CreateIndex
CREATE INDEX "estrategia_vendedor_id_idx" ON "public"."estrategia"("vendedor_id");

-- AddForeignKey
ALTER TABLE "public"."estrategia" ADD CONSTRAINT "estrategia_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."estrategia" ADD CONSTRAINT "estrategia_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."estrategia" ADD CONSTRAINT "estrategia_responsavel_id_fkey" FOREIGN KEY ("responsavel_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."estrategia" ADD CONSTRAINT "estrategia_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Estratégias seguem a carteira do vendedor, como amostras e programação
ALTER TABLE "estrategia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "estrategia" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_estrategia ON "estrategia" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));
