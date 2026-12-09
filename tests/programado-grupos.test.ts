import { describe, expect, it } from "vitest";
import { agruparProgramado } from "../src/lib/programado-grupos";

const p = (id: string, cliente: string, data: string, valor: number, vendedor: string | null = "Beto") => ({ id, cliente, vendedor, data, valor });

describe("agruparProgramado", () => {
  it("junta pedidos do mesmo cliente numa linha com a soma", () => {
    const g = agruparProgramado([
      p("1", "AAA", "2026-12-09", 100), p("2", "BBB", "2026-12-09", 50), p("3", "AAA", "2026-12-09", 25.1), p("4", "aaa ", "2026-12-09", 0.2),
    ]);
    expect(g.map((x) => [x.cliente, x.valor, x.pedidos.length])).toEqual([["AAA", 125.3, 3], ["BBB", 50, 1]]);
  });
  it("mostra a data mais próxima quando as datas diferem", () => {
    const [g] = agruparProgramado([p("1", "AAA", "2026-12-11", 1), p("2", "AAA", "2026-12-09", 1)]);
    expect([g.data, g.dataFinal]).toEqual(["2026-12-09", "2026-12-11"]);
  });
  it("não junta pedidos de meses diferentes (total do mês continua batendo)", () => {
    expect(agruparProgramado([p("1", "AAA", "2026-12-20", 1), p("2", "AAA", "2027-01-05", 1)])).toHaveLength(2);
  });
});
