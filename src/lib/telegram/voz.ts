/**
 * Mensagens de voz no Telegram: baixa o áudio e transcreve com o Whisper do Groq
 * (mesma GROQ_API_KEY grátis da IA). O texto vira uma pergunta como outra qualquer,
 * com a mesma carteira e as mesmas travas (técnicos sem valores).
 */
import { chamar, token } from "./api";

export const DURACAO_MAXIMA = 120; // segundos
const TAMANHO_MAXIMO = 5 * 1024 * 1024; // 5 MB (o limite do Groq é 25 MB)

export const vozLigada = () => Boolean(process.env.GROQ_API_KEY?.trim());
const modeloVoz = () => process.env.VOZ_MODELO?.trim() || "whisper-large-v3-turbo";
const baseTelegram = () => (process.env.TELEGRAM_API_URL?.trim() || "https://api.telegram.org").replace(/\/+$/, "");
const baseGroq = () => (process.env.GROQ_BASE_URL?.trim() || "https://api.groq.com/openai/v1").replace(/\/+$/, "");

export interface Audio { file_id: string; duration?: number; mime_type?: string; file_size?: number }

export class ErroVoz extends Error {}

/** Baixa o arquivo do Telegram (getFile + /file/bot<token>/<caminho>). */
async function baixar(fileId: string): Promise<{ dados: ArrayBuffer; nome: string }> {
  const f = await chamar<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  if (!f.file_path) throw new ErroVoz("O Telegram não entregou o áudio.");
  if ((f.file_size ?? 0) > TAMANHO_MAXIMO) throw new ErroVoz("Áudio grande demais.");
  const r = await fetch(`${baseTelegram()}/file/bot${token()}/${f.file_path}`, { signal: AbortSignal.timeout(30_000), cache: "no-store" });
  if (!r.ok) throw new ErroVoz(`Falha ao baixar o áudio (HTTP ${r.status}).`);
  const dados = await r.arrayBuffer();
  if (dados.byteLength > TAMANHO_MAXIMO) throw new ErroVoz("Áudio grande demais.");
  const ext = (f.file_path.split(".").pop() || "ogg").toLowerCase();
  return { dados, nome: `audio.${/^(flac|mp3|mp4|mpeg|mpga|m4a|ogg|wav|webm)$/.test(ext) ? ext : "ogg"}` };
}

/** Manda o áudio para o Whisper do Groq e devolve o texto. */
async function transcreverArquivo(dados: ArrayBuffer, nome: string, mime: string, dica: string): Promise<string> {
  const chave = process.env.GROQ_API_KEY?.trim();
  if (!chave) throw new ErroVoz("Voz não configurada.");
  for (let tentativa = 0; ; tentativa++) {
    const form = new FormData();
    form.append("file", new Blob([dados], { type: mime }), nome);
    form.append("model", modeloVoz());
    form.append("language", "pt");
    form.append("response_format", "json");
    form.append("temperature", "0");
    // Ajuda o Whisper com termos do dia a dia comercial
    form.append("prompt", `Vendas: faturado, programado, meta, clientes, produtos, agenda de visitas, amostras.${dica ? ` Clientes: ${dica}.` : ""}`.slice(0, 700));
    const r = await fetch(`${baseGroq()}/audio/transcriptions`, {
      method: "POST",
      headers: { authorization: `Bearer ${chave}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
      cache: "no-store",
    });
    if (r.status === 429 && tentativa === 0) {
      const s = Number(r.headers.get("retry-after") ?? "5");
      if (Number.isFinite(s) && s <= 20) { await new Promise((ok) => setTimeout(ok, Math.max(1, s) * 1000)); continue; }
    }
    const j = (await r.json().catch(() => null)) as { text?: string; error?: { message?: string } } | null;
    if (!r.ok) {
      if (r.status === 429) throw new ErroVoz("Muitos áudios agora. Tente de novo em alguns minutos.");
      if (r.status === 401 || r.status === 403) throw new ErroVoz("Chave do Groq recusada.");
      throw new ErroVoz(`Falha na transcrição (${j?.error?.message?.slice(0, 120) ?? `HTTP ${r.status}`}).`);
    }
    return (j?.text ?? "").replace(/\s+/g, " ").trim();
  }
}

/** Baixa e transcreve uma mensagem de voz. Erros previsíveis viram ErroVoz com texto para o usuário. */
/** `dica`: nomes de clientes que ajudam o Whisper a escrever certo (ex.: "Luli, Karsten, Malwee"). */
export async function transcrever(audio: Audio, dica = ""): Promise<string> {
  if ((audio.duration ?? 0) > DURACAO_MAXIMA) throw new ErroVoz(`Áudio longo demais: mande até ${DURACAO_MAXIMA / 60} minutos.`);
  if ((audio.file_size ?? 0) > TAMANHO_MAXIMO) throw new ErroVoz("Áudio grande demais.");
  const { dados, nome } = await baixar(audio.file_id);
  return transcreverArquivo(dados, nome, audio.mime_type || "audio/ogg", dica);
}
