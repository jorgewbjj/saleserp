-- Pedido do Jorge (08/12/2026): a Andreza aparece como Laboratório em vez de Técnico
UPDATE "vendedor" SET "tipo" = 'LABORATORIO' WHERE "tipo" = 'TECNICO' AND "nome" ILIKE 'andreza%';
