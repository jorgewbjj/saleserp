import { describe, expect, it } from "vitest";
import { gerarXlsx } from "@/lib/xlsx";
import { lerPlanilhaAniversarios, nomeProprio, sugerirCliente, tipoEmpresa } from "@/lib/importacao/aniversarios";

const d = (m: number, dia: number) => new Date(Date.UTC(2010, m - 1, dia));

describe("planilha de aniversários", () => {
  it("lê empresa, contato e data, agrupa por empresa e ignora quem não tem data", () => {
    const buf = gerarXlsx("Lista", [{ titulo: "Representante" }, { titulo: "EMPRESA" }, { titulo: "CONTATO" }, { titulo: "Data", tipo: "data" }], [
      ["Fred", "CEDROS ", "TITO HOBOLT", d(1, 1)],
      [null, "FORLIN", "ANIVERSÁRIO DA EMPRESA", d(1, 2)],
      ["Fred", "Cedros", "Paula", d(5, 28)],
      ["Fred", "Cedros", "Paula", d(5, 28)],
      ["Sandro", "", "RICARDO J. DE PAULA", d(1, 6)],
      ["Fred", "ZANOTTI", "VLADEMIR", null],
      ["Humberto", "EX-MALWEE", "JOÃO DA SILVA", new Date(Date.UTC(2012, 1, 29))],
    ]);
    const p = lerPlanilhaAniversarios(buf);
    expect(p.semData).toBe(1);
    const cedros = p.grupos.find((g) => g.chave === "CEDROS")!;
    expect(cedros.pessoas).toEqual([{ nome: "Tito Hobolt", dia: 1, mes: 1 }, { nome: "Paula", dia: 28, mes: 5 }]);
    expect(p.grupos.find((g) => g.chave === "FORLIN")!.pessoas[0].nome).toBe("Aniversário da empresa");
    expect(p.grupos.find((g) => g.chave === "")!.tipo).toBe("sem");
    expect(p.grupos.find((g) => g.chave === "EX MALWEE")).toMatchObject({ tipo: "ex", pessoas: [{ nome: "João da Silva (EX-MALWEE)", dia: 29, mes: 2 }] });
  });

  it("classifica empresas e nomes", () => {
    expect(tipoEmpresa("HANIER EX")).toBe("ex");
    expect(tipoEmpresa("HANIER SUL")).toBe("interna");
    expect(tipoEmpresa("ROVITEX EX")).toBe("ex");
    expect(tipoEmpresa("APOSENTADO")).toBe("ex");
    expect(tipoEmpresa("Malwee")).toBe("normal");
    expect(nomeProprio("SUELY BERTOLAZZI (LOIRA)")).toBe("Suely Bertolazzi (Loira)");
    expect(nomeProprio("Zé Carlos")).toBe("Zé Carlos");
  });

  it("casa o nome da planilha com o cadastro", () => {
    const cs = [
      { id: "1", razaoSocial: "BRANDILI TEXTIL LTDA", nomeFantasia: null },
      { id: "2", razaoSocial: "CIA HERING", nomeFantasia: null },
      { id: "3", razaoSocial: "LIVE ROUPAS ESPORTIVAS LTDA.", nomeFantasia: null },
      { id: "4", razaoSocial: "LIVE TEXTIL LTDA", nomeFantasia: null },
      { id: "5", razaoSocial: "XPTO SA", nomeFantasia: "Malwee" },
    ];
    expect(sugerirCliente("Brandili", cs)).toMatchObject({ tipo: "provavel", cliente: { id: "1" } });
    expect(sugerirCliente("HERING", cs)).toMatchObject({ tipo: "provavel", cliente: { id: "2" } });
    expect(sugerirCliente("MALWEE ", cs)).toMatchObject({ tipo: "exato", cliente: { id: "5" } });
    expect(sugerirCliente("LIVE", cs)).toMatchObject({ tipo: "duvida" });
    expect(sugerirCliente("CEDROS", cs)).toEqual({ tipo: "nenhum" });
  });
});
