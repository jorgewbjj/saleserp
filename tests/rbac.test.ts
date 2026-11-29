import { describe, expect, it } from "vitest";
import { pode } from "@/lib/rbac";

describe("permissões", () => {
  it("vendedor não vê margem nem gerencia usuários", () => {
    const v = { papel: "VENDEDOR" as const, permissoesExtra: [], permissoesRemovidas: [] };
    expect(pode(v, "cliente.ver")).toBe(true);
    expect(pode(v, "margem.ver")).toBe(false);
    expect(pode(v, "usuario.gerenciar")).toBe(false);
  });
  it("exceções por usuário somam e retiram", () => {
    const v = { papel: "VENDEDOR" as const, permissoesExtra: ["margem.ver"], permissoesRemovidas: ["cliente.editar"] };
    expect(pode(v, "margem.ver")).toBe(true);
    expect(pode(v, "cliente.editar")).toBe(false);
  });
  it("só admin gerencia usuários", () => {
    expect(pode({ papel: "DIRETOR", permissoesExtra: [], permissoesRemovidas: [] }, "usuario.gerenciar")).toBe(false);
    expect(pode({ papel: "ADMIN", permissoesExtra: [], permissoesRemovidas: [] }, "usuario.gerenciar")).toBe(true);
  });
});
