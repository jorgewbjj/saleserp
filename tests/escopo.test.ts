import { describe, expect, it } from "vitest";
import { escopoDoUsuario } from "../src/lib/escopo";

const base = { id: "u1", vendedorId: null as string | null, permissoesExtra: [] as string[], permissoesRemovidas: [] as string[] };

describe("escopoDoUsuario", () => {
  it("vendedor sem a permissão vê só a própria carteira", async () => {
    expect(await escopoDoUsuario({ ...base, papel: "VENDEDOR", vendedorId: "v1" })).toEqual({ tudo: false, vendedorIds: ["v1"] });
  });
  it("vendedor com 'dados.empresa_toda' marcada vê a empresa toda", async () => {
    expect(await escopoDoUsuario({ ...base, papel: "VENDEDOR", permissoesExtra: ["dados.empresa_toda"] })).toEqual({ tudo: true });
  });
  it("gerente vê tudo por padrão e perde se a permissão for retirada", async () => {
    expect(await escopoDoUsuario({ ...base, papel: "GERENTE" })).toEqual({ tudo: true });
    expect(await escopoDoUsuario({ ...base, papel: "GERENTE", vendedorId: "v2", permissoesRemovidas: ["dados.empresa_toda"] })).toEqual({ tudo: false, vendedorIds: ["v2"] });
  });
  it("administrador sempre vê tudo", async () => {
    expect(await escopoDoUsuario({ ...base, papel: "ADMIN", permissoesRemovidas: ["dados.empresa_toda"] })).toEqual({ tudo: true });
  });
});
