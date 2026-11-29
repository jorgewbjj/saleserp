import { describe, expect, it } from "vitest";
import { dataUTC, diasUteisDoMes, ehDiaUtil, pascoa } from "@/lib/dias-uteis";

describe("calendário", () => {
  it("calcula a Páscoa", () => {
    expect(pascoa(2026).toISOString().slice(0, 10)).toBe("2026-04-05");
    expect(pascoa(2023).toISOString().slice(0, 10)).toBe("2023-04-09");
  });
  it("Carnaval e Corpus Christi são folga", () => {
    expect(ehDiaUtil(dataUTC(2026, 2, 16))).toBe(false);
    expect(ehDiaUtil(dataUTC(2026, 2, 17))).toBe(false);
    expect(ehDiaUtil(dataUTC(2026, 6, 4))).toBe(false);
  });
  it("20/11 só é feriado a partir de 2026", () => {
    expect(ehDiaUtil(dataUTC(2025, 11, 20))).toBe(true);
    expect(ehDiaUtil(dataUTC(2026, 11, 20))).toBe(false);
  });
  it("conta dias úteis de setembro/2022 até o dia 14", () => {
    // Set/2022: 21 dias úteis (7/9 feriado); até 14/09 = 9
    expect(diasUteisDoMes(2022, 9, dataUTC(2022, 9, 14))).toEqual({ total: 21, decorridos: 9 });
  });
  it("respeita dias extras (férias coletivas)", () => {
    const extras = new Set(["2026-12-17", "2026-12-18"]);
    expect(ehDiaUtil(dataUTC(2026, 12, 17), extras)).toBe(false);
  });
});
