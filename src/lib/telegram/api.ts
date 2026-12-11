/**
 * Chamadas à API de bots do Telegram (https://core.telegram.org/bots/api).
 * O token fica só no .env do servidor (TELEGRAM_BOT_TOKEN), nunca no código.
 */
import { limitar } from "./formato";

export const token = () => process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
const base = () => (process.env.TELEGRAM_API_URL?.trim() || "https://api.telegram.org").replace(/\/+$/, "");

export class ErroTelegram extends Error {
  constructor(public codigo: number, mensagem: string) { super(mensagem); }
}

export async function chamar<T = unknown>(metodo: string, params: Record<string, unknown> = {}, timeoutMs = 15_000): Promise<T> {
  const t = token();
  if (!t) throw new ErroTelegram(0, "TELEGRAM_BOT_TOKEN não configurado");
  const r = await fetch(`${base()}/bot${t}/${metodo}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => null)) as { ok: boolean; result?: T; description?: string; error_code?: number } | null;
  if (!j?.ok) throw new ErroTelegram(j?.error_code ?? r.status, j?.description ?? `HTTP ${r.status}`);
  return j.result as T;
}

/** Chamada com arquivo (multipart), ex.: sendPhoto com uma imagem gerada no servidor. */
export async function chamarArquivo<T = unknown>(
  metodo: string, params: Record<string, string>, campo: string, dados: Buffer, nomeArquivo: string, timeoutMs = 60_000,
): Promise<T> {
  const t = token();
  if (!t) throw new ErroTelegram(0, "TELEGRAM_BOT_TOKEN não configurado");
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.append(k, v);
  form.append(campo, new Blob([new Uint8Array(dados)], { type: "image/png" }), nomeArquivo);
  const r = await fetch(`${base()}/bot${t}/${metodo}`, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  const j = (await r.json().catch(() => null)) as { ok: boolean; result?: T; description?: string; error_code?: number } | null;
  if (!j?.ok) throw new ErroTelegram(j?.error_code ?? r.status, j?.description ?? `HTTP ${r.status}`);
  return j.result as T;
}

/** Envia texto em HTML (já escapado). Retorna null se deu certo ou a mensagem de erro. */
export async function enviarTexto(chatId: bigint | number | string, html: string): Promise<string | null> {
  return (await enviarTextoComId(chatId, html)).erro;
}

/** Como enviarTexto, mas devolve também o message_id (para reconhecer respostas a esta mensagem). */
export async function enviarTextoComId(chatId: bigint | number | string, html: string): Promise<{ erro: string | null; mensagemId: number | null }> {
  try {
    const r = await chamar<{ message_id?: number }>("sendMessage", {
      chat_id: String(chatId),
      text: limitar(html),
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
    return { erro: null, mensagemId: r?.message_id ?? null };
  } catch (e) {
    // HTML mal formado: manda de novo como texto simples
    if (/can't parse entities/i.test((e as Error).message)) {
      try {
        const simples = html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
        const r2 = await chamar<{ message_id?: number }>("sendMessage", { chat_id: String(chatId), text: limitar(simples), link_preview_options: { is_disabled: true } });
        return { erro: null, mensagemId: r2?.message_id ?? null };
      } catch (e2) {
        return { erro: (e2 as Error).message.slice(0, 300), mensagemId: null };
      }
    }
    return { erro: (e as Error).message.slice(0, 300), mensagemId: null };
  }
}

/** Mostra "digitando…" no chat enquanto a resposta é preparada. */
export async function digitando(chatId: bigint | number | string) {
  await chamar("sendChatAction", { chat_id: String(chatId), action: "typing" }).catch(() => undefined);
}

export interface Atualizacao {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    /** Mensagem de voz (botão do microfone) */
    /** Mensagem que esta responde (botão "Responder" do Telegram) */
    reply_to_message?: { message_id: number };
    voice?: { file_id: string; duration?: number; mime_type?: string; file_size?: number };
    /** Arquivo de áudio enviado */
    audio?: { file_id: string; duration?: number; mime_type?: string; file_size?: number };
    chat: { id: number; type: string; title?: string };
    /** O grupo virou supergrupo e mudou de id */
    migrate_to_chat_id?: number;
    from?: { id: number; first_name?: string; last_name?: string; username?: string; is_bot?: boolean };
  };
}
