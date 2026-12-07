-- Nome curto do cliente (só exibição e busca; a razão social continua casando os relatórios)
ALTER TABLE "cliente" ADD COLUMN "nome_curto" TEXT;
