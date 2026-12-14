import { describe, expect, it } from "vitest";
import { agoraSP, ehCodigo, esc, interpretar, limitar, listar, minutosDe, naJanela } from "@/lib/telegram/formato";
import { novoCodigo } from "@/lib/telegram/vinculo";

describe("bot do Telegram: entender mensagens", () => {
  it("comandos com barra, com @bot e com argumento", () => {
    expect(interpretar("/faturado")).toEqual({ cmd: "faturado", arg: "" });
    expect(interpretar("/programado@SalesErpBot")).toEqual({ cmd: "programado", arg: "" });
    expect(interpretar("/cliente  Malwee Malhas ")).toEqual({ cmd: "cliente", arg: "Malwee Malhas" });
    expect(interpretar("/help")).toEqual({ cmd: "ajuda", arg: "" });
    expect(interpretar("/qualquer")).toEqual({ cmd: "ajuda", arg: "" });
  });
  it("frases simples", () => {
    expect(interpretar("Quanto faturamos no mês?")?.cmd).toBe("faturado");
    expect(interpretar("programado do Sandro")?.cmd).toBe("programado");
    expect(interpretar("aniversariantes de hoje")?.cmd).toBe("aniversariantes");
    expect(interpretar("minha agenda")?.cmd).toBe("agenda");
    expect(interpretar("tarefas do planejamento")?.cmd).toBe("tarefas");
    expect(interpretar("amostras")?.cmd).toBe("amostras");
    expect(interpretar("cliente Rovitex")).toEqual({ cmd: "cliente", arg: "Rovitex" });
    expect(interpretar("Bom dia")?.cmd).toBe("ajuda");
    expect(interpretar("xyz")).toBeNull();
  });
});

describe("bot do Telegram: textos", () => {
  it("escapa HTML", () => {
    expect(esc("A&B <Ltda>")).toBe("A&amp;B &lt;Ltda&gt;");
  });
  it("lista com limite e corta mensagem longa", () => {
    expect(listar([1, 2, 3], String, 2)).toBe("1\n2\n… e mais 1");
    const longo = Array.from({ length: 500 }, (_, i) => `linha ${i}`).join("\n");
    const r = limitar(longo, 1000);
    expect(r.length).toBeLessThan(1100);
    expect(r).toContain("lista cortada");
  });
});

describe("bot do Telegram: código e horários", () => {
  it("código de 8 caracteres sem letras ambíguas", () => {
    for (let i = 0; i < 50; i++) {
      const c = novoCodigo();
      expect(ehCodigo(c)).toBe(true);
      expect(c).not.toMatch(/[01OIL]/);
    }
    expect(ehCodigo("abcd2345")).toBe(true);
    expect(ehCodigo("ABCD")).toBe(false);
  });
  it("horários em São Paulo e janela do aviso", () => {
    expect(minutosDe("07:30")).toBe(450);
    expect(minutosDe("24:00")).toBeNull();
    // 10:30 UTC = 07:30 em São Paulo (UTC-3)
    expect(agoraSP(new Date("2026-12-07T10:30:00Z"))).toEqual({ dia: "2026-12-07", minutos: 450 });
    expect(naJanela(450, 450, 630)).toBe(true);
    expect(naJanela(449, 450, 630)).toBe(false);
    expect(naJanela(630, 450, 630)).toBe(false);
  });
});

describe("bot do Telegram: resposta da IA", async () => {
  const { htmlTelegram } = await import("@/lib/telegram/ia");
  it("mantém só negrito/itálico/código e escapa o resto", () => {
    expect(htmlTelegram("**Total** <b>R$ 10</b> <script>x</script> & A<B")).toBe("<b>Total</b> <b>R$ 10</b> &lt;script&gt;x&lt;/script&gt; &amp; A&lt;B");
    expect(htmlTelegram("## Título")).toBe("<b>Título</b>");
    expect(htmlTelegram("<b>aberto sem fechar")).toBe("aberto sem fechar");
  });
});

describe("bot do Telegram: bom dia uma vez só", () => {
  it("pergunta da programação só dá bom dia se for a 1ª mensagem do dia", async () => {
    const { textoPergunta } = await import("@/lib/telegram/agenda-dia");
    expect(textoPergunta(true)).toMatch(/Bom dia/);
    expect(textoPergunta(false)).not.toMatch(/bom dia/i);
    expect(textoPergunta(false)).toMatch(/programação de hoje/);
  });
  it("início do dia em São Paulo", async () => {
    const { inicioDoDiaSP } = await import("@/lib/telegram/avisos");
    expect(inicioDoDiaSP(new Date("2026-12-14T00:00:00Z")).toISOString()).toBe("2026-12-14T03:00:00.000Z");
  });
});
