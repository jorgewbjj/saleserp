import { describe, expect, it } from "vitest";
import { ultimaQuebra } from "../src/lib/acompanhamento";

const c = (...ms: number[]) => new Map(ms.map((m) => [m, { valor: 100 * m, qtd: m }]));
const disp = (de: number, ate: number) => new Set(Array.from({ length: ate - de + 1 }, (_, i) => de + i));

describe("ultimaQuebra", () => {
  it("acha quem comprava todo mês e parou", () => {
    const q = ultimaQuebra(c(1, 2, 3, 4), disp(1, 6), 4, 6, 3)!;
    expect(q).toMatchObject({ mes: 5, sequencia: 4, semCompra: 2, voltou: null, mediaValor: 250 });
  });
  it("marca quando falhou um mês e voltou", () => {
    expect(ultimaQuebra(c(1, 2, 3, 5), disp(1, 6), 4, 6, 3)).toMatchObject({ mes: 4, sequencia: 3, semCompra: 1, voltou: 5 });
  });
  it("ignora sequência curta", () => {
    expect(ultimaQuebra(c(3, 4), disp(1, 6), 4, 6, 3)).toBeNull();
  });
  it("mês sem dados importados é pulado", () => {
    const d = disp(1, 7); d.delete(5);
    expect(ultimaQuebra(c(1, 2, 3, 4), d, 5, 5, 3)).toBeNull();
    expect(ultimaQuebra(c(1, 2, 3, 4), d, 5, 7, 3)).toMatchObject({ mes: 6, ultimaCompra: 4, sequencia: 4, semCompra: 2 });
    expect(ultimaQuebra(c(1, 2, 3, 4, 6), d, 5, 7, 3)).toMatchObject({ mes: 7, sequencia: 5, semCompra: 1, voltou: null });
  });
});
