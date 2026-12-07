import { describe, expect, it } from "vitest";
import { nomeCliente, sugerirNomeCurto, sugerirNomesCurtos } from "../src/lib/nome-curto";

describe("nome curto do cliente", () => {
  it("tira LTDA, S/A, INDUSTRIA, TEXTIL e afins", () => {
    expect(sugerirNomeCurto("JH INDUSTRIA TEXTIL LTDA.")).toBe("JH");
    expect(sugerirNomeCurto("TEXTIL ALFAVILLE S/A")).toBe("ALFAVILLE");
    expect(sugerirNomeCurto("CIA. DE MALHAS BETAMAR S.A.")).toBe("BETAMAR");
    expect(sugerirNomeCurto("Confecções Gamaflor Ltda - ME")).toBe("GAMAFLOR");
    expect(sugerirNomeCurto("IND. E COM. DE MALHAS ÔMEGA EIRELI")).toBe("ÔMEGA");
  });
  it("junta letras soltas do começo", () => {
    expect(sugerirNomeCurto("J.H. INDUSTRIA TEXTIL LTDA")).toBe("JH");
    expect(sugerirNomeCurto("K R B MALHAS LTDA")).toBe("KRB");
  });
  it("se tudo for genérico, usa o nome original", () => {
    expect(sugerirNomeCurto("INDUSTRIA TEXTIL LTDA")).toBe("INDUSTRIA");
  });
  it("não repete: acrescenta a palavra seguinte", () => {
    const r = sugerirNomesCurtos([
      { id: "1", razaoSocial: "ZETA MALHAS LTDA" },
      { id: "2", razaoSocial: "ZETA NORTE CONFECCOES LTDA" },
      { id: "3", razaoSocial: "ORION TEXTIL LTDA" },
    ]);
    expect(r.get("1")).toBe("ZETA");
    expect(r.get("2")).toBe("ZETA NORTE");
    expect(r.get("3")).toBe("ORION");
  });
  it("nomes quase iguais: cidade e depois número", () => {
    const r = sugerirNomesCurtos([
      { id: "1", razaoSocial: "ZETA LTDA", cidade: "Blumenau" },
      { id: "2", razaoSocial: "ZETA S/A", cidade: "Joinville" },
      { id: "3", razaoSocial: "ZETA EIRELI" },
    ]);
    expect(new Set(r.values()).size).toBe(3);
    expect(r.get("1")).toBe("ZETA");
    expect(r.get("2")).toBe("ZETA JOINVILLE");
    expect(r.get("3")).toBe("ZETA 2");
  });
  it("respeita nomes já usados por outros clientes", () => {
    const r = sugerirNomesCurtos([{ id: "1", razaoSocial: "ORION AZUL TEXTIL LTDA" }], ["Orion"]);
    expect(r.get("1")).toBe("ORION AZUL");
  });
  it("mostra o curto ou a razão social", () => {
    expect(nomeCliente({ razaoSocial: "ORION TEXTIL LTDA", nomeCurto: "ORION" })).toBe("ORION");
    expect(nomeCliente({ razaoSocial: "ORION TEXTIL LTDA", nomeCurto: " " })).toBe("ORION TEXTIL LTDA");
    expect(nomeCliente({ razaoSocial: "ORION TEXTIL LTDA" })).toBe("ORION TEXTIL LTDA");
  });
});
