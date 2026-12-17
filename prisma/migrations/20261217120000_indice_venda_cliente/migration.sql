-- Página do cliente busca todas as vendas de um cliente: sem este índice o banco lia a tabela inteira.
CREATE INDEX IF NOT EXISTS "venda_mensal_cliente_id_idx" ON "venda_mensal"("cliente_id");
