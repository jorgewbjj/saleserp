import { describe, expect, it } from "vitest";
import { juntarProdutos, separarProdutos } from "@/lib/lista-produtos";

describe("lista de produtos do Planejamento", () => {
  it("separa por ponto e vírgula e ignora vazios", () => {
    expect(separarProdutos("A; B ;; C")).toEqual(["A", "B", "C"]);
    expect(separarProdutos(null)).toEqual([]);
    expect(separarProdutos("PRODUTO ANTIGO")).toEqual(["PRODUTO ANTIGO"]);
  });
  it("junta sem repetir e devolve null quando vazio", () => {
    expect(juntarProdutos(["HANIERCRON", "hanîercron", "RED 2010"])).toBe("HANIERCRON; RED 2010");
    expect(juntarProdutos([])).toBeNull();
    expect(juntarProdutos(["X;Y"])).toBe("X,Y");
  });
});
