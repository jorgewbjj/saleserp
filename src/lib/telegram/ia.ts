/**
 * Perguntas livres no Telegram respondidas por uma IA.
 * Provedores: Groq (plano grátis, padrão quando GROQ_API_KEY existe) ou Claude (ANTHROPIC_API_KEY).
 * A IA não acessa o banco diretamente: ela pede ferramentas de consulta (ia-ferramentas.ts),
 * que rodam aqui no servidor com o papel e a carteira de quem perguntou.
 */
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "../db";
import { NOME_PAPEL } from "../rbac";
import { esc } from "./formato";
import { executarFerramenta, ferramentasDo } from "./ia-ferramentas";
import { respostaSemValores } from "./sigilo";
import type { Contexto } from "./consultas";

export type Provedor = "groq" | "anthropic";
const MODELOS_PADRAO: Record<Provedor, string> = { groq: "openai/gpt-oss-120b", anthropic: "claude-opus-5-5" };
const HISTORICO_MIN = 30;

const env = (k: string) => process.env[k]?.trim() || "";
/** IA_PROVEDOR escolhe; sem ele, usa o Groq se houver chave, senão o Claude. */
export function provedor(): Provedor | null {
  const p = env("IA_PROVEDOR").toLowerCase();
  if (p === "groq" && env("GROQ_API_KEY")) return "groq";
  if ((p === "anthropic" || p === "claude") && env("ANTHROPIC_API_KEY")) return "anthropic";
  if (env("GROQ_API_KEY")) return "groq";
  if (env("ANTHROPIC_API_KEY")) return "anthropic";
  return null;
}
export const iaLigada = () => provedor() !== null;
export const modeloAtual = () => { const p = provedor(); return p ? env("IA_MODELO") || MODELOS_PADRAO[p] : ""; };
// Plano grátis do Groq tem poucos tokens por minuto: menos voltas e menos histórico
const maxVoltas = (ctx?: Contexto) => (provedor() === "groq" ? (ctx?.acessoTotal ? 6 : 4) : ctx?.acessoTotal ? 12 : 8);
const historicoTurnos = () => (provedor() === "groq" ? 2 : 4);
export const limiteDiario = () => {
  const n = Number(process.env.IA_LIMITE_DIARIO);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 40;
};

// Preço por milhão de tokens (US$) para estimar o custo na tela (Groq no plano grátis = 0). Fonte: tabela de preços da Anthropic (dez/2026).
const PRECO: Record<string, { entrada: number; saida: number; cache: number }> = {
  "claude-opus-5-5": { entrada: 4, saida: 20, cache: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cache: 0.1 },
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, cache: 0.01 },
};

let cliente: Anthropic | null = null;
const apiAnthropic = () => (cliente ??= new Anthropic({ baseURL: process.env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2, timeout: 120_000 }));

const SISTEMA = `Você é o assistente comercial do Sales ERP, falando com a equipe de vendas pelo Telegram.
Atue como um diretor comercial experiente e seja OBJETIVO: entregue a resposta direto, com os números das ferramentas. Só comente tendência ou sugira ação se a pessoa pedir análise ou se houver um alerta claro (no máximo 1 linha).

Regras de negócio (obrigatórias):
- Atingido da meta = FATURADO ÷ META. Programado NUNCA conta como atingido; ele só aparece no TOTAL (faturado + programado) e no forecast.
- Faturado, clientes e produtos vêm do Relatório 12 (relatório de vendas por produto). Todos os valores são SEM IPI.
- Dias úteis: segunda a sexta, menos feriados nacionais, Carnaval e Corpus Christi.

Como responder:
- Use só números que as ferramentas devolverem. Nunca invente nem estime valores que não vieram delas. Se faltar dado, diga o que falta.
- Só diga que o usuário não tem acesso quando uma ferramenta devolver "sem permissão" ou "não disponível". Nunca recuse sem ter chamado uma ferramenta, e não use respostas antigas da conversa como motivo: as ferramentas mudam.
- Responda em português do Brasil, o mais curto possível: comece pelo número ou pela lista pedida, sem introdução. Até ~8 linhas (lista de até 10 itens), salvo se pedirem detalhe.
- Nada de cortesia ou enchimento: sem "Claro!", "Aqui está", "Espero ter ajudado", "Estou à disposição", "Caso precise...", nem repetir a pergunta.
- Valores no formato R$ 1.234.567,89; percentuais com vírgula.
- Formatação do Telegram: use só <b>negrito</b> e <i>itálico</i>. Sem Markdown, sem tabelas, sem títulos com #. Listas com "• ".
- SEMPRE chame uma ferramenta antes de responder sobre dados. Nunca diga que não há registro ou que não tem acesso sem ter consultado.
- "O que o cliente X comprou" → produtos_do_cliente. "Quem compra o produto Y" → clientes_do_produto. Os dois aceitam o nome do jeito que a pessoa falou.
- Para a ficha de um cliente, use buscar_clientes antes de detalhe_cliente.
- Pedidos para corrigir, trocar, incluir ou tirar algo da agenda de hoje ("corrija a empresa para Luli") → minha_agenda_hoje e depois corrigir_minha_agenda.
- "Mês passado", "este mês", "ano passado": converta para AAAA-MM com a data de hoje informada abaixo.
- Perguntas fora do comercial da empresa: responda em uma linha que você só ajuda com dados do Sales ERP.`;

