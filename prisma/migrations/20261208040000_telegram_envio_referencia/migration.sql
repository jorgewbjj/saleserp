ALTER TABLE "telegram_envio" ADD COLUMN "mensagem_id" BIGINT;
ALTER TABLE "telegram_envio" ADD COLUMN "referencia" TEXT;
CREATE INDEX "telegram_envio_usuario_id_mensagem_id_idx" ON "telegram_envio"("usuario_id", "mensagem_id");
CREATE INDEX "telegram_envio_referencia_idx" ON "telegram_envio"("referencia");
