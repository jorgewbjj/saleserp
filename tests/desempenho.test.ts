import { describe, expect, it } from "vitest";
import { acumularPorDiaUtil, carregarAcumulado, diasEstimados } from "@/lib/desempenho";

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
  it("dia sem foto entre duas fotos fica na reta entre elas; para na última foto", () => {
    const m = new Map([["2026-11-03", 100], ["2026-11-05", 300]]);
    expect(carregarAcumulado(dias, m)).toEqual([100, 200, 300, null]);
    expect(diasEstimados(dias, carregarAcumulado(dias, m), m)).toEqual([false, true, false, false]);
  });
  it("dez/25: dias sem foto não repetem a foto de 10/12 (caso do comparativo errado)", () => {
    const d = ["2025-12-10", "2025-12-11", "2025-12-12", "2025-12-15", "2025-12-16"];
    const m = new Map([["2025-12-10", 4310194.42], ["2025-12-16", 7276744.51]]);
    const r = carregarAcumulado(d, m);
    expect(r[0]).toBe(4310194.42);
    expect(r[3]!).toBeGreaterThan(6_000_000);
    expect(r[4]).toBe(7276744.51);
  });
  it("antes da primeira foto fica sem dado", () => {
    const m = new Map([["2026-11-04", 50]]);
    expect(carregarAcumulado(dias, m)).toEqual([null, 50, null, null]);
  });
});
