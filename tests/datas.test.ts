import { describe, expect, it } from "vitest";
import { hojeBR, iso, segundaDaSemana } from "@/lib/datas";

describe("datas", () => {
  it("segunda da semana; sábado e domingo pulam para a próxima", () => {
    expect(iso(segundaDaSemana(new Date("2026-11-26T00:00:00Z")))).toBe("2026-11-23"); // quinta
    expect(iso(segundaDaSemana(new Date("2026-11-29T00:00:00Z")))).toBe("2026-11-30"); // domingo
    expect(iso(segundaDaSemana(new Date("2026-11-28T00:00:00Z")))).toBe("2026-11-30"); // sábado
  });
  it("hoje no fuso de São Paulo", () => {
    expect(iso(hojeBR(new Date("2026-11-30T02:00:00Z")))).toBe("2026-11-29");
  });
});
