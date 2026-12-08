import { describe, expect, it } from "vitest";
import { campoMeta, lerMetasForm, valorCampo } from "@/lib/metas";

describe("metas", () => {
  it("lê valores no formato brasileiro, vazio e zero viram sem meta", () => {
    const form: Record<string, string> = {
      [campoMeta(1, null)]: "11.433.000,00",
      [campoMeta(1, "v1")]: "1500000",
      [campoMeta(2, null)]: "0",
      [campoMeta(3, "v1")]: "R$ 250.000,5",
    };
    const { metas, erros } = lerMetasForm((n) => form[n] ?? null, ["v1"]);
    expect(erros).toEqual([]);
    expect(metas).toHaveLength(24);
    expect(metas.find((m) => m.mes === 1 && !m.vendedorId)?.valor).toBe(11433000);
    expect(metas.find((m) => m.mes === 1 && m.vendedorId === "v1")?.valor).toBe(1500000);
    expect(metas.find((m) => m.mes === 2 && !m.vendedorId)?.valor).toBeNull();
    expect(metas.find((m) => m.mes === 3 && m.vendedorId === "v1")?.valor).toBe(250000.5);
  });
  it("aponta valor inválido", () => {
    const { erros } = lerMetasForm((n) => (n === campoMeta(4, null) ? "abc" : null), []);
    expect(erros).toEqual(['04: "abc"']);
  });
  it("formata para o campo", () => {
    expect(valorCampo(11433000)).toBe("11.433.000,00");
    expect(valorCampo(null)).toBe("");
  });
});
