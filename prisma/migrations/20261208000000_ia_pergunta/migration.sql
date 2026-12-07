-- Perguntas livres ao Claude pelo Telegram (uso e custo estimado)
CREATE TABLE "ia_pergunta" (
  "id" TEXT NOT NULL,
  "usuario_id" TEXT,
  "pergunta" TEXT NOT NULL,
  "resposta" TEXT NOT NULL,
  "modelo" TEXT NOT NULL,
  "tokens_entrada" INTEGER NOT NULL,
  "tokens_saida" INTEGER NOT NULL,
  "voltas" INTEGER NOT NULL,
  "custo_usd" DECIMAL(10,5) NOT NULL,
  "erro" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ia_pergunta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ia_pergunta_usuario_id_criado_em_idx" ON "ia_pergunta"("usuario_id", "criado_em");
CREATE INDEX "ia_pergunta_criado_em_idx" ON "ia_pergunta"("criado_em");
ALTER TABLE "ia_pergunta" ADD CONSTRAINT "ia_pergunta_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
