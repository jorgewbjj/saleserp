import { describe, expect, it } from "vitest";
import type { LinhaPos } from "@/lib/importacao/pdf";
import { lerRelatorioVendas, separarClienteProduto } from "@/lib/importacao/vendas-produto";

/**
 * Layout do relatório de 12 meses (jan–dez): sem "PRAZO" e o primeiro produto
 * na mesma linha do nome do cliente; títulos das colunas em linhas separadas.
 */
const L = (...itens: [string, number, number][]): LinhaPos => itens.map(([s, x, xf]) => ({ s, x, xf }));
const ROT = ["JAN/25", "FEV/25", "MAR/25", "ABR/25", "MAI/25", "JUN/25", "JUL/25", "AGO/25", "SET/25", "OUT/25", "NOV/25", "DEZ/25"];
const borda = (i: number) => 110 + i * 42;
const v = (s: string, i: number): [string, number, number] => [s, borda(i) - s.length * 4, borda(i)];
const tot = (s: string): [string, number, number] => [s, 643 - s.length * 4, 643];
const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
const linhaMeses = (vals: (number | null)[], quant = false) =>
  vals.map((n, i) => (n === null ? null : v(quant ? n.toLocaleString("pt-BR") : fmt(n), i))).filter((x): x is [string, number, number] => !!x);

const cab: LinhaPos[] = [
  L(["MATRIZ", 20, 58], ["BASE:", 633, 664], ["19/12/2025", 669, 719]),
  L(["RELATÓRIO DE VENDAS POR PRODUTO DE 01/01/2025 A 19/12/2025", 20, 348]),
  L(["19/12/2025", 20, 66], ["15:21:35", 68, 104], ["DOLAR:", 505, 541], ["5,5277", 551, 579]),
  L(["TIPO CFOP:", 18, 69], ["VENDAS", 73, 111], ["REPRESENTANTE:", 231, 314], ["NUCLEO SUL", 320, 378]),
  L(["PREÇO", 653, 682], ["PREÇO", 720, 748], ["PREÇO", 766, 794], ["EXT", 807, 823]),
  L(["CLIENTE", 17, 52], ["TOTAL", 616, 643], ["ATUAL", 654, 681], ["MLR", 691, 709], ["MÍNIMO", 719, 750], ["FRETE", 801, 827]),
  L(...ROT.map((r, i): [string, number, number] => [r, borda(i) - 26, borda(i)]), ["IDEAL", 768, 792]),
];

const inter = [4170, 2780, 2780, 1390, 1390, 4170, 2780, 5560, 5560, 4170, 2780, 1390];
const em = [null, null, null, 3520, null, null, null, null, null, null, null, null];
const totAJ = inter.map((x, i) => x + (em[i] ?? 0));
const somaAJ = totAJ.reduce((s, x) => s + x, 0);
const soft = [null, 5000, null, null, null, null, null, null, null, null, null, 2000];
const somaB = 7000;

