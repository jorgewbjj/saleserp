import { describe, expect, it } from "vitest";
import { chaveCliente, limparGrupo, somarPorGrupo } from "@/lib/grupos-cliente";

describe("grupos de clientes", () => {
  it("chave ignora maiúscula, acento e espaços; sem grupo usa o id", () => {
    expect(chaveCliente({ id: "a", grupo: " Grupo  Ábc " })).toBe(chaveCliente({ id: "b", grupo: "grupo abc" }));
    expect(chaveCliente({ id: "a", grupo: null })).toBe("a");
    expect(chaveCliente({ id: "a", grupo: "" })).toBe("a");
  });
  it("limpa o texto do grupo", () => {
    expect(limparGrupo("  x   y ")).toBe("x y");
    expect(limparGrupo("   ")).toBeNull();
  });
  it("soma por grupo e escolhe como principal o cliente que mais vendeu", () => {
    const cli = new Map([
      ["a", { id: "a", grupo: "G" }], ["b", { id: "b", grupo: "g" }], ["c", { id: "c", grupo: null }],
    ]);
    const m = somarPorGrupo([
      { clienteId: "a", valor: 10 }, { clienteId: "b", valor: 30 }, { clienteId: "a", valor: 25 }, { clienteId: "c", valor: 5 },
    ], cli);
    expect(m.size).toBe(2);
    const g = m.get(chaveCliente({ id: "a", grupo: "G" }))!;
    expect(g.valor).toBe(65);
    expect(g.principal).toBe("a");
    expect(g.membros.sort()).toEqual(["a", "b"]);
    expect(m.get("c")!.valor).toBe(5);
  });
});
