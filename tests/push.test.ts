import { describe, expect, it } from "vitest";
import { notificacaoDoHtml } from "../src/lib/push";

describe("notificacaoDoHtml", () => {
  it("usa a 1ª linha como título, tira HTML e linhas que só valem no Telegram", () => {
    const html = [
      "☀️ <b>Bom dia, Ana!</b> sexta, 18/12",
      "",
      "<b>🎂 Aniversariantes de hoje</b>",
      "• João — MALWEE",
      "↩️ <i>Toque em Responder nesta mensagem (pode ser áudio) para atualizar</i>",
      "• Preço R$ 12,00/kg &amp; frete",
    ].join("\n");
    const n = notificacaoDoHtml(html);
    expect(n.titulo).toBe("☀️ Bom dia, Ana! sexta, 18/12");
    expect(n.corpo).toBe("🎂 Aniversariantes de hoje\n• João — MALWEE\n• Preço R$ 12,00/kg & frete");
  });

  it("corta em 4 linhas e diz quantas faltam", () => {
    const html = ["<b>📦 6 programados novos</b>", "a", "b", "c", "d", "e", "f"].join("\n");
    expect(notificacaoDoHtml(html).corpo).toBe("a\nb\nc\nd\n+2 no app");
  });
});