const pagina1: LinhaPos[] = [
  ...cab,
  // nome do cliente e primeiro produto grudados num pedaço só
  L(["00951", 17, 40], ["AJ BENEFICIAMENTO TEXTIL LTDAEM 8037 ECO", 46, 230], v("3.520,00", 3), tot("3.520,00"),
    ["17,500 + 0,000", 645, 685], ["9,43", 699, 711], ["16,27 + 0,00", 718, 752], ["17,67 + 0,00", 760, 798], ["2,00", 814, 826]),
  L(v("200", 3), tot("200"), ["04/04/2025", 650, 681], ["0,4139", 807, 826]),
  L(["INTER 01", 17, 44], ...linhaMeses(inter), tot("38.920,00"), ["6,950 + 0,000", 647, 685], ["0,67", 699, 711]),
  L(...linhaMeses(inter.map((x) => x / 6.95), true), tot("5.600"), ["16/08/2024", 650, 681], ["0,4139", 807, 826]),
  L(["EM 8037 ECO", 17, 56], v("0,00", 0), tot("0,00")),
  L(v("0", 0), tot("0"), ["01/01/2025", 650, 681], ["0,4139", 807, 826]),
  L(["TOTAL", 17, 38], ...linhaMeses(totAJ), tot(fmt(somaAJ)), ["15,17", 699, 711]),
  L(v("1", 0), tot("1"), ["0,4139", 807, 826]),
  // cliente no fim da página: produtos só na próxima
  L(["00551", 17, 40], ["BECKHAUSER INDUSTRIA E COMERCIO DE MALHA", 46, 230]),
];
const pagina2: LinhaPos[] = [
  ...cab,
  L(["SOFT 4044 CONC", 17, 68], ...linhaMeses(soft), tot("7.000,00"), ["13,210 + 0,000", 645, 685], ["21,79", 697, 711]),
  L(...linhaMeses([null, 400, null, null, null, null, null, null, null, null, null, 150], true), tot("550"), ["19/10/2023", 650, 681], ["0,3850", 807, 826]),
  L(["TOTAL", 17, 38], ...linhaMeses(soft), tot("7.000,00"), ["21,79", 699, 711]),
  L(tot("550"), ["0,3850", 807, 826]),
];
// resumo: só o nome do cliente e os valores na linha de baixo
const resumo: LinhaPos[] = [
  ...cab,
  L(["00951", 17, 40], ["AJ BENEFICIAMENTO TEXTIL LTDA", 46, 184]),
  L(...linhaMeses(totAJ), tot(fmt(somaAJ))),
  L(tot("1"), ["0,4139", 807, 826]),
  L(["00551", 17, 40], ["BECKHAUSER INDUSTRIA E COMERCIO DE MALHA", 46, 230]),
  L(...linhaMeses(soft), tot("7.000,00")),
  L(tot("550"), ["0,3850", 807, 826]),
  L(["TOTAL", 17, 38], ...linhaMeses(totAJ.map((x, i) => x + (soft[i] ?? 0))), tot(fmt(somaAJ + somaB))),
  L(tot("551"), ["0,3096", 807, 826]),
];

describe("Relatório de 12 meses", () => {
  it("acha os clientes sem PRAZO e separa o primeiro produto grudado no nome", () => {
    const r = lerRelatorioVendas([pagina1, pagina2, resumo]);
    expect(r.meses).toHaveLength(12);
    expect(r.base).toBe("2025-12-19");
    expect(r.clientes.map((c) => [c.codigo, c.nome])).toEqual([
      ["00951", "AJ BENEFICIAMENTO TEXTIL LTDA"],
      ["00551", "BECKHAUSER INDUSTRIA E COMERCIO DE MALHA"],
    ]);
    const aj = r.clientes[0];
    expect(aj.produtos.map((p) => p.produto)).toEqual(["EM 8037 ECO", "INTER 01", "EM 8037 ECO"]);
    expect(aj.produtos[0]).toMatchObject({ total: 3520, quantidadeTotal: 200, dataRef: "2025-04-04", precoAtual: { valor: 17.5, extra: 0 }, mlr: 9.43 });
    expect(aj.total).toBe(somaAJ);
    expect(r.clientes[1].produtos[0]).toMatchObject({ produto: "SOFT 4044 CONC", total: 7000 });
    expect(r.totalGeral?.total).toBe(somaAJ + somaB);
    expect(r.avisos).toEqual([]);
  });

  it("separa pelos pedaços de texto quando o produto vem num item próprio", () => {
    expect(separarClienteProduto(["ARVAL BENEFICIAMENTO TEXTEIS S/A", "AQ 8045 E"], new Set())).toEqual({ cliente: "ARVAL BENEFICIAMENTO TEXTEIS S/A", produto: "AQ 8045 E", incerto: false });
    expect(separarClienteProduto(["CIA HERINGRED 2095 ESP"], new Set(["RED 2095 ESP", "ESP"]))).toMatchObject({ cliente: "CIA HERING", produto: "RED 2095 ESP" });
  });
});

