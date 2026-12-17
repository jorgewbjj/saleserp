import { describe, expect, it } from "vitest";
import { compararChaves, mesAMes, mesLimite, resumoAnos, separarComparacao, variacao, type LinhaComparada } from "@/lib/vendas-anos";

describe("mesLimite", () => {
  it("ano em andamento: mesmo período até o último mês do ano A", () => expect(mesLimite(undefined, 12 - 1, true)).toBe(11));
  it("ano fechado ou não é o último: ano inteiro", () => {
    expect(mesLimite(undefined, 12, true)).toBe(12);
    expect(mesLimite("", 7, false)).toBe(12);
  });
  it("ano inteiro e mês escolhido", () => {
    expect(mesLimite("ano", 5, true)).toBe(12);
    expect(mesLimite("3", 11, true)).toBe(3);
    expect(mesLimite("13", 4, true)).toBe(4);
  });
});

describe("comparação", () => {
  const linhas = [
    { chave: "x", ano: 2026, valor: 100, kg: 10 }, { chave: "x", ano: 2025, valor: 80, kg: 9 },
    { chave: "y", ano: 2026, valor: 50, kg: 5 },
    { chave: "z", ano: 2025, valor: 70, kg: 7 },
    { chave: "w", ano: 2026, valor: 10, kg: 1 }, { chave: "w", ano: 2025, valor: 40, kg: 4 },
    { chave: "x", ano: 2024, valor: 999, kg: 99 },
  ];
  const comp = compararChaves(linhas, 2026, 2025);
  const lista: LinhaComparada[] = [...comp].map(([chave, s]) => ({ chave, nome: chave, ...s, dif: s.a.valor - s.b.valor, difKg: s.a.kg - s.b.kg }));
  const sep = separarComparacao(lista);
  it("ignora outros anos", () => expect(comp.get("x")).toEqual({ a: { valor: 100, kg: 10 }, b: { valor: 80, kg: 9 } }));
  it("separa cresceram, caíram, novos e pararam", () => {
    expect(sep.cresceram.map((l) => l.chave)).toEqual(["x"]);
    expect(sep.cairam.map((l) => l.chave)).toEqual(["w"]);
    expect(sep.novos.map((l) => l.chave)).toEqual(["y"]);
    expect(sep.perdidos.map((l) => l.chave)).toEqual(["z"]);
  });
  it("variação sem base é null", () => {
    expect(variacao(50, 0)).toBeNull();
    expect(variacao(120, 100)).toBeCloseTo(20);
  });
});

describe("mês a mês e resumo", () => {
  const porMes = [
    { ano: 2025, mes: 1, valor: 10, kg: 1 }, { ano: 2025, mes: 2, valor: 20, kg: 2 }, { ano: 2025, mes: 3, valor: 30, kg: 3 },
    { ano: 2026, mes: 1, valor: 15, kg: 1 }, { ano: 2026, mes: 2, valor: 25, kg: 2 },
  ];
  it("acumula até o limite e põe zero em mês sem venda", () => {
    const m = mesAMes(porMes, 2026, 2025, 3);
    expect(m).toHaveLength(3);
    expect(m[2].a).toEqual({ valor: 0, kg: 0 });
    expect(m[2].acA).toEqual({ valor: 40, kg: 3 });
    expect(m[2].acB).toEqual({ valor: 60, kg: 6 });
  });
  it("resumo soma só os meses do período", () => {
    expect(resumoAnos(porMes, 2)).toEqual([
      { ano: 2025, valor: 30, kg: 3, meses: 2 }, { ano: 2026, valor: 40, kg: 3, meses: 2 },
    ]);
  });
});
