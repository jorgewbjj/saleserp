-- CreateEnum
CREATE TYPE "public"."TipoPessoa" AS ENUM ('VENDEDOR', 'TECNICO');

-- AlterTable
ALTER TABLE "public"."vendedor" ADD COLUMN     "ordem" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tipo" "public"."TipoPessoa" NOT NULL DEFAULT 'VENDEDOR';

-- CreateTable
CREATE TABLE "public"."agenda_visita" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "pessoa_id" TEXT NOT NULL,
    "cliente_id" TEXT,
    "descricao" TEXT NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agenda_visita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."cotacao_dolar" (
    "data" DATE NOT NULL,
    "valor" DECIMAL(10,4) NOT NULL,

    CONSTRAINT "cotacao_dolar_pkey" PRIMARY KEY ("data")
);

-- CreateIndex
CREATE INDEX "agenda_visita_data_idx" ON "public"."agenda_visita"("data");

-- CreateIndex
CREATE INDEX "agenda_visita_pessoa_id_data_idx" ON "public"."agenda_visita"("pessoa_id", "data");

-- AddForeignKey
ALTER TABLE "public"."agenda_visita" ADD CONSTRAINT "agenda_visita_pessoa_id_fkey" FOREIGN KEY ("pessoa_id") REFERENCES "public"."vendedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."agenda_visita" ADD CONSTRAINT "agenda_visita_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RLS: cada pessoa da agenda segue o mesmo escopo de carteira (vendedor vê/edita só a própria linha)
ALTER TABLE "agenda_visita" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agenda_visita" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_agenda ON "agenda_visita" USING (app_pode_ver_vendedor("pessoa_id")) WITH CHECK (app_pode_ver_vendedor("pessoa_id"));
