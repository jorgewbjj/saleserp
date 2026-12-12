import { describe, expect, it } from "vitest";
import { calcularCrescimentos, classificarABC, crescimento, doze, periodosABC, textoAnterior, textoPeriodo } from "@/lib/clientes-abc";

describe("períodos", () => {
  it("12 meses completos não incluem o mês atual", () => {
    const p = doze(new Date(Date.UTC(2026, 11, 12)));
    expect(textoPeriodo(p)).toBe("dez/25 a nov/26");
    expect(textoAnterior(p)).toBe("dez/24 a nov/25");
  });
  it("opções: 12m, ano atual até o último mês completo, anos fechados", () => {
    const ps = periodosABC(new Date(Date.UTC(2026, 11, 12)), [2026, 2025, 2024, 2025]);
    expect(ps.map((p) => p.chave)).toEqual(["12m", "2026", "2025", "2024"]);
    expect(textoPeriodo(ps[1])).toBe("jan/26 a nov/26");
    expect(textoAnterior(ps[1])).toBe("jan/25 a nov/25");
    expect(textoAnterior(ps[2])).toBe("jan/24 a dez/24");
  });
  it("em janeiro não há ano atual", () => {
    const ps = periodosABC(new Date(Date.UTC(2027, 0, 5)), [2026]);
    expect(ps.map((p) => p.chave)).toEqual(["12m", "2026"]);
    expect(textoPeriodo(ps[0])).toBe("jan/26 a dez/26");
  });
});

describe("crescimento e ABC", () => {
  it("crescimento", () => {
    expect(crescimento(120, 100)).toEqual({ tipo: "pct", v: expect.closeTo(0.2) });
    expect(crescimento(0, 100)).toEqual({ tipo: "pct", v: -1 });
    expect(crescimento(50, 0)).toEqual({ tipo: "novo" });
    expect(crescimento(0, 0)).toBeNull();
  });
  it("quem cruza os 80% entra na A", () => {
    const { linhas } = classificarABC([{ valor: 10 }, { valor: 70 }, { valor: 15 }, { valor: 5 }, { valor: 0 }]);
    expect(linhas.map((l) => l.classe)).toEqual(["A", "A", "B", "C"]);
    expect(linhas[1].acum).toBeCloseTo(0.85);
  });
  it("cliente de grupo recebe o crescimento do grupo", () => {
    const r = calcularCrescimentos(
      [{ id: "a", grupo: "X" }, { id: "b", grupo: "x " }, { id: "c", grupo: null }],
      new Map([["a", 0], ["b", 150], ["c", 50]]), new Map([["a", 100], ["c", 100]]),
    );
    expect(r.get("a")!.cresc).toEqual({ tipo: "pct", v: expect.closeTo(0.5) });
    expect(r.get("b")!.grupo).toBe(true);
    expect(r.get("c")!.cresc).toEqual({ tipo: "pct", v: -0.5 });
  });
});