describe("Títulos das colunas em ordem diferente", () => {
  it("acha as colunas mesmo com TOTAL/ATUAL na linha de baixo dos meses", () => {
    const cab2 = [cab[0], cab[1], cab[2], cab[3], cab[6], cab[5]];
    const r = lerRelatorioVendas([[...cab2, ...pagina1.slice(cab.length)], [...cab2, ...pagina2.slice(cab.length)], [...cab2, ...resumo.slice(cab.length)]]);
    expect(r.clientes).toHaveLength(2);
    expect(r.totalGeral?.total).toBe(somaAJ + somaB);
  });
});

describe("Valores grudados num pedaço só", () => {
  it("quebra o pedaço e estima a posição de cada valor", async () => {
    const { separarItens } = await import("@/lib/importacao/vendas-produto");
    const w = (c: string) => (/\d/.test(c) ? 0.556 : c === " " ? 0.35 : /[.,/:]/.test(c) ? 0.278 : c === "+" ? 0.584 : /[A-Z]/.test(c) ? 0.68 : 0.5);
    const largura = (t: string) => [...t].reduce((a, c) => a + w(c), 0) * 7;
    const texto = "JAN/25 FEV/25 MAR/25 4.170,00 2.780,00 17,500 + 0,000";
    const r = separarItens([{ s: "INTER 01", x: 17, xf: 44 }, { s: texto, x: 100, xf: 100 + largura(texto) }]);
    expect(r.map((i) => i.s)).toEqual(["INTER 01", "JAN/25", "FEV/25", "MAR/25", "4.170,00", "2.780,00", "17,500 + 0,000"]);
    const fimFev = 100 + largura("JAN/25 FEV/25");
    expect(Math.abs(r[2].xf - fimFev)).toBeLessThan(0.5);
    const fim = 100 + largura("JAN/25 FEV/25 MAR/25 4.170,00 2.780,00");
    expect(Math.abs(r[5].xf - fim)).toBeLessThan(0.5);
  });
  it("não mexe em nomes com um número só", async () => {
    const { separarItens } = await import("@/lib/importacao/vendas-produto");
    expect(separarItens([{ s: "SOFT 4044 CONC", x: 17, xf: 68 }])).toHaveLength(1);
  });
});

describe("Nome grudado com valores", () => {
  it("mantém o código do produto no nome e quebra quantidades inteiras", async () => {
    const { separarItens } = await import("@/lib/importacao/vendas-produto");
    expect(separarItens([{ s: "AJ BENEFICIAMENTO TEXTIL LTDAEM 8037 ECO 3.520,00 3.520,00", x: 46, xf: 300 }]).map((i) => i.s))
      .toEqual(["AJ BENEFICIAMENTO TEXTIL LTDAEM 8037 ECO", "3.520,00", "3.520,00"]);
    expect(separarItens([{ s: "600 400 400 200", x: 100, xf: 200 }]).map((i) => i.s)).toEqual(["600", "400", "400", "200"]);
    expect(separarItens([{ s: "INATIVO 200 200", x: 17, xf: 120 }]).map((i) => i.s)).toEqual(["INATIVO", "200", "200"]);
  });
});

describe("PDF real de 12 meses (página girada)", () => {
  const caminho = process.env.RELATORIO_12_PDF;
  it.skipIf(!caminho)("lê os 76 clientes e bate o total geral", async () => {
    const { readFileSync } = await import("node:fs");
    const { extrairLinhasPdf } = await import("@/lib/importacao/pdf");
    const { paginas } = await extrairLinhasPdf(readFileSync(caminho!));
    const r = lerRelatorioVendas(paginas);
    expect(r.meses).toHaveLength(12);
    expect(r.clientes).toHaveLength(76);
    expect(r.clientes.reduce((s, c) => s + c.produtos.length, 0)).toBe(1117);
    expect(r.totalGeral?.total).toBe(173685706.77);
    expect(r.avisos).toEqual([]);
    expect(r.ignoradas).toEqual([]);
  }, 300000);
});
