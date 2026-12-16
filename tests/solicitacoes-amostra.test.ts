import { describe, expect, it } from "vitest";
import { ehRelatorioSolicitacoes, lerRelatorioSolicitacoes, situacaoDoResultado, textoResultado } from "@/lib/importacao/solicitacoes-amostra";
import { acharCliente } from "@/lib/amostras-solicitacoes";
import type { LinhaPos } from "@/lib/importacao/pdf";

const L = (...p: [string, number, number][]): LinhaPos => p.map(([s, x, xf]) => ({ s, x, xf }));
const cab = [
  L(["MATRIZ", 24, 62], ["BASE:", 619, 650], ["15/12/2026", 656, 706]),
  L(["RELATORIO DE SOLICITAÇÕES DE AMOSTRA DE 19/04/2026 A 15/12/2026", 24, 377], ["FECHAMENTO:", 386, 459]),
  L(["REPRESENTANTE:", 22, 113], ["REGIAO TESTE", 116, 180]),
  L(["NRO", 22, 40], ["DATA", 54, 76], ["CLIENTE", 102, 136], ["SOLICITANTE", 227, 280], ["PRODUTO", 303, 343], ["QTDE", 484, 507], ["RESULTADO", 514, 563], ["DATA", 686, 707], ["VALI.", 734, 754], ["NO", 782, 794]),
];
const linha = (nro: string, data: string, cli: string, sol: string, prod: string, qt: string, res?: string, dres?: string, val = "01/01/2027") => L(
  [nro, 22, 49], [data, 54, 94], [cli, 102, 140], [sol, 229, 311], [prod, 303, 360], [qt, 507 - qt.length * 4, 507],
  ...(res ? [[res, 515, 609] as [string, number, number]] : []), ...(dres ? [[dres, 686, 726] as [string, number, number]] : []), [val, 734, 774],
);

describe("relatório de solicitações de amostra", () => {
  const paginas = [
    [...cab,
      linha("000101", "07/07/2026", "CLIENTE A", "VENDEDOR1", "PRODUTO X 100", "5,00", "AN-CLIENTE TESTANDO", "30/11/2026", "25/11/2026"),
      linha("000101", "07/07/2026", "CLIENTE A", "VENDEDOR1", "PRODUTO Y 200", "230,00", "AN-CLIENTE TESTANDO", "30/11/2026"),
      // solicitante comprido passa por cima da coluna do produto
      linha("000102", "02/12/2026", "CLIENTE B", "VEND2/VEND3", "PT 312", "0,05"),
    ],
    [...cab, L(["1", 216, 226], ["235,05", 476, 507]), L(["1", 216, 226]), L(["AN-CLIENTE TESTANDO", 24, 115], ["2", 216, 231]), L(["2", 216, 231])],
  ];

  it("reconhece o formato e lê as linhas", () => {
    expect(ehRelatorioSolicitacoes(paginas)).toBe(true);
    const r = lerRelatorioSolicitacoes(paginas);
    expect(r).toMatchObject({ periodoInicio: "2026-04-19", periodoFim: "2026-12-15", base: "2026-12-15", representante: "REGIAO TESTE" });
    expect(r.itens).toHaveLength(3);
    expect(r.itens[0]).toEqual({ numero: "000101", data: "2026-07-07", cliente: "CLIENTE A", solicitante: "VENDEDOR1", produto: "PRODUTO X 100", quantidade: 5, resultado: "AN-CLIENTE TESTANDO", dataResultado: "2026-11-30", validade: "2026-11-25" });
    expect(r.itens[1].quantidade).toBe(230);
    expect(r.itens[2]).toMatchObject({ solicitante: "VEND2/VEND3", produto: "PT 312", quantidade: 0.05, resultado: null, dataResultado: null, validade: "2027-01-01" });
  });

  it("lê o resumo do fim para conferir", () => {
    expect(lerRelatorioSolicitacoes(paginas).resumo).toEqual({ linhas: 3, quantidade: 235.05 });
  });

  it("situação a partir do resultado", () => {
    expect(situacaoDoResultado(null).status).toBe("ENVIADA");
    expect(situacaoDoResultado("AN-CLIENTE TESTANDO").status).toBe("EM_TESTE");
    expect(situacaoDoResultado("AP-APROVADO").status).toBe("APROVADA");
    expect(situacaoDoResultado("RE-REPROVADO").status).toBe("REPROVADA");
    expect(situacaoDoResultado("XX-QUALQUER COISA")).toEqual({ status: "EM_TESTE", reconhecido: false });
    expect(textoResultado("AN-CLIENTE TESTANDO")).toBe("Cliente testando");
  });

  it("acha o cliente pelo apelido salvo, pelo nome curto ou deixa para escolher", () => {
    const clientes = [
      { id: "1", razaoSocial: "EMPRESA ALFA TEXTIL LTDA", nomeFantasia: null, nomeCurto: "ALFA", apelidos: [], vendedorId: null },
      { id: "2", razaoSocial: "BETA BENEFICIAMENTO LTDA", nomeFantasia: null, nomeCurto: null, apelidos: ["BETA BENEF."], vendedorId: null },
    ];
    expect(acharCliente("ALFA", clientes)).toMatchObject({ cliente: { id: "1" }, como: "exato" });
    expect(acharCliente("BETA BENEF.", clientes)).toMatchObject({ cliente: { id: "2" }, como: "apelido" });
    expect(acharCliente("GAMA", clientes)).toMatchObject({ cliente: null });
  });

  it("não confunde com o relatório de acompanhamento", () => {
    expect(ehRelatorioSolicitacoes([[L(["RELATÓRIO DE ACOMPANHAMENTO DE 04/12/2026 A 31/12/2026", 27, 400])]])).toBe(false);
  });
});

describe("nome parecido do relatório de amostras", () => {
  const cli = (id: string, razaoSocial: string, nomeCurto: string | null = null) => ({ id, razaoSocial, nomeFantasia: null, nomeCurto, apelidos: [], vendedorId: null, grupo: null });
  const clientes = [
    cli("1", "SUL BENEFICIAMENTO DE MALHAS LTDA"),
    cli("2", "SUPER TNT INDUSTRIA LTDA"),
    cli("3", "TEXTIL ALFA BETA LTDA"),
    cli("4", "ALFA BETA COMERCIO LTDA"),
    cli("5", "CORES E TONS TINTURARIA LTDA"),
    cli("6", "OMEGA S/A", "OMEGA"),
  ];
  it("abreviação, letra trocada, palavras extras", () => {
    expect(acharCliente("SUL BENEF.", clientes)).toMatchObject({ cliente: { id: "1" }, como: "parecido" });
    expect(acharCliente("SUPPER TNT (JMS)", clientes)).toMatchObject({ cliente: { id: "2" } });
    expect(acharCliente("CORES E TONS", clientes)).toMatchObject({ cliente: { id: "5" } });
    expect(acharCliente("OMEGA - FILIAL", clientes)).toMatchObject({ cliente: { id: "6" } });
  });
  it("empate: fica o que mais compra", () => {
    expect(acharCliente("ALFA BETA", clientes, new Map([["4", 10], ["3", 500]]))).toMatchObject({ cliente: { id: "3" } });
    expect(acharCliente("ALFA BETA", clientes, new Map([["4", 900], ["3", 500]]))).toMatchObject({ cliente: { id: "4" } });
  });
  it("sem nada parecido = cliente novo", () => {
    expect(acharCliente("ZETA", clientes)).toMatchObject({ cliente: null });
  });
});
