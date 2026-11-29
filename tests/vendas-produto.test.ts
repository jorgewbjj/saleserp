import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LinhaPos } from "@/lib/importacao/pdf";
import { lerNumero, lerRelatorioVendas, mesesParciais } from "@/lib/importacao/vendas-produto";

/** Monta uma linha a partir de [texto, x inicial, x final] (posições do relatório real). */
const L = (...itens: [string, number, number][]): LinhaPos => itens.map(([s, x, xf]) => ({ s, x, xf }));

const cabecalho: LinhaPos[] = [
  L(["MATRIZ", 20, 58], ["BASE:", 633, 664], ["25/11/2026", 669, 719]),
  L(["RELATÓRIO DE VENDAS POR PRODUTO DE 01/09/2026 A 25/11/2026", 20, 348]),
  L(["25/11/2026", 20, 66], ["10:22:19", 68, 104], ["DOLAR:", 505, 541], ["5,8567", 551, 579], ["PAGINA:", 634, 670], ["1", 676, 681]),
  L(["TIPO CFOP:", 18, 69], ["VENDAS", 73, 111], ["REPRESENTANTE:", 231, 314], ["NUCLEO SUL", 320, 378], ["CUSTO FIXO:", 484, 542], ["0,0000", 551, 579]),
  L(["CLIENTE", 17, 52], ["SET/26", 90, 117], ["OUT/26", 132, 161], ["NOV/26", 175, 204], ["TOTAL", 616, 643], ["ATUAL", 654, 681],
    ["MLR", 691, 709], ["MÍNIMO", 719, 750], ["IDEAL", 768, 792], ["FRETE", 801, 827]),
];

const pagina: LinhaPos[] = [
  ...cabecalho,
  L(["01552", 17, 40], ["ARVAL BENEFICIAMENTO TEXTEIS S/A", 46, 199], ["PRAZO: 180 (180)", 573, 643]),
  L(["FX PA 9065 NEW", 17, 62], ["13.900,00", 177, 204], ["13.900,00", 616, 643], ["9,730 + 4,170", 647, 685], ["6,15", 699, 711],
    ["9,54 + 4,04", 720, 750], ["10,64 + 4,51", 762, 796], ["15,00", 810, 826]),
  L(["CONC", 17, 35]),
  L(["1.000", 189, 204], ["1.000", 627, 643], ["15/12/2025", 650, 681], ["0,4621", 807, 826]),
  L(["TS 1079 LF CONC", 17, 69], ["3.762,50", 93, 117], ["-.425,25", 137, 161], ["3.337,25", 619, 643], ["12,250", 656, 675], ["-5,14", 697, 711],
    ["12,27", 727, 742], ["13,54", 771, 787], ["10,00", 810, 826]),
  L(["INATIVO", 17, 42], ["215", 107, 117], ["-.15", 150, 161], ["200", 632, 643], ["29/10/2025", 650, 681], ["0,4621", 807, 826]),
  L(["TOTAL", 17, 38], ["3.762,50", 93, 117], ["-.425,25", 137, 161], ["13.900,00", 177, 204], ["17.237,25", 616, 643], ["5,93", 699, 711]),
  L(["215", 107, 117], ["-.15", 150, 161], ["1.000", 189, 204], ["1.200", 627, 643], ["0,4621", 807, 826]),
];

const resumo: LinhaPos[] = [
  ...cabecalho,
  L(["01552", 17, 40], ["ARVAL BENEFICIAMENTO TEXTEIS S/A", 46, 199], ["PRAZO: 180 (180)", 573, 643]),
  L(["3.762,50", 93, 117], ["-.425,25", 137, 161], ["13.900,00", 177, 204], ["17.237,25", 616, 643]),
  L(["0,4621", 807, 826], ["215", 107, 117], ["-.15", 150, 161], ["1.000", 189, 204], ["1.200", 627, 643]),
  L(["TOTAL", 17, 38], ["3.762,50", 78, 117], ["-.425,25", 122, 161], ["13.900,00", 165, 204], ["17.237,25", 604, 643]),
  L(["0,4621", 807, 826], ["215", 90, 117], ["-.15", 133, 161], ["1.000", 182, 204], ["1.200", 616, 643]),
];

