import { describe, expect, it } from "vitest";
import type { LinhaPos } from "@/lib/importacao/pdf";
import { ehRelatorioPedidos, lerPedidosAbertos } from "@/lib/importacao/pedidos-abertos";

/** Linha a partir de [texto, x] (posições iguais às do relatório real; dados fictícios). */
const L = (...itens: [string, number][]): LinhaPos => itens.map(([s, x]) => ({ s, x, xf: x + s.length * 4 }));

const cabecalho = (pagina: number): LinhaPos[] => [
  L(["MATRIZ", 24], ["BASE:", 622], ["07/12/2026", 660]),
  L(["RELATÓRIO DE PEDIDOS EM ABERTO POR PERÍODO DE 07/12/2026 A 31/12/2026", 24]),
  L(["07/12/2026", 24], ["08:00:00", 72], ["FRETE ESPECIAL:", 156], ["REPRESENTANTE:", 352], ["NUCLEO SUL", 441], ["PAGINA:", 623], [String(pagina), 665]),
];
const cabPedido = L(["DT. FATUR.", 24], ["PED.", 75], ["DATA\\ HORA", 113], ["TIPO CFOP", 207], ["TRANSPORTADORA", 356], ["FRETE", 507], ["FINALIZADO", 543], ["STATUS", 681]);
const cabItens = L(["PRODUTO", 24], ["ONU\\RIS", 207], ["TIPO", 261], ["QTDE", 310], ["VALOR", 357], ["IPI", 419], ["TOTAL", 462], ["VOLUME", 498]);
const pedido = (data: string, num: string, status: string) =>
  L([data, 24], [num, 75], ["2026-12-0110:00:00", 113], ["VENDAS", 207], ["TRANSP X", 356], ["0,00", 518], ["SIM", 543], [status, 681]);
const item = (prod: string, qt: string, valor: string, ipi: string, total: string) =>
  L([prod, 24], ["NA \\", 207], [qt, 300], [valor, 349], [ipi, 404], [total, 452], ["1.000,00", 502], ["CT", 543], ["2", 602], ["0000012345", 681], ["2", 813]);

const paginas: LinhaPos[][] = [
  [
    ...cabecalho(1),
    L(["CLIENTE:", 24], ["00001", 83], ["TEXTIL ALFA LTDA", 122], ["BLUMENAU - SC", 543]),
    cabPedido,
    pedido("07/12/2026", "900001", "5 - BAIXADO"),
    cabItens,
    item("PROD A", "400,00", "2.000,00", "0,00", "2.000,00"),
    L(["Total Cliente", 207], ["400,00", 307], ["2.000,00", 354], ["0,00", 409], ["2.000,00", 456]),
    L(["CLIENTE:", 24], ["00002", 83], ["MALHAS BETA S/A", 122], ["POMERODE - SC", 543]),
    cabPedido,
    pedido("08/12/2026", "900002", "4 - IMPRESSO EM 07/12/2026 - 09:00"),
    cabItens,
    item("PROD B", "2.000,00", "15.000,00", "250,00", "15.250,00"),
    item("PROD C CONC", "1.000,00", "5.000,00", "100,00", "5.100,00"),
    L(["0000012399", 681], ["1", 813]),
    cabPedido,
    pedido("11/12/2026", "900003", "1 - SEM RESTRIÇÃO FINANCEIRA"),
  ],
  [
    ...cabecalho(2),
    cabItens,
    item("PROD D", "1.000,00", "10.000,00", "0,00", "10.000,00"),
    L(["Total Cliente", 207], ["4.000,00", 296], ["30.000,00", 345], ["350,00", 397], ["30.350,00", 448]),
    L(["Peso Bruto", 207], ["4.100,00", 296]),
    L(["Total Geral", 207], ["4.400,00", 296], ["32.000,00", 345], ["350,00", 397], ["32.350,00", 448]),
  ],
];

describe("Relatório de pedidos em aberto", () => {
  it("reconhece o relatório", () => {
    expect(ehRelatorioPedidos(paginas)).toBe(true);
    expect(ehRelatorioPedidos([[L(["RELATÓRIO DE VENDAS POR PRODUTO", 24])]])).toBe(false);
  });

  it("lê cabeçalho, pedidos e confere os totais", () => {
    const r = lerPedidosAbertos(paginas);
    expect(r).toMatchObject({ base: "2026-12-07", periodoInicio: "2026-12-07", periodoFim: "2026-12-31", representante: "NUCLEO SUL" });
    expect(r.avisos).toEqual([]);
    expect(r.pedidos.map((p) => [p.numero, p.data, p.clienteCodigo, p.valor, p.total, p.baixado])).toEqual([
      ["900001", "2026-12-07", "00001", 2000, 2000, true],
      ["900002", "2026-12-08", "00002", 20000, 20350, false],
      ["900003", "2026-12-11", "00002", 10000, 10000, false],
    ]);
    expect(r.pedidos[1]).toMatchObject({ cliente: "MALHAS BETA S/A", cidade: "POMERODE - SC", transportadora: "TRANSP X" });
    expect(r.pedidos[1].itens).toHaveLength(2);
  });

  it("avisa quando a soma não bate com o total do cliente", () => {
    const alterado = paginas.map((p) => p.map((l) => (l[0]?.s === "PROD D" ? item("PROD D", "1.000,00", "9.000,00", "0,00", "9.000,00") : l)));
    const r = lerPedidosAbertos(alterado);
    expect(r.avisos.length).toBeGreaterThan(0);
  });
});

describe("relatório de pedidos sem nenhum pedido", () => {
  // Posições iguais às do PDF real sem pedidos (o título vem sem "EM ABERTO")
  const vazio: LinhaPos[][] = [[
    L(["MATRIZ", 24], ["BASE:", 622], ["14/12/2026", 660]),
    L(["Informação", 754]),
    L(["RELATÓRIO DE PEDIDOS POR PERÍODO DE 14/12/2026 A 30/12/2026", 24]),
    L(["I", 731], ["Interna", 754]),
    L(["14/12/2026", 24], ["09:15:57", 72], ["FRETE ESPECIAL:", 156], ["REPRESENTANTE:", 352], ["NUCLEO SUL", 441], ["PAGINA:", 623], ["1", 665]),
    L(["0,00", 369], ["0,00", 472], ["0", 602], ["0", 813]),
    L(["Total Geral", 207], ["0,00", 316], ["0,00", 369], ["0,00", 413], ["0,00", 472], ["0", 604]),
    L(["Posições:", 75], ["0,0", 142], ["Peso Bruto", 207], ["0,00", 316]),
  ]];

  it("é reconhecido e marcado como vazio", () => {
    expect(ehRelatorioPedidos(vazio)).toBe(true);
    const rel = lerPedidosAbertos(vazio);
    expect(rel.pedidos).toHaveLength(0);
    expect(rel.vazio).toBe(true);
    expect(rel.periodoInicio).toBe("2026-12-14");
    expect(rel.periodoFim).toBe("2026-12-30");
    expect(rel.avisos).toHaveLength(0);
  });

  it("sem pedidos mas com Total Geral diferente de zero não é vazio (erro de leitura)", () => {
    const pag = vazio[0].map((l) => (l[0]?.s === "Total Geral"
      ? L(["Total Geral", 207], ["10,00", 316], ["500,00", 369], ["0,00", 413], ["500,00", 472])
      : l));
    expect(lerPedidosAbertos([pag]).vazio).toBe(false);
  });
});
