-- Importação do relatório de pedidos em aberto (programado): número do pedido evita duplicar ao reimportar.
ALTER TYPE "TipoImportacao" ADD VALUE IF NOT EXISTS 'PEDIDOS_ABERTOS';

ALTER TABLE "programacao"
  ADD COLUMN "pedido" TEXT,
  ADD COLUMN "situacao" TEXT,
  ADD COLUMN "valor_com_ipi" DECIMAL(14,2);
CREATE UNIQUE INDEX "programacao_pedido_key" ON "programacao"("pedido");
