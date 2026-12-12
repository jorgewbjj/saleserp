-- Grupo de clientes (mesma empresa com razões sociais diferentes): somados juntos no Planejamento e nos rankings
ALTER TABLE "cliente" ADD COLUMN "grupo" TEXT;
CREATE INDEX "cliente_grupo_idx" ON "cliente"("grupo");
