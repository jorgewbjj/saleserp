import { describe, expect, it } from "vitest";
import { detectarRitmo, lerMesesSazonal, lerRespostaRitmo, situacaoRitmo, textoRitmo } from "../src/lib/ritmo-compra";
import { separarPorItem } from "../src/lib/telegram/ritmo-aviso";
import { idxMes } from "../src/lib/produtos";

const m = (ano: number, mes: number) => idxMes(ano, mes);
const disp = (de: number, ate: number) => new Set(Array.from({ length: ate - de + 1 }, (_, i) => de + i));
const tudo = disp(m(2023, 1), m(2026, 12));

describe("detectarRitmo", () => {
  it("mensal", () => {
    expect(detectarRitmo([1, 2, 3, 4, 5, 6])).toEqual({ tipo: "ciclo", ciclo: 1 });
  });
  it("de 2 em 2 meses, mesmo com um intervalo fora", () => {
    expect(detectarRitmo([0, 2, 4, 7, 9, 11])).toEqual({ tipo: "ciclo", ciclo: 2 });
  });
  it("de 3 em 3 meses", () => {
    expect(detectarRitmo([0, 3, 6, 9, 12])).toEqual({ tipo: "ciclo", ciclo: 3 });
  });
  it("sazonal mar–mai em 2 anos", () => {
    expect(detectarRitmo([m(2025, 3), m(2025, 5), m(2026, 3), m(2026, 4)])).toEqual({ tipo: "sazonal", meses: [3, 4, 5] });
  });
  it("sazonal que vira o ano (nov–jan)", () => {
    expect(detectarRitmo([m(2024, 11), m(2025, 1), m(2025, 12), m(2026, 1)])).toEqual({ tipo: "sazonal", meses: [11, 12, 1] });
  });
  it("trimestral não vira sazonal", () => {
    expect(detectarRitmo([m(2025, 1), m(2025, 4), m(2025, 7), m(2025, 10), m(2026, 1)])).toEqual({ tipo: "ciclo", ciclo: 3 });
  });
  it("poucas compras ou sem padrão: sem ritmo", () => {
    expect(detectarRitmo([1, 2])).toBeNull();
    expect(detectarRitmo([0, 1, 7, 8, 20, 21])).toBeNull();
    expect(detectarRitmo([0, 10, 20])).toBeNull();
  });
});

describe("situacaoRitmo", () => {
  it("bimestral: em dia até passar o mês esperado", () => {
    const c = [m(2026, 3), m(2026, 5), m(2026, 7), m(2026, 9)];
    // Dezembro em andamento: out e nov completos sem compra = 2 = ciclo → atrasado (esperado em nov)
    expect(situacaoRitmo(c, tudo, m(2026, 12), false)).toMatchObject({ estado: "atrasado", esperado: m(2026, 11), semCompra: 2 });
    // Novembro em andamento: só outubro completo → em dia
    expect(situacaoRitmo(c, tudo, m(2026, 11), false)).toMatchObject({ estado: "em_dia", semCompra: 1 });
  });
  it("mensal: alerta depois de um mês inteiro sem compra", () => {
    const c = [m(2026, 6), m(2026, 7), m(2026, 8), m(2026, 9), m(2026, 10)];
    expect(situacaoRitmo(c, tudo, m(2026, 11), false)!.estado).toBe("em_dia");
    expect(situacaoRitmo(c, tudo, m(2026, 12), false)!.estado).toBe("atrasado");
  });
  it("mês sem dados não conta como falta", () => {
    const c = [m(2026, 6), m(2026, 7), m(2026, 8), m(2026, 9), m(2026, 10)];
    const d = new Set(tudo); d.delete(m(2026, 11));
    expect(situacaoRitmo(c, d, m(2026, 12), false)!.estado).toBe("em_dia");
  });
  it("parado há muito tempo vira perdido", () => {
    const c = [m(2024, 1), m(2024, 2), m(2024, 3), m(2024, 4)];
    expect(situacaoRitmo(c, tudo, m(2026, 1), false)!.estado).toBe("perdido");
  });
  it("sazonal: época chegando, depois atrasado, depois em dia", () => {
    const c = [m(2024, 3), m(2024, 4), m(2025, 3), m(2025, 5)];
    expect(situacaoRitmo(c, tudo, m(2026, 2), false)).toMatchObject({ estado: "epoca_chegando", esperado: m(2026, 3) });
    expect(situacaoRitmo(c, tudo, m(2026, 3), false)!.estado).toBe("epoca_chegando");
    expect(situacaoRitmo(c, tudo, m(2026, 4), false)).toMatchObject({ estado: "atrasado", esperado: m(2026, 3) });
    expect(situacaoRitmo([...c, m(2026, 4)], tudo, m(2026, 5), false)!.estado).toBe("em_dia");
    expect(situacaoRitmo(c, tudo, m(2026, 9), false)).toMatchObject({ estado: "em_dia", esperado: m(2027, 3) });
  });
  it("texto", () => {
    expect(textoRitmo({ tipo: "ciclo", ciclo: 1 })).toBe("todo mês");
    expect(textoRitmo({ tipo: "ciclo", ciclo: 3 })).toBe("a cada 3 meses");
    expect(textoRitmo({ tipo: "sazonal", meses: [11, 12, 1] })).toBe("sazonal: nov–jan");
  });
});

describe("resposta do vendedor", () => {
  it("lê cada jeito de dizer o ritmo", () => {
    expect(lerRespostaRitmo("ok")).toEqual({ tipo: "confirma" });
    expect(lerRespostaRitmo("Sim, está certo")).toEqual({ tipo: "confirma" });
    expect(lerRespostaRitmo("compra a cada 3 meses")).toEqual({ tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 3 } });
    expect(lerRespostaRitmo("de 2 em 2 meses")).toEqual({ tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 2 } });
    expect(lerRespostaRitmo("bimestral")).toEqual({ tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 2 } });
    expect(lerRespostaRitmo("compra todo mês")).toEqual({ tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 1 } });
    expect(lerRespostaRitmo("é sazonal, de março a maio")).toEqual({ tipo: "ritmo", ritmo: { tipo: "sazonal", meses: [3, 4, 5] } });
    expect(lerRespostaRitmo("parou de usar")).toEqual({ tipo: "sem_aviso" });
    expect(lerRespostaRitmo("trocou de fornecedor")).toEqual({ tipo: "sem_aviso" });
    expect(lerRespostaRitmo("vou ver com ele")).toBeNull();
  });
  it("meses sazonais virando o ano", () => {
    expect(lerMesesSazonal("nov a jan")).toEqual([11, 12, 1]);
    expect(lerMesesSazonal("dezembro")).toEqual([12]);
  });
  it("separa a resposta por item", () => {
    expect([...separarPorItem("1 ok, 2 a cada 3 meses\n3 - parou de usar", 3)]).toEqual([[1, "ok"], [2, "a cada 3 meses"], [3, "parou de usar"]]);
    expect([...separarPorItem("1 ok 2 de 2 em 2 meses", 2)]).toEqual([[1, "ok"], [2, "de 2 em 2 meses"]]);
    expect([...separarPorItem("compra a cada 2 meses", 1)]).toEqual([[1, "compra a cada 2 meses"]]);
    expect([...separarPorItem("o 2 é sazonal de mar a mai", 3)]).toEqual([[2, "é sazonal de mar a mai"]]);
    expect(separarPorItem("compra a cada 2 meses", 3).size).toBe(0);
  });
});
