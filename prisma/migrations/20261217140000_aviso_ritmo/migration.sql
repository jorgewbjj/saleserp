-- Avisos de "produto fora do ritmo de compra" já mandados pelo Telegram: cada falta sai uma vez por pessoa.
CREATE TABLE "aviso_ritmo" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "aviso_ritmo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "aviso_ritmo_usuario_id_chave_key" ON "aviso_ritmo"("usuario_id", "chave");
ALTER TABLE "aviso_ritmo" ADD CONSTRAINT "aviso_ritmo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ritmo de compra informado/confirmado pelo vendedor (vale mais que o detectado pelo histórico)
CREATE TYPE "TipoRitmoManual" AS ENUM ('CICLO', 'SAZONAL', 'SEM_AVISO');
CREATE TABLE "ritmo_manual" (
    "id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "tipo" "TipoRitmoManual" NOT NULL,
    "ciclo" INTEGER,
    "meses" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "origem" TEXT NOT NULL,
    "observacao" TEXT,
    "usuario_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ritmo_manual_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ritmo_manual_cliente_id_produto_id_key" ON "ritmo_manual"("cliente_id", "produto_id");
ALTER TABLE "ritmo_manual" ADD CONSTRAINT "ritmo_manual_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "cliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ritmo_manual" ADD CONSTRAINT "ritmo_manual_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ritmo_manual" ADD CONSTRAINT "ritmo_manual_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
