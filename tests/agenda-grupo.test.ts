import { describe, expect, it } from "vitest";
import { ehComandoGrupo, gruposDe, tabelasDe, legendaAgenda, type DadosGrade } from "../src/lib/telegram/agenda-grupo";

const dias = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"].map((nome, i) => ({
  chave: `2026-12-${String(7 + i).padStart(2, "0")}`, nome, ddmm: `${String(7 + i).padStart(2, "0")}/12`, util: true, feriado: null, hoje: i === 3,
}));

describe("agenda no grupo", () => {
  it("reconhece /grupo com e sem @ do bot", () => {
    expect(ehComandoGrupo("/grupo")).toBe(true);
    expect(ehComandoGrupo("/grupo@HanierBot")).toBe(true);
    expect(ehComandoGrupo("/GRUPO ")).toBe(true);
    expect(ehComandoGrupo("/grupos")).toBe(false);
    expect(ehComandoGrupo("quero o grupo")).toBe(false);
  });

  it("divide as pessoas em tabelas equilibradas", () => {
    expect(gruposDe([...Array(11).keys()], 6).map((g) => g.length)).toEqual([6, 5]);
    expect(gruposDe([...Array(4).keys()], 6).map((g) => g.length)).toEqual([4]);
  });

  it("vendedores em cima, técnicos e laboratório na tabela de baixo", () => {
    const ps = [
      { nome: "Mauro", tipo: "VENDEDOR" }, { nome: "Daniel", tipo: "TECNICO" }, { nome: "Sandro", tipo: "VENDEDOR" },
      { nome: "Andreza", tipo: "LABORATORIO" }, { nome: "Beto", tipo: "VENDEDOR" },
    ];
    expect(tabelasDe(ps).map((t) => t.map((p) => p.nome))).toEqual([["Mauro", "Sandro", "Beto"], ["Daniel", "Andreza"]]);
  });

  it("legenda lista só as visitas de hoje, sem valores, e escapa HTML", () => {
    const d: DadosGrade = {
      dias, titulo: "Semana",
      pessoas: [{ id: "a", nome: "Mauro Silva", tipo: "VENDEDOR" }, { id: "b", nome: "Beto", tipo: "TECNICO" }],
      celulas: {
        "a|2026-12-10": [{ id: "1", descricao: "Malwee <SC>", assunto: "cobrança", clienteId: null }],
        "b|2026-12-09": [{ id: "2", descricao: "Karsten", assunto: null, clienteId: null }],
      },
    };
    const s = legendaAgenda(d);
    expect(s).toContain("quinta, 10/12");
    expect(s).toContain("<b>Mauro</b>: Malwee &lt;SC&gt; (cobrança)");
    expect(s).not.toContain("Karsten");
    expect(s.length).toBeLessThanOrEqual(1024);
  });
});
