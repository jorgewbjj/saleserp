import { describe, expect, it } from "vitest";
import { buscarDolar } from "../src/lib/dolar";

const resp = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;

describe("buscarDolar", () => {
  it("usa a AwesomeAPI quando responde", async () => {
    const f = (async () => resp({ USDBRL: { bid: "5.3310", ask: "5.3321" } })) as unknown as typeof fetch;
    expect(await buscarDolar(f)).toEqual({ valor: 5.3321, fonte: "awesomeapi" });
  });
  it("cai para a PTAX do Banco Central se a AwesomeAPI falhar", async () => {
    const f = (async (url: string) =>
      url.includes("awesomeapi") ? resp({}, false) : resp({ value: [{ cotacaoVenda: 5.2981 }] })) as unknown as typeof fetch;
    expect(await buscarDolar(f)).toEqual({ valor: 5.2981, fonte: "bcb-ptax" });
  });
  it("devolve null se as duas fontes falharem (mantém o último valor)", async () => {
    const f = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await buscarDolar(f)).toBeNull();
  });
});
