-- Row Level Security: o banco só devolve linhas da carteira permitida.
-- A aplicação define, dentro de cada transação:
--   app.escopo_tudo   = '1'  -> vê tudo (admin, diretor, financeiro, importações)
--   app.vendedor_ids  = 'id1,id2' -> vê só esses vendedores (vendedor, gerente)
-- Sem nenhuma configuração, nada é visível (padrão seguro).

CREATE OR REPLACE FUNCTION app_pode_ver_vendedor(vid text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.escopo_tudo', true), '') = '1'
      OR (vid IS NOT NULL AND vid = ANY (string_to_array(coalesce(current_setting('app.vendedor_ids', true), ''), ',')))
$$;

ALTER TABLE "cliente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cliente" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_cliente ON "cliente" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));

ALTER TABLE "nota_fiscal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nota_fiscal" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_nota ON "nota_fiscal" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));

ALTER TABLE "programacao" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "programacao" FORCE ROW LEVEL SECURITY;
CREATE POLICY carteira_programacao ON "programacao" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));

ALTER TABLE "meta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meta" FORCE ROW LEVEL SECURITY;
-- Meta da empresa (vendedor nulo) só para quem vê tudo
CREATE POLICY carteira_meta ON "meta" USING (app_pode_ver_vendedor("vendedor_id")) WITH CHECK (app_pode_ver_vendedor("vendedor_id"));
