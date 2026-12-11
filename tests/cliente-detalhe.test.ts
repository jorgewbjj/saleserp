import { describe, expect, it } from "vitest";
import { montarProdutosCliente } from "../src/lib/cliente-detalhe";
import { idxMes } from "../src/lib/produtos";

const prod = [{ id: "a", codigo: "1", descricao: "PROD A", ativo: true }, { id: "b", codigo: "2", descricao: "PROD B", ativo: true }];

describe("página do cliente", () => {
  it("preço médio por mês, soma filiais, compara com 1 ano antes", () => {
    const vendas = [
      { ano: 2025, mes: 11, produtoId: "a", valor: 1000, quantidade: 100 },
      { ano: 2026, mes: 11, produtoId: "a", valor: 1100, quantidade: 100 },
      { ano: 2026, mes: 11, produtoId: "a", valor: 220, quantidade: 20 }, // Filial 2 no mesmo mês
      { ano: 2023, mes: 2, produtoId: "b", valor: 500, quantidade: 10 },
    ];
    const [a, b] = montarProdutosCliente(vendas, [], prod, idxMes(2026, 11));
    expect(a.id).toBe("a");
    expect(a.ultimoPreco).toBeCloseTo(11);
    expect(a.precoAnoAntes).toBeCloseTo(10);
    expect(a.valor12).toBe(1320);
    expect(a.valorAnt12).toBe(1000);
    expect(a.anos.map((x) => x.ano)).toEqual([2026, 2025]);
    expect(a.anos[0].meses[10]?.quantidade).toBe(120);
    expect(b.valor12).toBe(0);
    expect(b.ultima).toBe(idxMes(2023, 2));
  });

  it("devolução sem quantidade não vira preço; tabela só registra mudanças", () => {
    const vendas = [{ ano: 2026, mes: 10, produtoId: "a", valor: -50, quantidade: 0 }];
    const d = (s: string) => new Date(s + "T00:00:00Z");
    const precos = [
      { data: d("2026-12-01"), produtoId: "a", preco: 9.73, mlr: 20, minimo: 9, ideal: 10, dataRef: d("2026-11-15"), inativo: false },
      { data: d("2026-12-02"), produtoId: "a", preco: 9.73, mlr: 20, minimo: 9, ideal: 10, dataRef: d("2026-11-15"), inativo: false },
      { data: d("2026-12-03"), produtoId: "a", preco: 10.1, mlr: 22, minimo: 9, ideal: 10, dataRef: d("2026-12-03"), inativo: false },
    ];
    const [a] = montarProdutosCliente(vendas, precos, prod, idxMes(2026, 12));
    expect(a.ultimoPreco).toBeNull();
    expect(a.mudancas.map((m) => m.preco)).toEqual([9.73, 10.1]);
    expect(a.atual?.preco).toBe(10.1);
  });
});
