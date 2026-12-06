import { describe, expect, it } from "vitest";
import { CURVA_PADRAO, fracaoEsperada, montarCurva, projetar } from "../src/lib/forecast";

describe("forecast automático", () => {
  it("interpola a curva (50% dos d.u. → 45% do mês)", () => {
    expect(fracaoEsperada(CURVA_PADRAO, 0.5)).toBeCloseTo(0.45);
    expect(fracaoEsperada(CURVA_PADRAO, 0.875)).toBeCloseTo(0.835);
    expect(fracaoEsperada(CURVA_PADRAO, 1)).toBe(1);
  });
  it("monta curva crescente a partir das amostras", () => {
    const am = Array.from({ length: 400 }, (_, i) => { const p = (i % 100) / 100; return { p, f: p * 0.9 }; });
    const c = montarCurva(am);
    for (let i = 1; i < c.length; i++) expect(c[i][1]).toBeGreaterThanOrEqual(c[i - 1][1]);
    expect(montarCurva([])).toBe(CURVA_PADRAO);
  });
  it("projeta pela curva no fim do mês e mistura com o ritmo no começo", () => {
    const fim = projetar({ faturado: 9_000_000, decorridos: 10, total: 20, mes: 3, curva: CURVA_PADRAO, basePorDU: null });
    expect(fim.valor).toBeCloseTo(20_000_000);
    const ini = projetar({ faturado: 500_000, decorridos: 1, total: 20, mes: 3, curva: CURVA_PADRAO, basePorDU: 800_000 });
    expect(ini.valor!).toBeGreaterThan(14_000_000); // pesa o ritmo esperado (16 mi), não só a curva
    const com = projetar({ faturado: 9_000_000, decorridos: 10, total: 20, mes: 3, curva: CURVA_PADRAO, basePorDU: null, manual: 18_000_000 });
    expect(com.melhor).toBeCloseTo(19_000_000);
    const fechado = projetar({ faturado: 17_000_000, decorridos: 20, total: 20, mes: 3, curva: CURVA_PADRAO, basePorDU: 800_000, manual: 18_000_000 });
    expect(fechado.valor).toBe(17_000_000); expect(fechado.melhor).toBe(17_000_000);
  });
});
