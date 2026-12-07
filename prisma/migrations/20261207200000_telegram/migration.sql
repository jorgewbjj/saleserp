-- Integração com o Telegram: vínculo do chat por usuário, avisos enviados e configurações.

ALTER TABLE "usuario"
  ADD COLUMN "telegram_chat_id" BIGINT,
  ADD COLUMN "telegram_nome" TEXT,
  ADD COLUMN "telegram_vinculado_em" TIMESTAMP(3),
  ADD COLUMN "telegram_codigo" TEXT,
  ADD COLUMN "telegram_codigo_expira" TIMESTAMP(3),
  ADD COLUMN "telegram_avisos_desligados" TEXT[] DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "usuario_telegram_chat_id_key" ON "usuario"("telegram_chat_id");
CREATE UNIQUE INDEX "usuario_telegram_codigo_key" ON "usuario"("telegram_codigo");

-- Programados que já existem contam como avisados (não dispara aviso do passado)
ALTER TABLE "programacao" ADD COLUMN "avisado_telegram" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "programacao" ALTER COLUMN "avisado_telegram" SET DEFAULT false;

CREATE TABLE "telegram_envio" (
  "id" TEXT NOT NULL,
  "usuario_id" TEXT,
  "tipo" TEXT NOT NULL,
  "texto" TEXT NOT NULL,
  "ok" BOOLEAN NOT NULL,
  "erro" TEXT,
  "chave" TEXT,
  "enviado_por_id" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telegram_envio_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "telegram_envio_chave_key" ON "telegram_envio"("chave");
CREATE INDEX "telegram_envio_tipo_criado_em_idx" ON "telegram_envio"("tipo", "criado_em");
ALTER TABLE "telegram_envio" ADD CONSTRAINT "telegram_envio_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "telegram_envio" ADD CONSTRAINT "telegram_envio_enviado_por_id_fkey" FOREIGN KEY ("enviado_por_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "configuracao" (
  "chave" TEXT NOT NULL,
  "valor" JSONB NOT NULL,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "configuracao_pkey" PRIMARY KEY ("chave")
);
