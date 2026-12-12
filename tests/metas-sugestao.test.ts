import { describe, expect, it } from "vitest";
import { aplicarCrescimento, diasUteisPorMes, linhasSugestao } from "@/lib/metas-sugestao";

describe("sugestão de metas por dias úteis", () => {
  it("conta os dias úteis de cada mês com feriados, Carnaval, Corpus Christi e 20/11", () => {
    const du26 = diasUteisPorMes(2026, new Set());
    const du27 = diasUteisPorMes(2027, new Set());
    expect(du26[1]).toBe(18); // fev/2026: Carnaval 16 e 17
    expect(du27[1]).toBe(18); // fev/2027: Carnaval 8 e 9
    expect(du26[10]).toBe(19); // nov/2026: 2 (seg) e 20 (sex)
    expect(du27[2]).toBe(22); // mar/2027: Sexta-feira Santa 26
  });

  it("repete as férias coletivas do ano anterior num mês sem dias cadastrados", () => {
    const ferias = new Set(Array.from({ length: 15 }, (_, i) => `2026-12-${String(17 + i).padStart(2, "0")}`));
    expect(diasUteisPorMes(2026, ferias)[11]).toBe(12);
    expect(diasUteisPorMes(2027, ferias)[11]).toBe(12); // 1–16/12/2027
  });

  it("mantém o faturado por dia útil e aplica o crescimento", () => {
    const base = Array.from({ length: 12 }, () => ({ faturado: null as number | null, fonte: null }));
    base[0] = { faturado: 2_000_000, fonte: null };
    const du = Array(12).fill(20), du2 = Array(12).fill(21);
    const [jan] = linhasSugestao(base, du, du2);
    expect(jan.porDU).toBe(100_000);
    expect(jan.semCrescimento).toBe(2_100_000);
    expect(aplicarCrescimento(jan.semCrescimento, 10)).toBe(2_310_000);
    expect(aplicarCrescimento(null, 10)).toBeNull();
  });
});
