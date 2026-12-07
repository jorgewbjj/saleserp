/**
 * Perguntas livres no Telegram respondidas pelo Claude (API da Anthropic).
 * O Claude não acessa o banco diretamente: ele pede ferramentas de consulta (ia-ferramentas.ts),
 * que rodam aqui no servidor com o papel e a carteira de quem perguntou.
 * Só liga com ANTHROPIC_API_KEY no .env do servidor.
 */
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "../db";
import { NOME_PAPEL } from "../rbac";
import { esc } from "./formato";
import { executarFerramenta, ferramentasDo } from "./ia-ferramentas";
import type { Contexto } from "./consultas";

export const MODELO_PADRAO = "claude-opus-5-5";
const MAX_VOLTAS = 8;
const HISTORICO_TURNOS = 4; // perguntas anteriores lembradas (para "e no ano passado?")
const HISTORICO_MIN = 30;

export const iaLigada = () => !!process.env.ANTHROPIC_API_KEY?.trim();
const modelo = () => process.env.IA_MODELO?.trim() || MODELO_PADRAO;
export const limiteDiario = () => {
  const n = Number(process.env.IA_LIMITE_DIARIO);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 40;
};

// Preço por milhão de tokens (US$) para estimar o custo na tela. Fonte: tabela de preços da Anthropic (dez/2026).
const PRECO: Record<string, { entrada: number; saida: number; cache: number }> = {
  "claude-opus-5-5": { entrada: 4, saida: 20, cache: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cache: 0.1 },
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, cache: 0.01 },
};

let cliente: Anthropic | null = null;
const api = () => (cliente ??= new Anthropic({ baseURL: process.env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2, timeout: 120_000 }));

const SISTEMA = `Você é o assistente comercial do Sales ERP, falando com a equipe de vendas pelo Telegram.
Atue como um diretor comercial experiente: responda a pergunta com números das ferramentas, interprete-os (tendência, comparação, risco, oportunidade) e, quando fizer sentido, sugira 1 a 3 ações práticas.

Regras de negócio (obrigatórias):
- Atingido da meta = FATURADO ÷ META. Programado NUNCA conta como atingido; ele só aparece no TOTAL (faturado + programado) e no forecast.
- Faturado, clientes e produtos vêm do Relatório 12 (relatório de vendas por produto). Todos os valores são SEM IPI.
- Dias úteis: segunda a sexta, menos feriados nacionais, Carnaval e Corpus Christi.

Como responder:
- Use só números que as ferramentas devolverem. Nunca invente nem estime valores que não vieram delas. Se faltar dado, diga o que falta.
- Se a ferramenta disser "sem permissão" ou não existir ferramenta para o assunto, diga que o usuário não tem acesso a essa informação e não tente deduzir o valor por outro caminho.
- Responda em português do Brasil, curto e direto (até ~15 linhas, salvo se pedirem detalhe). Valores no formato R$ 1.234.567,89; percentuais com vírgula.
- Formatação do Telegram: use só <b>negrito</b> e <i>itálico</i>. Sem Markdown, sem tabelas, sem títulos com #. Listas com "• ".
- Perguntas fora do comercial da empresa: responda em uma linha que você só ajuda com dados do Sales ERP.`;

// ---------- Histórico curto por chat (memória do processo) ----------

type Turno = { pergunta: string; resposta: string; em: number };
const g = globalThis as unknown as { __iaHistorico?: Map<string, Turno[]> };
const historico: Map<string, Turno[]> = (g.__iaHistorico ??= new Map());

function lerHistorico(usuarioId: string) {
  const agora = Date.now();
  return (historico.get(usuarioId) ?? []).filter((t) => agora - t.em < HISTORICO_MIN * 60_000).slice(-HISTORICO_TURNOS);
}
function guardarHistorico(usuarioId: string, t: Turno) {
  historico.set(usuarioId, [...lerHistorico(usuarioId), t].slice(-HISTORICO_TURNOS));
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
  const p = PRECO[m] ?? PRECO[MODELO_PADRAO];
  return (entrada * p.entrada + cacheCriado * p.entrada * 1.25 + cacheLido * p.cache + saida * p.saida) / 1_000_000;
}

// ---------- Pergunta ----------

export interface RespostaIA { html: string; erro?: string }

