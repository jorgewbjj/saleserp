-- Notificações do app (Web Push): aparelhos que ativaram, por usuário.
CREATE TABLE "push_assinatura" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "aparelho" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_envio_em" TIMESTAMP(3),
    CONSTRAINT "push_assinatura_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "push_assinatura_endpoint_key" ON "push_assinatura"("endpoint");
CREATE INDEX "push_assinatura_usuario_id_idx" ON "push_assinatura"("usuario_id");
ALTER TABLE "push_assinatura" ADD CONSTRAINT "push_assinatura_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
