import { describe, expect, it } from "vitest";
import { ehCorante, lerLinha, linhaDoProduto, whereLinha } from "@/lib/linha-produto";

describe("linha de produto", () => {
  it("corantes pelas marcas e pelos pretos vendidos pelo nome", () => {
    for (const d of ["HANIERCRON AMARELO GD ULTRA", "HANIERSPERSE MARINHO AE-SN", "HANIERDIRECT PRETO VSF", "PRETO ENXOFRE 360%", "PRETO ACIDO MRX 125%", "hanierCron rubi gdn"])
      expect(ehCorante(d), d).toBe(true);
  });
  it("auxiliares: todo o resto, inclusive RED 20xx", () => {
    for (const d of ["SOFT 4085 M", "EM 8037 ECO", "RED 2088", "RED 2095 ESP", "TS 1007 M", "OLEO MAMONA 40 EO", "DP FE 5062 C"])
      expect(linhaDoProduto(d), d).toBe("auxiliares");
  });
  it("filtro do banco", () => {
    expect(whereLinha(null)).toEqual({});
    expect(whereLinha("corantes").produto?.OR?.length).toBeGreaterThan(1);
    expect(whereLinha("auxiliares").produto?.NOT).toBeTruthy();
    expect(lerLinha("corantes")).toBe("corantes");
    expect(lerLinha("x")).toBeNull();
  });
});
