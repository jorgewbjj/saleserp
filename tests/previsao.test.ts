import { describe, expect, it } from "vitest";
import { calcularPrevisao, idx } from "../src/lib/previsao";

const v = (clienteId: string, produtoId: string, ano: number, mes: number, quantidade: number, valor = quantidade * 10) =>
  ({ clienteId, produtoId, ano, mes, quantidade, valor });

describe("calcularPrevisao", () => {
  const atual = idx(2026, 12);
  const todos = new Set(Array.from({ length: 12 }, (_, i) => atual - 11 + i));

  it("média dos 3 meses completos antes do mês atual, agrupada por cliente", () => {
    const r = calcularPrevisao([
      v("A", "p1", 2026, 9, 300), v("A", "p1", 2026, 10, 0), v("A", "p1", 2026, 11, 600),
      v("A", "p2", 2026, 6, 50), // só no realizado antigo: aparece com previsão zero
      v("A", "p1", 2026, 12, 100), // mês atual não entra na média
      v("B", "p1", 2026, 11, 90),
    ], atual, todos);
    expect(r.mesesBase).toEqual([idx(2026, 9), idx(2026, 10), idx(2026, 11)]);
    const a = r.clientes.find((c) => c.clienteId === "A")!;
    const p1 = a.produtos.find((p) => p.produtoId === "p1")!;
    expect(p1.media.quantidade).toBe(300);
    expect(p1.mesesComCompra).toBe(2);
    expect(p1.atual.quantidade).toBe(100);
    expect(p1.realizado.map((x) => x.quantidade)).toEqual([0, 0, 0, 300, 0, 600]);
    const p2 = a.produtos.find((p) => p.produtoId === "p2")!;
    expect(p2.media.quantidade).toBe(0);
    expect(a.media.valor).toBe(3000);
    expect(r.clientes.find((c) => c.clienteId === "B")!.media.quantidade).toBe(30);
  });

  it("mês sem nenhum dado importado não entra na média", () => {
    const semOut = new Set([...todos].filter((m) => m !== idx(2026, 10)));
    const r = calcularPrevisao([v("A", "p1", 2026, 9, 300), v("A", "p1", 2026, 11, 600)], atual, semOut);
    expect(r.clientes[0].produtos[0].media.quantidade).toBe(450);
  });

  it("vira o ano", () => {
    const r = calcularPrevisao([v("A", "p1", 2026, 11, 30), v("A", "p1", 2026, 12, 60)], idx(2027, 1), new Set([idx(2026, 11), idx(2026, 12)]));
    expect(r.clientes[0].produtos[0].media.quantidade).toBe(45);
  });
});
