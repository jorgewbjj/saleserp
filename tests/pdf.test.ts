import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extrairTextoPdf } from "@/lib/importacao/pdf";
import { lerFaturamento } from "@/lib/importacao/parsers";

describe("PDF de exemplo", () => {
  it("extrai linhas e reconhece as notas", async () => {
    const { texto, paginas } = await extrairTextoPdf(readFileSync("exemplos/faturamento-exemplo.pdf"));
    expect(paginas).toBe(1);
    const r = lerFaturamento(texto, { anoPadrao: 2026, codigosVendedor: ["MAURO", "SANDRO", "GB"] });
    expect(r.linhas.map((l) => l.valor)).toEqual([37120, 67576.2, 14259]);
    expect(r.linhas[2]).toMatchObject({ cliente: "TEXTIL NOVA LTDA", vendedorCodigo: "GB", numeroNota: "123458" });
  });
});
