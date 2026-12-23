import { describe, expect, it } from "vitest";
import { alvoDoPedido, lerRefLista, numeracao, pedeAmostras, pedeMais, refLista } from "@/lib/telegram/amostras-lista";
import { falaDeResultado, lerPorNumero } from "@/lib/telegram/amostras-cobranca";

const hoje = new Date(Date.UTC(2026, 11, 23));

describe("pedido da lista de amostras pendentes", () => {
  it("reconhece o pedido", () => {
    for (const t of ["Quais amostras tenho pendentes?", "me manda as minhas amostras", "amostras pendentes", "amostras do Sandro", "tem alguma amostra pendente?", "quero atualizar as amostras"])
      expect(pedeAmostras(t), t).toBe(true);
  });
  it("não confunde com atualização, plano ou pergunta de resultado", () => {
    for (const t of ["a amostra da Karsten foi aprovada", "amostra da Malwee sem retorno", "levar amostra na Karsten", "quais amostras foram aprovadas?", "amostra da Karsten, cobrar dia 10/01", "quais clientes caíram?"])
      expect(pedeAmostras(t), t).toBe(false);
  });
  it("separa o vendedor ou cliente do pedido", () => {
    expect(alvoDoPedido("Quais são as amostras que estão pendentes pra eu atualizar?")).toBe("");
    expect(alvoDoPedido("me manda as amostras pendentes do Sandro")).toBe("sandro");
    expect(alvoDoPedido("amostras da Rio dos Cedros")).toBe("rio cedros");
  });
  it("mais", () => {
    expect(pedeMais("Mais")).toBe(true);
    expect(pedeMais("mais uma visita na Karsten")).toBe(false);
  });
});

describe("numeração da lista", () => {
  it("vai e volta na referência e junta páginas até a primeira", () => {
    const p1 = refLista(0, { tipo: "c", valor: "rio, sul: a" }, ["a", "b"]);
    const p2 = refLista(2, { tipo: "c", valor: "rio, sul: a" }, ["c"]);
    expect(lerRefLista(p1)).toEqual({ inicio: 0, filtro: { tipo: "c", valor: "rio, sul: a" }, ids: ["a", "b"] });
    const { mapa } = numeracao([p2, p1, refLista(0, { tipo: "minhas" }, ["x", "y", "z", "w"])]);
    expect([...mapa].sort()).toEqual([[1, "a"], [2, "b"], [3, "c"]]);
    expect(lerRefLista("amostra:abc")).toBeNull();
  });
});

describe("atualização por número (sem IA)", () => {
  it("lê várias de uma vez", () => {
    const r = lerPorNumero("1 aprovada, 2 em teste até 10/01, 3) reprovada, cor fraca\n4 - sem retorno", hoje);
    expect(r.map((x) => [x.n, x.u.status])).toEqual([[1, "APROVADA"], [2, "EM_TESTE"], [3, "REPROVADA"], [4, "SEM_RETORNO"]]);
    expect(r[1].u.cobrarEm?.toISOString().slice(0, 10)).toBe("2027-01-10");
  });
  it("não inventa sem resultado", () => {
    expect(lerPorNumero("10/01 na Karsten", hoje)).toEqual([]);
    expect(falaDeResultado("Karsten - apresentar TS 1079")).toBe(false);
  });
});
