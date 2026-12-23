/** Funções puras de texto do bot do Telegram (testáveis sem banco nem rede). */

/** Escapa texto para parse_mode HTML do Telegram. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pct = (v: number | null) =>
  v === null || !Number.isFinite(v) ? "—" : (v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
export const dataBR = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Limite do Telegram é 4096 caracteres: corta numa quebra de linha e avisa. */
export function limitar(texto: string, max = 3900) {
  if (texto.length <= max) return texto;
  const corte = texto.lastIndexOf("\n", max);
  return texto.slice(0, corte > max / 2 ? corte : max) + "\n…(lista cortada, veja o resto no sistema)";
}

/** Lista com no máximo `max` linhas e "e mais N". */
export function listar<T>(itens: T[], linha: (t: T) => string, max = 20) {
  const r = itens.slice(0, max).map(linha);
  if (itens.length > max) r.push(`… e mais ${itens.length - max}`);
  return r.join("\n");
}

/** Sem acento e minúsculo, para entender o texto digitado. */
export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export type Comando =
  | "start" | "ajuda" | "faturado" | "programado" | "agenda" | "aniversariantes"
  | "tarefas" | "amostras" | "cliente" | "avisos" | "sair";

export const COMANDOS: { cmd: Comando; descricao: string }[] = [
  { cmd: "faturado", descricao: "Faturado do mês x meta, forecast e programado" },
  { cmd: "programado", descricao: "Programado a faturar (atrasados primeiro)" },
  { cmd: "agenda", descricao: "Sua agenda da semana (/agenda todos: a de hoje de todos)" },
  { cmd: "aniversariantes", descricao: "Aniversariantes de hoje e dos próximos 7 dias" },
  { cmd: "tarefas", descricao: "Estratégias do Planejamento vencendo" },
  { cmd: "amostras", descricao: "Amostras pendentes, para ver e atualizar" },
  { cmd: "cliente", descricao: "Resumo de um cliente: /cliente nome" },
  { cmd: "avisos", descricao: "Quais avisos automáticos você recebe" },
  { cmd: "ajuda", descricao: "Lista de comandos" },
  { cmd: "sair", descricao: "Desligar este Telegram do sistema" },
];

const NOMES = new Set<string>([...COMANDOS.map((c) => c.cmd), "start", "help"]);

/** Código de vínculo: 8 letras/números sem os que confundem (0/O, 1/I/L). */
export const ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ehCodigo = (s: string) => new RegExp(`^[${ALFABETO_CODIGO}]{8}$`).test(s.trim().toUpperCase());

/**
 * Entende a mensagem: comando com barra (/faturado, /faturado@MeuBot, /cliente malwee)
 * ou texto livre com palavras-chave ("quanto faturamos?", "programado do mês").
 */
export function interpretar(texto: string): { cmd: Comando; arg: string } | null {
  const t = texto.trim();
  const barra = t.match(/^\/([a-zA-Z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
  if (barra) {
    const nome = normalizar(barra[1]);
    const arg = (barra[2] ?? "").trim();
    if (nome === "help") return { cmd: "ajuda", arg };
    return NOMES.has(nome) ? { cmd: nome as Comando, arg } : { cmd: "ajuda", arg: "" };
  }
  const n = normalizar(t);
  const cli = n.match(/^cliente\s+(.+)$/);
  if (cli) return { cmd: "cliente", arg: t.slice(t.length - cli[1].length).trim() };
  if (/anivers/.test(n)) return { cmd: "aniversariantes", arg: "" };
  if (/programad/.test(n)) return { cmd: "programado", arg: "" };
  if (/fatur|meta\b|forecast|vend(a|e)mos|quanto/.test(n)) return { cmd: "faturado", arg: "" };
  if (/agenda|visita/.test(n)) return { cmd: "agenda", arg: "" };
  if (/tarefa|planejamento|estrateg/.test(n)) return { cmd: "tarefas", arg: "" };
  if (/amostra/.test(n)) return { cmd: "amostras", arg: "" };
  if (/^(oi|ola|bom dia|boa tarde|boa noite|ajuda|menu|comandos)\b/.test(n)) return { cmd: "ajuda", arg: "" };
  return null;
}

/** "HH:MM" -> minutos do dia (ou null se inválido). */
export function minutosDe(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Hora local de São Paulo: data (AAAA-MM-DD) e minutos desde a meia-noite. */
export function agoraSP(agora = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(agora).map((x) => [x.type, x.value]),
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, minutos: Number(p.hour) * 60 + Number(p.minute) };
}

/** Janela de cada rotina diária: começa no horário configurado e vale até `ate` (minutos). */
export function naJanela(minutos: number, inicio: number, ate: number) {
  return minutos >= inicio && minutos < ate;
}

/** Data dita numa resposta: AAAA-MM-DD ou dd/mm(/aaaa). Sem ano e já passada = ano que vem. */
export function lerData(s: unknown, hoje: Date): Date | null {
  const t = String(s ?? "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(t);
  if (!m) return null;
  let ano = m[3] ? +m[3] : hoje.getUTCFullYear();
  if (ano < 100) ano += 2000;
  const d = new Date(Date.UTC(ano, +m[2] - 1, +m[1]));
  if (!m[3] && d < hoje) d.setUTCFullYear(ano + 1);
  return Number.isNaN(d.getTime()) ? null : d;
}