export async function perguntarClaude(ctx: Contexto, pergunta: string, hoje: Date): Promise<RespostaIA> {
  const usados = await perguntasHoje(ctx.usuario.id);
  if (usados >= limiteDiario()) {
    return { html: `Você já fez ${usados} perguntas hoje, o limite diário. Os comandos fixos (/ajuda) continuam funcionando.` };
  }

  const ferramentas = ferramentasDo(ctx);
  const visao = ctx.escopo.tudo ? "a empresa toda" : "apenas a própria carteira de clientes";
  const contexto = [
    `Hoje é ${hoje.toISOString().slice(0, 10)} (horário de Brasília).`,
    `Usuário: ${ctx.usuario.nome}, papel ${NOME_PAPEL[ctx.usuario.papel]}${ctx.tecnico ? " (técnico)" : ""}. Enxerga ${visao}.`,
    ctx.tecnico || !ctx.permissoes.has("faturamento.ver")
      ? "Este usuário NÃO pode ver faturado, metas, preços, valores médios, margens nem qualquer valor em R$. Recuse esses assuntos educadamente."
      : ctx.permissoes.has("margem.ver") ? "Pode ver margem (MLR)." : "Não pode ver margem (MLR): nunca fale de margem ou custo.",
  ].join("\n");

  const mensagens: Anthropic.Beta.BetaMessageParam[] = [];
  for (const t of lerHistorico(ctx.usuario.id)) {
    mensagens.push({ role: "user", content: t.pergunta }, { role: "assistant", content: t.resposta });
  }
  mensagens.push({ role: "user", content: pergunta });

  const m = modelo();
  let entrada = 0, saida = 0, cacheLido = 0, cacheCriado = 0, voltas = 0;
  let resposta = "";
  let erro: string | undefined;
  try {
    for (; voltas < MAX_VOLTAS; voltas++) {
      const r = await api().beta.messages.create({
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
        tool_choice: { type: "auto" },
        messages: mensagens,
      });
      entrada += r.usage.input_tokens; saida += r.usage.output_tokens;
      cacheLido += r.usage.cache_read_input_tokens ?? 0; cacheCriado += r.usage.cache_creation_input_tokens ?? 0;

      if (r.stop_reason === "refusal") { resposta = "Não consigo responder essa pergunta."; break; }
      const usos = r.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (r.stop_reason === "tool_use" && usos.length) {
        mensagens.push({ role: "assistant", content: r.content });
        const resultados = await Promise.all(usos.map(async (u) => {
          const x = await executarFerramenta(ctx, u.name, u.input, hoje);
          return { type: "tool_result" as const, tool_use_id: u.id, content: x.texto, is_error: x.erro };
        }));
        mensagens.push({ role: "user", content: resultados });
        continue;
      }
      if (r.stop_reason === "pause_turn") { mensagens.push({ role: "assistant", content: r.content }); continue; }
      resposta = r.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
      if (r.stop_reason === "max_tokens") resposta += "\n\n(resposta cortada)";
      break;
    }
    if (!resposta) resposta = "Não consegui concluir a análise. Tente perguntar de forma mais específica.";
  } catch (e) {
    erro = e instanceof Anthropic.APIError ? `API ${e.status ?? ""}: ${e.message}`.slice(0, 300) : (e as Error).message.slice(0, 300);
    console.warn("[ia] falhou:", erro);
    resposta = e instanceof Anthropic.RateLimitError
      ? "Muitas perguntas ao mesmo tempo. Tente de novo em um minuto."
      : e instanceof Anthropic.AuthenticationError
        ? "A chave da IA no servidor não é válida. Avise o administrador."
        : "Não consegui falar com a IA agora. Tente de novo em instantes ou use os comandos fixos (/ajuda).";
  }

  await prisma.iaPergunta.create({
    data: {
      usuarioId: ctx.usuario.id, pergunta: pergunta.slice(0, 2000), resposta: resposta.slice(0, 8000), modelo: m,
      tokensEntrada: entrada + cacheLido + cacheCriado, tokensSaida: saida, voltas: voltas + 1,
      custoUsd: custoEstimado(m, entrada, saida, cacheLido, cacheCriado), erro,
    },
  }).catch((e) => console.warn("[ia] registro falhou:", (e as Error).message));
  if (!erro) guardarHistorico(ctx.usuario.id, { pergunta, resposta, em: Date.now() });
  return { html: htmlTelegram(resposta), erro };
}
