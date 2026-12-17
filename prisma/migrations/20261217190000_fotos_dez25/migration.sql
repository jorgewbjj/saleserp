-- Fotos diárias de 11/12/2025 e 15/12/2025 que tinham ficado de fora do histórico.
-- Sem elas o comparativo "mesmo período do ano anterior" de dezembro repetia o faturado de 10/12/2025.
SELECT set_config('app.escopo_tudo', '1', false);

INSERT INTO "historico_diario" ("data", "meta", "faturado", "programado", "forecast") VALUES
  ('2025-12-11', 6984000, 5594571.88, 686460.18, 9717306.81),
  ('2025-12-15', 6984000, 7112589.11, 164155.40, 9450763.66)
ON CONFLICT ("data") DO NOTHING;

SELECT set_config('app.escopo_tudo', '', false);
