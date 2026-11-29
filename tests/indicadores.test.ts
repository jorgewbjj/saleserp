import { describe, expect, it } from "vitest";
import { calcularPainel } from "@/lib/indicadores";

describe("painel de meta", () => {
  it("atingido usa só o faturado; programado fica fora", () => {
    // Foto de 14/09/2022
    const p = calcularPainel({ meta: 11_433_000, faturado: 5_387_242.93, programado: 623_077.4, diasUteisTotal: 21, diasUteisDecorridos: 9 });
    expect(p.atingidoPct!).toBeCloseTo(0.4712, 4);
    expect(p.total).toBeCloseTo(6_010_320.33, 2);
    expect(p.forecast!).toBeCloseTo((5_387_242.93 / 9) * 21, 2);
  });
  it("sem meta não divide por zero", () => {
    const p = calcularPainel({ meta: 0, faturado: 10, programado: 0, diasUteisTotal: 20, diasUteisDecorridos: 0 });
    expect(p.atingidoPct).toBeNull();
    expect(p.forecast).toBeNull();
  });
});
