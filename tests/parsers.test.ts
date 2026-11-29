import { describe, expect, it } from "vitest";
import { lerClientes, lerFaturamento, lerProgramacao } from "@/lib/importacao/parsers";
import { lerValorBR } from "@/lib/importacao/texto";

const op = { anoPadrao: 2022, codigosVendedor: ["MAURO", "SANDRO", "GB", "MADA"] };

describe("lerValorBR", () => {
  it("lê milhar e centavos", () => {
    expect(lerValorBR("R$ 5.387.242,93")).toBe(5387242.93);
    expect(lerValorBR("14.780")).toBe(14780);
    expect(lerValorBR("abc")).toBeNull();
  });
});

describe("lerFaturamento", () => {
  it("reconhece data, nota, cliente, vendedor e valor; ignora cabeçalho e total", () => {
    const texto = [
      "Relatório de Faturamento - Setembro/2022",
      "Data Nota Cliente Vendedor Valor",
      "14/09/2022 123456 MALWEE MALHAS LTDA MAURO 37.120,00",
      "14/09/22 123457 Rovitex Ind. Com. GB R$ 67.576,20",
      "Total 104.696,20",
    ].join("\n");
    const r = lerFaturamento(texto, op);
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[0]).toMatchObject({
      data: "2022-09-14", numeroNota: "123456", cliente: "MALWEE MALHAS LTDA", vendedorCodigo: "MAURO", valor: 37120,
    });
    expect(r.linhas[1]).toMatchObject({ cliente: "Rovitex Ind. Com.", vendedorCodigo: "GB", valor: 67576.2 });
    expect(r.ignoradas).toHaveLength(3);
  });
});

describe("lerProgramacao", () => {
  it("lê o formato da foto diária (cliente, dia/mês abreviado, valor)", () => {
    const r = lerProgramacao("GS 15/set 14.780\nNanete 15/set 395.366\nRovitex 21/set 67.576,20", op);
    expect(r.linhas.map((l) => [l.cliente, l.data, l.valor])).toEqual([
      ["GS", "2022-09-15", 14780],
      ["Nanete", "2022-09-15", 395366],
      ["Rovitex", "2022-09-21", 67576.2],
    ]);
  });
});

describe("lerClientes", () => {
  it("lê CNPJ, razão social, cidade e UF", () => {
    const r = lerClientes("12.345.678/0001-90 MARISOL S/A - Jaraguá do Sul SC SANDRO", op);
    expect(r.linhas[0]).toMatchObject({
      cnpj: "12345678000190", razaoSocial: "MARISOL S/A", cidade: "Jaraguá do Sul", uf: "SC", vendedorCodigo: "SANDRO",
    });
  });
});
