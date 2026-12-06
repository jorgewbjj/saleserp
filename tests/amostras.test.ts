import { describe, expect, it } from "vitest";
import { lerRelatorioAmostras } from "@/lib/importacao/amostras";
import type { LinhaPos } from "@/lib/importacao/pdf";

const L = (...p: [string, number, number?][]): LinhaPos => p.map(([s, x, w]) => ({ s, x, xf: x + (w ?? s.length * 5) }));

describe("relatório de amostras", () => {
  it("lê cliente, produtos e quantidades por mês", () => {
    const pag: LinhaPos[] = [
      L(["RELATÓRIO", 27], ["DE", 89], ["04/12/2026", 296], ["A", 348], ["31/12/2026", 358], ["TIPO", 489], ["CFOP:", 512], ["AMOSTRAS", 547]),
      L(["PRODUTO", 27], ["STATUS", 120], ["NOV", 164, 16], ["/", 182, 2], ["25", 187, 9], ["DEZ", 230, 16], ["/", 248, 2], ["26", 253, 9], ["TOTAL", 735, 26], ["MÉDIA", 791, 26]),
      L(["00116", 27], ["TEXTIL", 69], ["RIO", 110], ["DOS", 133], ["CEDROS", 160], ["LTDA", 210, 29], ["NUCLEO", 530], ["SUL", 579]),
      L(["2303", 27], ["FX", 51], ["PA", 63], ["9070", 77], ["EC", 100], ["(S)", 130], ["2", 240, 5], ["2", 746, 5], ["2", 802, 5]),
      L(["2092", 27], ["SOFT", 51], ["4003", 80], ["EC", 105], ["(A)", 130], ["1", 177, 5], ["3", 240, 5], ["4", 746, 5], ["2", 802, 5]),
      L(["4", 240, 5], ["6", 746, 5]),
    ];
    const r = lerRelatorioAmostras([pag]);
    expect(r.periodoInicio).toBe("2026-12-04");
    expect(r.meses).toEqual(["2025-11", "2026-12"]);
    expect(r.clientes).toHaveLength(1);
    expect(r.clientes[0]).toMatchObject({ codigo: "00116", nome: "TEXTIL RIO DOS CEDROS LTDA", representante: "NUCLEO SUL" });
    expect(r.clientes[0].itens).toEqual([
      { codigoProduto: "2303", produto: "FX PA 9070 EC", meses: { "2026-12": 2 }, total: 2 },
      { codigoProduto: "2092", produto: "SOFT 4003 EC", meses: { "2025-11": 1, "2026-12": 3 }, total: 4 },
    ]);
  });

  const caminho = process.env.AMOSTRAS_PDF;
  it.skipIf(!caminho)("PDF real", async () => {
    const { readFileSync } = await import("node:fs");
    const { extrairLinhasPdf } = await import("@/lib/importacao/pdf");
    const r = lerRelatorioAmostras((await extrairLinhasPdf(readFileSync(caminho!))).paginas);
    console.log(JSON.stringify(r, null, 1));
    expect(r.clientes.length).toBeGreaterThan(0);
  });
});