describe("Relatório de vendas por produto", () => {
  it("lê números brasileiros, inclusive devolução", () => {
    expect(lerNumero("1.390,00")).toBe(1390);
    expect(lerNumero("-.425,25")).toBe(-425.25);
    expect(lerNumero("-.651")).toBe(-651);
    expect(lerNumero("0,6534")).toBe(0.6534);
    expect(lerNumero("16/08/2024")).toBeNull();
  });

  it("lê cabeçalho, cliente, produtos pela coluna e confere as somas", () => {
    const r = lerRelatorioVendas([pagina, resumo]);
    expect(r).toMatchObject({
      periodoInicio: "2026-09-01", periodoFim: "2026-11-25", base: "2026-11-25", dolar: 5.8567,
      representante: "NUCLEO SUL", tipoCfop: "VENDAS",
    });
    expect(r.meses.map((m) => [m.ano, m.mes])).toEqual([[2026, 9], [2026, 10], [2026, 11]]);
    expect(r.clientes).toHaveLength(1);
    const c = r.clientes[0];
    expect(c).toMatchObject({ codigo: "01552", prazo: "180", prazoMedio: 180, indice: 0.4621, total: 17237.25, mlr: 5.93 });
    expect(c.produtos[0]).toMatchObject({
      produto: "FX PA 9065 NEW CONC", valores: [null, null, 13900], quantidades: [null, null, 1000],
      precoAtual: { valor: 13.9, extra: 4.17 }, mlr: 6.15, precoMinimo: { valor: 13.58, extra: 4.04 }, frete: 15, dataRef: "2025-12-15",
    });
    expect(c.produtos[1]).toMatchObject({ inativo: true, valores: [3762.5, -425.25, null], quantidades: [215, -15, null], mlr: -5.14 });
    expect(r.totalGeral).toMatchObject({ total: 17237.25, quantidadeTotal: 1200 });
    expect(r.avisos).toEqual([]);
    expect(r.ignoradas).toEqual([]);
  });

  it("aceita período longo (13 meses, virada de ano) com colunas mais estreitas", () => {
    const rot = ["OUT/24", "NOV/24", "DEZ/24", "JAN/25", "FEV/25", "MAR/25", "ABR/25", "MAI/25", "JUN/25", "JUL/25", "AGO/25", "SET/25", "OUT/25"];
    const borda = (i: number) => 95 + i * 36;
    const cab: LinhaPos[] = [
      L(["MATRIZ", 20, 58], ["BASE:", 633, 664], ["30/11/2026", 669, 719]),
      L(["RELATÓRIO DE VENDAS POR PRODUTO DE 01/10/2024 A 31/10/2025", 20, 348]),
      L(["TIPO CFOP:", 18, 69], ["VENDAS", 73, 111], ["REPRESENTANTE:", 231, 314], ["NUCLEO SUL", 320, 378]),
      L(["CLIENTE", 17, 52], ...rot.map((r, i): [string, number, number] => [r, borda(i) - 26, borda(i)]),
        ["TOTAL", 616, 643], ["ATUAL", 654, 681], ["MLR", 691, 709], ["MÍNIMO", 719, 750], ["IDEAL", 768, 792], ["FRETE", 801, 827]),
    ];
    const v = (s: string, i: number): [string, number, number] => [s, borda(i) - s.length * 4, borda(i)];
    const pag: LinhaPos[] = [
      ...cab,
      L(["00951", 17, 40], ["AJ BENEFICIAMENTO", 46, 140], ["PRAZO: 30 (30)", 580, 643]),
      L(["SOFT 4044", 17, 50], v("1.000,00", 0), v("2.000,00", 3), v("500,50", 12), ["3.500,50", 619, 643], ["10,000", 656, 675], ["5,00", 699, 711], ["9,00", 729, 741], ["10,00", 773, 785], ["5,00", 814, 826]),
      L(v("100", 0), v("200", 3), v("50", 12), ["350", 632, 643], ["01/01/2025", 650, 681], ["0,5000", 807, 826]),
      L(["TOTAL", 17, 38], v("1.000,00", 0), v("2.000,00", 3), v("500,50", 12), ["3.500,50", 616, 643], ["5,00", 699, 711]),
      L(v("100", 0), v("200", 3), v("50", 12), ["350", 627, 643], ["0,5000", 807, 826]),
      L(["TOTAL", 17, 38], v("1.000,00", 0), v("2.000,00", 3), v("500,50", 12), ["3.500,50", 604, 643]),
      L(v("100", 0), v("200", 3), v("50", 12), ["350", 616, 643]),
    ];
    const r = lerRelatorioVendas([pag]);
    expect(r.meses).toHaveLength(13);
    expect(r.meses[3]).toMatchObject({ ano: 2025, mes: 1 });
    const p = r.clientes[0].produtos[0];
    expect(p.valores[0]).toBe(1000);
    expect(p.valores[3]).toBe(2000);
    expect(p.valores[12]).toBe(500.5);
    expect(p.valores.filter((x) => x !== null)).toHaveLength(3);
    expect(p.quantidades[3]).toBe(200);
    expect(r.totalGeral?.total).toBe(3500.5);
    expect(r.avisos).toEqual([]);
    expect(r.mesesParciais).toEqual([]);
  });

  it("marca meses cobertos só em parte (mas não o mês corrente)", () => {
    const meses = [{ ano: 2025, mes: 3, rotulo: "MAR/25" }, { ano: 2025, mes: 4, rotulo: "ABR/25" }, { ano: 2025, mes: 5, rotulo: "MAI/25" }];
    expect(mesesParciais({ meses, periodoInicio: "2025-03-15", periodoFim: "2025-05-20", base: "2026-11-30" })).toEqual(["MAR/25", "MAI/25"]);
    expect(mesesParciais({ meses, periodoInicio: "2025-03-01", periodoFim: "2025-05-31", base: "2026-11-30" })).toEqual([]);
    expect(mesesParciais({ meses, periodoInicio: "2025-03-01", periodoFim: "2025-05-20", base: "2025-05-20" })).toEqual([]);
  });

  // Teste com o PDF real (não fica no repositório): RELATORIO_PDF=/caminho/relatorio.pdf npm test
  const real = process.env.RELATORIO_PDF;
  it.skipIf(!real || !existsSync(real))("PDF real: somas batem com o total geral", async () => {
    const { extrairLinhasPdf } = await import("@/lib/importacao/pdf");
    const r = lerRelatorioVendas((await extrairLinhasPdf(readFileSync(real!))).paginas);
    expect(r.avisos).toEqual([]);
    expect(r.ignoradas).toEqual([]);
    expect(r.totalGeral?.total).toBeGreaterThan(0);
  }, 60_000);
});
