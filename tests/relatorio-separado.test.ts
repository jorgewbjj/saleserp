import { describe, expect, it } from "vitest";
import type { LinhaPos } from "@/lib/importacao/pdf";
import { lerRelatorioVendas } from "@/lib/importacao/vendas-produto";
import { chaveRelatorio, ehChaveSeparada, prefixoUnidade, prepararSeparado } from "@/lib/importacao/relatorio-separado";
import { somarPorData } from "@/lib/relatorio-faturado";

/** Relatório 12 à parte (outra unidade). Nomes e valores fictícios. */
const L = (...itens: [string, number, number][]): LinhaPos => itens.map(([s, x, xf]) => ({ s, x, xf }));
const ROT = ["JAN/26", "FEV/26", "MAR/26", "ABR/26", "MAI/26", "JUN/26", "JUL/26", "AGO/26", "SET/26", "OUT/26", "NOV/26", "DEZ/26"];
const borda = (i: number) => 110 + i * 42;
const v = (s: string, i: number): [string, number, number] => [s, borda(i) - s.length * 4, borda(i)];
const tot = (s: string): [string, number, number] => [s, 643 - s.length * 4, 643];

const cab = (unidade: string): LinhaPos[] => [
  L([unidade, 20, 58], ["BASE:", 633, 664], ["09/12/2026", 669, 719]),
  L(["RELATÓRIO DE VENDAS POR PRODUTO DE 01/01/2026 A 09/12/2026", 20, 348]),
  L(["09/12/2026", 20, 66], ["09:29:59", 68, 104], ["DOLAR:", 505, 541], ["5,7000", 551, 579]),
  L(["TIPO CFOP:", 18, 69], ["VENDAS", 73, 111], ["REPRESENTANTE:", 231, 314], ["NUCLEO SUL", 320, 378]),
  L(["CLIENTE", 17, 52], ...ROT.map((r, i): [string, number, number] => [r, borda(i) - 26, borda(i)]), ["TOTAL", 616, 643],
    ["ATUAL", 654, 681], ["MLR", 691, 709], ["MÍNIMO", 719, 750], ["IDEAL", 768, 792], ["FRETE", 801, 827]),
];
const pagina = (unidade: string): LinhaPos[] => [
  ...cab(unidade),
  L(["00001", 17, 40], ["CLIENTE TESTE LTDA", 46, 140], ["PRAZO: 30 60", 500, 560], ["(45)", 600, 620]),
  L(["PRODUTO X", 17, 60], v("1.000,00", 0), v("2.000,00", 1), tot("3.000,00"), ["10,000", 650, 681], ["5,00", 699, 711]),
  L(v("100", 0), v("200", 1), tot("300"), ["01/01/2026", 650, 681], ["0,0300", 807, 826]),
  L(["TOTAL", 17, 38], v("1.000,00", 0), v("2.000,00", 1), tot("3.000,00"), ["5,00", 699, 711]),
  L(v("100", 0), v("200", 1), tot("300"), ["0,0300", 807, 826]),
];

describe("Relatório 12 à parte", () => {
  it("lê a unidade do cabeçalho", () => {
    expect(lerRelatorioVendas([pagina("FILIAL 2")]).filial).toBe("FILIAL 2");
    expect(lerRelatorioVendas([pagina("MATRIZ")]).filial).toBe("MATRIZ");
  });

  it("ganha chave própria e prefixo da unidade no código do cliente", () => {
    const rel = lerRelatorioVendas([pagina("FILIAL 2")]);
    expect(rel.clientes[0].codigo).toBe("00001");
    expect(chaveRelatorio(rel)).toBe("NUCLEO SUL");
    prepararSeparado(rel);
    expect(chaveRelatorio(rel)).toBe("NUCLEO SUL · FILIAL 2");
    expect(ehChaveSeparada(chaveRelatorio(rel))).toBe(true);
    expect(rel.clientes[0].codigo).toBe("F2-00001");
    prepararSeparado(rel); // não duplica o prefixo
    expect(rel.clientes[0].codigo).toBe("F2-00001");
    expect(rel.clientes[0].total).toBe(3000);
  });

  it("prefixo da unidade", () => {
    expect(prefixoUnidade("FILIAL 2")).toBe("F2");
    expect(prefixoUnidade(null)).toBe("AP");
  });
});

describe("Acumulado de vários relatórios por data", () => {
  const d = (dia: number) => new Date(Date.UTC(2026, 11, dia));
  it("soma os relatórios e repete o último valor de quem não veio no dia", () => {
    const r = somarPorData([
      { data: d(8), representante: "A", valor: 100 },
      { data: d(8), representante: "A · FILIAL 2", valor: 50 },
      { data: d(9), representante: "A", valor: 130 }, // filial não importada no dia 9
      { data: d(10), representante: "A · FILIAL 2", valor: 80 }, // matriz não importada no dia 10
    ]);
    expect(r.map((x) => [x.data.getUTCDate(), x.valor])).toEqual([[8, 150], [9, 180], [10, 210]]);
  });
  it("um relatório só continua igual", () => {
    const r = somarPorData([{ data: d(9), representante: "A", valor: 10 }, { data: d(8), representante: "A", valor: 5 }]);
    expect(r.map((x) => x.valor)).toEqual([5, 10]);
  });
});