// ---------- Histórico curto por chat (memória do processo) ----------

type Turno = { pergunta: string; resposta: string; em: number };
const g = globalThis as unknown as { __iaHistorico?: Map<string, Turno[]> };
const historico: Map<string, Turno[]> = (g.__iaHistorico ??= new Map());

function lerHistorico(usuarioId: string) {
  const agora = Date.now();
  return (historico.get(usuarioId) ?? []).filter((t) => agora - t.em < HISTORICO_MIN * 60_000).slice(-historicoTurnos());
}
/** Respostas de recusa não entram no histórico: senão a IA repete a recusa sem consultar. */
const RECUSA = /n[ãa]o (tenho|tem|possuo) (acesso|permiss)|sem (acesso|permiss)|n[ãa]o h[áa] registro|n[ãa]o consegui/i;
function guardarHistorico(usuarioId: string, t: Turno) {
  if (RECUSA.test(t.resposta)) return;
  historico.set(usuarioId, [...lerHistorico(usuarioId), t].slice(-historicoTurnos()));
}
export const esquecerConversa = (usuarioId: string) => historico.delete(usuarioId);

// ---------- Texto para o Telegram ----------

/** Deixa só <b>, <i> e <code> (o resto é escapado) e converte **negrito** de Markdown. */
export function htmlTelegram(t: string) {
  let s = esc(t.trim());
  s = s.replace(/&lt;(\/?)(b|i|code)&gt;/g, "<$1$2>");
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  s = s.replace(/^#{1,6}\s*(.+)$/gm, "<b>$1</b>");
  // Tags desbalanceadas quebram o envio: se sobrar alguma aberta, remove todas
  for (const tag of ["b", "i", "code"]) {
    const abre = (s.match(new RegExp(`<${tag}>`, "g")) ?? []).length;
    const fecha = (s.match(new RegExp(`</${tag}>`, "g")) ?? []).length;
    if (abre !== fecha) s = s.replace(new RegExp(`</?${tag}>`, "g"), "");
  }
  return s;
}

// ---------- Limite e registro ----------

export async function perguntasHoje(usuarioId: string) {
  const inicio = new Date(); inicio.setUTCHours(3, 0, 0, 0); // meia-noite em São Paulo (UTC-3)
  if (inicio > new Date()) inicio.setUTCDate(inicio.getUTCDate() - 1);
  return prisma.iaPergunta.count({ where: { usuarioId, criadoEm: { gte: inicio } } });
}

function custoEstimado(m: string, entrada: number, saida: number, cacheLido: number, cacheCriado: number) {
  if (provedor() === "groq") return 0;
  const p = PRECO[m] ?? PRECO[MODELOS_PADRAO.anthropic];
  return (entrada * p.entrada + cacheCriado * p.entrada * 1.25 + cacheLido * p.cache + saida * p.saida) / 1_000_000;
}

// ---------- Pergunta ----------

export interface RespostaIA { html: string; erro?: string }

interface Uso { entrada: number; saida: number; cacheLido: number; cacheCriado: number }
interface Rodada { texto: string; voltas: number; uso: Uso; ferramentas: string[] }
type Historico = { pergunta: string; resposta: string }[];

export async function perguntarIA(ctx: Contexto, pergunta: string, hoje: Date): Promise<RespostaIA> {
  const p = provedor();
  if (!p) return { html: "A IA não está configurada no servidor." };
  const usados = await perguntasHoje(ctx.usuario.id);
  if (!ctx.acessoTotal && usados >= limiteDiario()) {
    return { html: `Você já fez ${usados} perguntas hoje, o limite diário. Os comandos fixos (/ajuda) continuam funcionando.` };
  }
  const visao = ctx.acessoTotal ? "a empresa toda, com ACESSO TOTAL" : ctx.escopo.tudo ? "a empresa toda" : "apenas a própria carteira de clientes";
  const contexto = [
    `Hoje é ${hoje.toISOString().slice(0, 10)} (horário de Brasília). Mês atual = ${hoje.toISOString().slice(0, 7)}; mês passado = ${new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)}.`,
    `Usuário: ${ctx.usuario.nome}, papel ${NOME_PAPEL[ctx.usuario.papel]}${ctx.tecnico ? " (técnico/laboratório)" : ""}. Enxerga ${visao}.`,
    ctx.tecnico
      ? "Este usuário é TÉCNICO/LABORATÓRIO: NUNCA informe preços, valores de produtos, faturamento de clientes, margens, MLR, metas, programado em R$, custos, comissões ou qualquer número em dinheiro, nem estimativas ou comparações em %. Se perguntarem, responda em uma linha, com educação, que essa informação não pode ser passada para técnicos e laboratório, e ofereça ajuda com agenda, amostras, clientes, contatos e produtos (sem valores). Não chame ferramentas para esses assuntos."
      : !ctx.permissoes.has("faturamento.ver")
      ? "Este usuário NÃO pode ver faturado, metas, preços, valores médios, margens nem qualquer valor em R$. Recuse esses assuntos educadamente."
      : ctx.permissoes.has("margem.ver") ? "Pode ver margem (MLR)." : "Não pode ver margem (MLR): nunca fale de margem ou custo.",
    ...(ctx.acessoTotal ? ["Este usuário tem acesso total aos dados comerciais (só leitura). Responda qualquer pergunta sobre a empresa: se as ferramentas fixas não bastarem, chame esquema_banco e depois consulta_sql com um SELECT agregado."] : []),
  ].join("\n");

  const m = modeloAtual();
  const hist = lerHistorico(ctx.usuario.id);
  let r: Rodada = { texto: "", voltas: 0, uso: { entrada: 0, saida: 0, cacheLido: 0, cacheCriado: 0 }, ferramentas: [] };
  let erro: string | undefined;
  let resposta: string;
  try {
    r = p === "groq" ? await rodarGroq(ctx, m, contexto, hist, pergunta, hoje) : await rodarAnthropic(ctx, m, contexto, hist, pergunta, hoje);
    resposta = r.texto || "Não consegui concluir a análise. Tente perguntar de forma mais específica.";
    // Última trava: técnico/laboratório nunca recebe valor em dinheiro, mesmo que a IA escreva um
    if (ctx.tecnico) resposta = respostaSemValores(resposta);
  } catch (e) {
    const x = e as ErroIA;
    erro = (x.message ?? String(e)).slice(0, 300);
    console.warn("[ia] falhou:", erro);
    resposta = x.tipo === "limite"
      ? "O limite grátis de uso da IA por minuto foi atingido. Tente de novo em 1 minuto."
      : x.tipo === "chave"
        ? "A chave da IA no servidor não é válida. Avise o administrador."
        : "Não consegui falar com a IA agora. Tente de novo em instantes ou use os comandos fixos (/ajuda).";
  }

  const u = r.uso;
  await prisma.iaPergunta.create({
    data: {
      usuarioId: ctx.usuario.id, pergunta: pergunta.slice(0, 2000), resposta: resposta.slice(0, 8000), modelo: `${p}:${m}`,
      tokensEntrada: u.entrada + u.cacheLido + u.cacheCriado, tokensSaida: u.saida, voltas: r.voltas,
      custoUsd: custoEstimado(m, u.entrada, u.saida, u.cacheLido, u.cacheCriado), erro, ferramentas: r.ferramentas.slice(0, 20),
    },
  }).catch((e) => console.warn("[ia] registro falhou:", (e as Error).message));
  if (!erro) guardarHistorico(ctx.usuario.id, { pergunta, resposta, em: Date.now() });
  return { html: htmlTelegram(resposta), erro };
}

/** "clientes_do_produto" ou "clientes_do_produto ❌ motivo" para a lista da tela de administração. */
function rotuloFerramenta(nome: string, x: { texto: string; erro: boolean }) {
  const erro = x.erro ? x.texto : (/^\{"erro":"([^"]{0,120})/.exec(x.texto)?.[1] ?? null);
  return erro ? `${nome} ❌ ${erro}` : nome;
}

