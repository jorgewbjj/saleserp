-- Preço duplo ("9,730 + 4,170"): o preço do produto é a soma das duas parcelas (regra do Jorge).
-- Corrige o que já foi gravado antes da regra; *_extra continua guardando a segunda parcela.
UPDATE "preco_cliente" SET "preco_atual" = "preco_atual" + "preco_atual_extra" WHERE "preco_atual_extra" IS NOT NULL AND "preco_atual" IS NOT NULL;
UPDATE "preco_cliente" SET "preco_minimo" = "preco_minimo" + "preco_minimo_extra" WHERE "preco_minimo_extra" IS NOT NULL AND "preco_minimo" IS NOT NULL;
UPDATE "preco_cliente" SET "preco_ideal" = "preco_ideal" + "preco_ideal_extra" WHERE "preco_ideal_extra" IS NOT NULL AND "preco_ideal" IS NOT NULL;
