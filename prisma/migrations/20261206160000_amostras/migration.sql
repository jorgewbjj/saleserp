-- CreateEnum
CREATE TYPE "public"."StatusAmostra" AS ENUM ('ENVIADA', 'EM_TESTE', 'APROVADA', 'REPROVADA', 'SEM_RETORNO');

-- CreateTable
CREATE TABLE "public"."amostra" (
    "id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "vendedor_id" TEXT,
    "produto" TEXT NOT NULL,
    "quantidade" TEXT,
    "contato" TEXT,
    "objetivo" TEXT,
    "data_envio" DATE NOT NULL,
    "cobrar_em" DATE,
    "status" "public"."StatusAmostra" NOT NULL DEFAULT 'ENVIADA',
    "resultado" TEXT,
    "retorno_em" DATE,
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "amostra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "amostra_cliente_id_idx" ON "public"."amostra"("cliente_id");

-- CreateIndex
CREATE INDEX "amostra_vendedor_id_idx" ON "public"."amostra"("vendedor_id");

-- CreateIndex
CREATE INDEX "amostra_status_cobrar_em_idx" ON "public"."amostra"("status", "cobrar_em");

-- AddForeignKey
ALTER TABLE "public"."amostra" ADD CONSTRAINT "amostra_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."amostra" ADD CONSTRAINT "amostra_vendedor_id_fkey" FOREIGN KEY ("vendedor_id") REFERENCES "public"."vendedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."amostra" ADD CONSTRAINT "amostra_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Amostras seguem a carteira do vendedor, como programação e notas
ALTER TABLE "amostra" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "amostra" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_amostra ON "amostra" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));
