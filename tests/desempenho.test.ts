import { describe, expect, it } from "vitest";
import { acumularPorDiaUtil, carregarAcumulado } from "@/lib/desempenho";

const dias = ["2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"];

describe("séries de faturado", () => {
  it("acumula notas por dia útil e para em 'hoje'", () => {
    const m = new Map([["2026-11-01", 10], ["2026-11-04", 5], ["2026-11-06", 7]]);
    expect(acumularPorDiaUtil(dias, m, "2026-11-05")).toEqual([10, 15, 15, null]);
  });
  it("nota de fim de semana entra no último ponto", () => {
    const m = new Map([["2026-11-03", 10], ["2026-11-07", 5]]);
    expect(acumularPorDiaUtil(dias, m, "2026-11-08")).toEqual([10, 10, 10, 15]);
  });
  it("repete o último acumulado das fotos até a última foto", () => {
    const m = new Map([["2026-11-03", 100], ["2026-11-05", 300]]);
    expect(carregarAcumulado(dias, m)).toEqual([100, 100, 300, null]);
  });
});
