-- Usuário excluído que tem histórico (importações, amostras, planejamento): some da tela e não entra mais,
-- mas o registro fica para manter quem fez o quê.
ALTER TABLE "public"."usuario" ADD COLUMN "excluido_em" TIMESTAMP(3);
