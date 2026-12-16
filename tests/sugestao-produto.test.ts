import { describe, expect, it } from "vitest";
import { aplicar, indexar, sugerir, trechosAntesDoCursor } from "@/lib/sugestao-produto";

const idx = indexar(["HANIERCRON RED 3BS", "HANIERCRON AMARELO 4G", "HANIERSPERSE AZUL", "PRETO ENXOFRE", "PRETO ACIDO", "RED 2010", "SABÃO NEUTRO"]);
const fim = (s: string) => sugerir(idx, s, s.length);

describe("sugestão de produto", () => {
  it("sugere pelo começo do nome, sem acento e sem caixa", () => {
    expect(fim("hanierc")?.nomes).toEqual(["HANIERCRON RED 3BS", "HANIERCRON AMARELO 4G"]);
    expect(fim("sabao")?.nomes).toEqual(["SABÃO NEUTRO"]);
  });
  it("usa várias palavras quando combinam", () => {
    const s = fim("cliente quer preto enx");
    expect(s?.nomes).toEqual(["PRETO ENXOFRE"]);
    expect(s?.trecho.texto).toBe("preto enx");
  });
  it("cai para a última palavra quando o trecho longo não combina", () => {
    expect(fim("levar amostra de hanierspe")?.nomes).toEqual(["HANIERSPERSE AZUL"]);
  });
  it("palavra do meio do nome só com 4+ letras", () => {
    expect(fim("amare")?.nomes).toEqual(["HANIERCRON AMARELO 4G"]);
    expect(fim("azu")).toBeNull();
  });
  it("não sugere com menos de 3 letras, no meio da palavra ou nome já completo", () => {
    expect(fim("pr")).toBeNull();
    expect(sugerir(idx, "pretox", 3)).toBeNull();
    expect(fim("RED 2010")).toBeNull();
  });
  it("não junta palavras através de vírgula ou linha", () => {
    expect(trechosAntesDoCursor("preto, enx", 10).map((t) => t.texto)).toEqual(["enx"]);
  });
  it("troca só o trecho digitado e põe espaço", () => {
    const v = "quer preto enx amanhã";
    const s = sugerir(idx, v, 14)!;
    expect(aplicar(v, s.trecho, "PRETO ENXOFRE")).toEqual({ valor: "quer PRETO ENXOFRE amanhã", cursor: 19 });
    const w = "hanierc";
    expect(aplicar(w, fim(w)!.trecho, "HANIERCRON RED 3BS").valor).toBe("HANIERCRON RED 3BS ");
  });
});