/**
 * Pede à IA um JSON (sem ferramentas). Usado para entender a programação do dia falada ou escrita.
 * Devolve null se a IA não estiver ligada ou falhar.
 */
export async function extrairJson(instrucao: string, texto: string, maxTokens = 800): Promise<unknown | null> {
  const p = provedor();
  if (!p) return null;
  try {
    let saida = "";
    if (p === "groq") {
      const m = modeloAtual();
      const r = await chamarGroq({
        model: m,
        messages: [{ role: "system", content: instrucao }, { role: "user", content: texto }],
        response_format: { type: "json_object" },
        max_completion_tokens: maxTokens,
        temperature: 0,
        ...(m.startsWith("openai/gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
      });
      saida = r.choices[0]?.message.content ?? "";
    } else {
      const r = await apiAnthropic().messages.create({
        model: modeloAtual(), max_tokens: maxTokens, system: `${instrucao}\nResponda só com o JSON, sem texto em volta.`,
        messages: [{ role: "user", content: texto }],
      });
      saida = r.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("");
    }
    const j = saida.slice(saida.indexOf("{"), saida.lastIndexOf("}") + 1);
    return j ? JSON.parse(j) : null;
  } catch (e) {
    console.warn("[ia] extrairJson falhou:", (e as Error).message);
    return null;
  }
}

class ErroIA extends Error {
  constructor(public tipo: "limite" | "chave" | "outro", msg: string) { super(msg); }
}

// ---------- Claude (Anthropic) ----------

async function rodarAnthropic(ctx: Contexto, m: string, contexto: string, hist: Historico, pergunta: string, hoje: Date): Promise<Rodada> {
  const mensagens: Anthropic.Beta.BetaMessageParam[] = [];
  for (const t of hist) mensagens.push({ role: "user", content: t.pergunta }, { role: "assistant", content: t.resposta });
  mensagens.push({ role: "user", content: pergunta });
  const uso: Uso = { entrada: 0, saida: 0, cacheLido: 0, cacheCriado: 0 };
  const ferramentas = ferramentasDo(ctx);
  const usadas: string[] = [];
  let voltas = 0;
  let insistiu = false;
  try {
    for (; voltas < maxVoltas(ctx); voltas++) {
      const r = await apiAnthropic().beta.messages.create({
        model: m,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: [
          { type: "text", text: SISTEMA, cache_control: { type: "ephemeral" } },
          { type: "text", text: contexto },
        ],
        tools: ferramentas,
        // Os modelos Claude atuais (Sonnet 5.5, Opus 5.5, Fable 5.1+) recusam tool_choice "any"/"tool" com erro 400.
        // Usamos "auto" e, se a 1ª resposta vier sem consultar nada, pedimos uma vez que consulte (abaixo).
        tool_choice: { type: "auto" },
        messages: mensagens,
      });
      uso.entrada += r.usage.input_tokens; uso.saida += r.usage.output_tokens;
      uso.cacheLido += r.usage.cache_read_input_tokens ?? 0; uso.cacheCriado += r.usage.cache_creation_input_tokens ?? 0;

      if (r.stop_reason === "refusal") return { texto: "Não consigo responder essa pergunta.", voltas: voltas + 1, uso, ferramentas: usadas };
      const usos = r.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (r.stop_reason === "tool_use" && usos.length) {
        mensagens.push({ role: "assistant", content: r.content });
        const resultados = await Promise.all(usos.map(async (u) => {
          const x = await executarFerramenta(ctx, u.name, u.input, hoje);
          usadas.push(rotuloFerramenta(u.name, x));
          return { type: "tool_result" as const, tool_use_id: u.id, content: x.texto, is_error: x.erro };
        }));
        mensagens.push({ role: "user", content: resultados });
        continue;
      }
      if (r.stop_reason === "pause_turn") { mensagens.push({ role: "assistant", content: r.content }); continue; }
      // Respondeu sem consultar nenhuma ferramenta: pede uma vez que consulte (evita "não tenho acesso" sem olhar os dados)
      if (!usadas.length && !insistiu && r.stop_reason === "end_turn") {
        insistiu = true;
        mensagens.push({ role: "assistant", content: r.content });
        mensagens.push({ role: "user", content: "Antes de responder, consulte os dados com uma ferramenta. Se a pergunta não for sobre dados da empresa, repita sua resposta." });
        continue;
      }
      let texto = r.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
      if (r.stop_reason === "max_tokens") texto += "\n\n(resposta cortada)";
      return { texto, voltas: voltas + 1, uso, ferramentas: usadas };
    }
    return { texto: "", voltas, uso, ferramentas: usadas };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new ErroIA("limite", e.message);
    if (e instanceof Anthropic.AuthenticationError) throw new ErroIA("chave", e.message);
    throw new ErroIA("outro", e instanceof Anthropic.APIError ? `API ${e.status ?? ""}: ${e.message}` : (e as Error).message);
  }
}

// ---------- Groq (API compatível com OpenAI, plano grátis) ----------

type MsgGroq =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

// Plano grátis: ~8 mil tokens por minuto. Resultado de ferramenta grande estoura o limite.
const MAX_RESULTADO_GROQ = 4000;

async function chamarGroq(corpo: Record<string, unknown>) {
  const base = (env("GROQ_BASE_URL") || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  for (let tentativa = 0; ; tentativa++) {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env("GROQ_API_KEY")}` },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(90_000),
      cache: "no-store",
    });
    if (r.status === 429) {
      // Espera uma vez o tempo pedido (se for curto) e tenta de novo
      const espera = Number(r.headers.get("retry-after"));
      if (tentativa === 0 && Number.isFinite(espera) && espera > 0 && espera <= 20) { await new Promise((x) => setTimeout(x, espera * 1000)); continue; }
      throw new ErroIA("limite", `Groq 429: ${(await r.text()).slice(0, 200)}`);
    }
    if (r.status === 401 || r.status === 403) throw new ErroIA("chave", `Groq ${r.status}`);
    if (!r.ok) throw new ErroIA("outro", `Groq ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as {
      choices: { finish_reason: string; message: { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
  }
}

async function rodarGroq(ctx: Contexto, m: string, contexto: string, hist: Historico, pergunta: string, hoje: Date): Promise<Rodada> {
  const mensagens: MsgGroq[] = [{ role: "system", content: `${SISTEMA}\n\n${contexto}` }];
  for (const t of hist) mensagens.push({ role: "user", content: t.pergunta }, { role: "assistant", content: t.resposta });
  mensagens.push({ role: "user", content: pergunta });
  const tools = ferramentasDo(ctx).map((f) => ({
    type: "function" as const,
    function: { name: f.name, description: f.description ?? "", parameters: f.input_schema },
  }));
  const uso: Uso = { entrada: 0, saida: 0, cacheLido: 0, cacheCriado: 0 };
  const usadas: string[] = [];
  const gptOss = m.startsWith("openai/gpt-oss");
  for (let voltas = 0; voltas < maxVoltas(ctx); voltas++) {
    const corpo = (escolha: string) => ({
      model: m,
      messages: mensagens,
      tools,
      tool_choice: escolha,
      max_completion_tokens: 1024,
      temperature: 0.2,
      ...(gptOss ? { reasoning_effort: env("IA_ESFORCO") || "low", include_reasoning: false } : {}),
    });
    let r: Awaited<ReturnType<typeof chamarGroq>>;
    try {
      r = await chamarGroq(corpo(voltas === 0 ? "required" : "auto"));
    } catch (e) {
      // Com "required", o Groq devolve erro 400 (tool_use_failed) quando nenhuma ferramenta serve
      // (ex.: "corrija o nome..."). Nesse caso tenta de novo deixando a IA livre.
      if (voltas === 0 && e instanceof ErroIA && e.tipo === "outro" && /Groq 400/.test(e.message)) r = await chamarGroq(corpo("auto"));
      else throw e;
    }
    uso.entrada += r.usage?.prompt_tokens ?? 0; uso.saida += r.usage?.completion_tokens ?? 0;
    const msg = r.choices[0]?.message;
    const chamadas = msg?.tool_calls ?? [];
    if (chamadas.length) {
      mensagens.push({ role: "assistant", content: msg.content ?? null, tool_calls: chamadas.map((c) => ({ id: c.id, type: "function", function: c.function })) });
      for (const c of chamadas) {
        let args: unknown = {};
        try { args = JSON.parse(c.function.arguments || "{}"); } catch { args = {}; }
        const x = await executarFerramenta(ctx, c.function.name, args, hoje);
        usadas.push(rotuloFerramenta(c.function.name, x));
        const conteudo = x.texto.length > MAX_RESULTADO_GROQ ? x.texto.slice(0, MAX_RESULTADO_GROQ) + "…(cortado)" : x.texto;
        mensagens.push({ role: "tool", tool_call_id: c.id, content: conteudo });
      }
      continue;
    }
    let texto = (msg?.content ?? "").trim();
    if (r.choices[0]?.finish_reason === "length") texto += "\n\n(resposta cortada)";
    return { texto, voltas: voltas + 1, uso, ferramentas: usadas };
  }
  return { texto: "", voltas: maxVoltas(ctx), uso, ferramentas: usadas };
}
