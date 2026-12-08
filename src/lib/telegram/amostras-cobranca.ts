/**
 * Cobrança de amostras pelo Telegram.
 * - No horário de cobrança (padrão 14:00, dias úteis), cada amostra que chegou na data de cobrar gera uma mensagem
 *   para o vendedor responsável (usuário ligado à pessoa da Equipe dona da amostra).
 * - A resposta (texto ou áudio; de preferência "Responder" na mensagem) atualiza a amostra:
 *   situação, observação e nova data de cobrança.
 * - Amostras de quem não tem Telegram ligado vão num aviso para os gestores (telegram.avisar).
 */
import type { StatusAmostra } from "@prisma/client";
import { comEscopo, prisma, ESCOPO_SISTEMA } from "../db";
import { chave } from "../dias-uteis";
import { somarDias } from "../datas";
import { permissoesEfetivas } from "../rbac";
import { enviarRegistrado } from "./avisos";
import type { Contexto } from "./consultas";
import { dataBR, esc, listar } from "./formato";
import { extrairJson } from "./ia";

const POR_VENDEDOR_DIA = 8;
const DIAS_PENDENTE = 7;
const nomeCli = (c: { razaoSocial: string; nomeCurto: string | null }) => c.nomeCurto || c.razaoSocial;
export const REF = (id: string) => `amostra:${id}`;

const SELECAO = {
  id: true, produto: true, contato: true, objetivo: true, dataEnvio: true, cobrarEm: true, status: true, vendedorId: true,
  cliente: { select: { razaoSocial: true, nomeCurto: true } },
} as const;

function textoCobranca(a: { produto: string; contato: string | null; objetivo: string | null; dataEnvio: Date; cliente: { razaoSocial: string; nomeCurto: string | null } }) {
  return [
    "🧪 <b>Hora de cobrar o retorno da amostra</b>",
    `<b>${esc(nomeCli(a.cliente))}</b> · ${esc(a.produto)}`,
    `Enviada em ${dataBR(a.dataEnvio)}${a.contato ? ` · falar com ${esc(a.contato)}` : ""}${a.objetivo ? `\nObjetivo: ${esc(a.objetivo)}` : ""}`,
    "",
    "Toque em <b>Responder</b> nesta mensagem e diga o resultado (pode ser áudio): <i>aprovada</i>, <i>reprovada</i>, <i>ainda em teste, cobrar dia 20/12</i> ou <i>sem retorno</i>, com alguma observação se quiser.",
  ].join("\n");
}

/** Manda as cobranças do dia. Chamado no horário de cobrança (tela Telegram). */
export async function cobrarAmostras(hoje: Date) {
  const amostras = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.amostra.findMany({
    where: { status: { in: ["ENVIADA", "EM_TESTE"] }, cobrarEm: { not: null, lte: hoje }, vendedorId: { not: null } },
    orderBy: { cobrarEm: "asc" }, take: 500, select: SELECAO,
  }));
  if (!amostras.length) return 0;
  const usuarios = await prisma.usuario.findMany({
    where: { ativo: true, vendedorId: { in: [...new Set(amostras.map((a) => a.vendedorId!))] } },
    select: { id: true, vendedorId: true, telegramChatId: true, vendedor: { select: { nome: true } } },
  });
  const porVendedor = new Map(usuarios.map((u) => [u.vendedorId!, u]));
  const enviadasHoje = new Map<string, number>();
  const semTelegram: (typeof amostras[number] & { pessoa: string })[] = [];
  let n = 0;
  for (const a of amostras) {
    const u = porVendedor.get(a.vendedorId!);
    if (!u?.telegramChatId) {
      const pessoa = u?.vendedor?.nome ?? (await prisma.vendedor.findUnique({ where: { id: a.vendedorId! }, select: { nome: true } }))?.nome ?? "?";
      semTelegram.push({ ...a, pessoa });
      continue;
    }
    if ((enviadasHoje.get(u.id) ?? 0) >= POR_VENDEDOR_DIA) continue;
    const k = `amostra_cobranca:${a.id}:${chave(a.cobrarEm!)}`;
    if (await prisma.telegramEnvio.findUnique({ where: { chave: k }, select: { id: true } })) continue;
    const erro = await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId }, "amostra_cobranca", textoCobranca(a), { chave: k, referencia: REF(a.id) });
    if (!erro) { n++; enviadasHoje.set(u.id, (enviadasHoje.get(u.id) ?? 0) + 1); }
  }
  if (semTelegram.length) await avisarGestores(hoje, semTelegram);
  return n;
}

async function avisarGestores(hoje: Date, lista: { produto: string; cobrarEm: Date | null; pessoa: string; cliente: { razaoSocial: string; nomeCurto: string | null } }[]) {
  const gestores = (await prisma.usuario.findMany({
    where: { ativo: true, telegramChatId: { not: null } },
    select: { id: true, papel: true, telegramChatId: true, permissoesExtra: true, permissoesRemovidas: true },
  })).filter((u) => permissoesEfetivas(u).has("telegram.avisar"));
  const html = ["🧪 <b>Amostras para cobrar de quem não tem Telegram ligado</b>", "",
    listar(lista, (a) => `• ${esc(a.pessoa)}: <b>${esc(nomeCli(a.cliente))}</b> · ${esc(a.produto)} (cobrar ${dataBR(a.cobrarEm!)})`, 30)].join("\n");
  for (const g of gestores) {
    await enviarRegistrado({ usuarioId: g.id, chatId: g.telegramChatId! }, "amostra_sem_telegram", html, { chave: `amostra_sem_telegram:${chave(hoje)}:${g.id}` }).catch(() => undefined);
  }
}

// ---------- Resposta ----------

type Pendente = Awaited<ReturnType<typeof pendentes>>[number];

/** Amostras cobradas deste usuário nos últimos dias que continuam abertas e vencidas. */
export async function pendentes(ctx: Contexto, hoje: Date) {
  if (!ctx.usuario.vendedorId) return [];
  const envios = await prisma.telegramEnvio.findMany({
    where: { usuarioId: ctx.usuario.id, tipo: "amostra_cobranca", ok: true, criadoEm: { gte: somarDias(hoje, -DIAS_PENDENTE) } },
    select: { referencia: true },
  });
  const ids = [...new Set(envios.map((e) => e.referencia?.replace(/^amostra:/, "")).filter((x): x is string => Boolean(x)))];
  if (!ids.length) return [];
  return comEscopo(ESCOPO_SISTEMA, (tx) => tx.amostra.findMany({
    where: { id: { in: ids }, status: { in: ["ENVIADA", "EM_TESTE"] }, cobrarEm: { lte: hoje } },
    orderBy: { cobrarEm: "asc" }, select: SELECAO,
  }));
}

/** A mensagem respondida (botão Responder) é uma cobrança de amostra? Devolve o id da amostra. */
export async function amostraDaMensagem(usuarioId: string, mensagemId: number | undefined) {
  if (!mensagemId) return null;
  const e = await prisma.telegramEnvio.findFirst({
    where: { usuarioId, mensagemId: BigInt(mensagemId), tipo: "amostra_cobranca" }, select: { referencia: true },
  });
  return e?.referencia?.startsWith("amostra:") ? e.referencia.slice(8) : null;
}

export interface Atualizacao { status: StatusAmostra; observacao: string | null; cobrarEm: Date | null }

const STATUS_IA: Record<string, StatusAmostra> = { aprovada: "APROVADA", reprovada: "REPROVADA", em_teste: "EM_TESTE", sem_retorno: "SEM_RETORNO" };

function lerData(s: unknown, hoje: Date): Date | null {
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

/** Sem IA: palavras-chave. */
export function lerResposta(texto: string, hoje: Date): Atualizacao {
  const t = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const status: StatusAmostra = /reprov|nao aprov|recus|nao gost|nao funcion/.test(t) ? "REPROVADA"
    : /aprov|gostou|funcionou|fechou|vai comprar/.test(t) ? "APROVADA"
    : /sem retorno|nao (respond|retorn)|sumiu/.test(t) ? "SEM_RETORNO" : "EM_TESTE";
  return { status, observacao: texto.trim().slice(0, 500), cobrarEm: lerData(texto, hoje) };
}

const INSTRUCAO = (lista: Pendente[], hoje: Date) => `Hoje é ${chave(hoje)}. Um vendedor respondeu sobre amostras enviadas a clientes.
Amostras em aberto (número: cliente · produto):
${lista.map((a, i) => `${i + 1}: ${nomeCli(a.cliente)} · ${a.produto}`).join("\n")}
Para cada amostra de que a resposta fala, devolva JSON {"atualizacoes":[{"amostra":<número>,"situacao":"aprovada|reprovada|em_teste|sem_retorno","observacao":"...","cobrar_em":"AAAA-MM-DD ou vazio"}]}.
- Se houver só uma amostra na lista, a resposta é sobre ela.
- "ainda testando", "vai testar", "pediu mais prazo" = em_teste; use cobrar_em se disser quando cobrar de novo.
- Se a resposta não fala de nenhuma amostra (é uma pergunta ou outro assunto), devolva {"atualizacoes":[]}.`;

/**
 * Tenta tratar a mensagem como resposta de cobrança. Devolve o texto de confirmação,
 * ou null se a mensagem não é sobre as amostras pendentes (segue para o fluxo normal).
 */
export async function responderCobranca(ctx: Contexto, texto: string, hoje: Date, amostraRespondida: string | null): Promise<string | null> {
  let lista = await pendentes(ctx, hoje);
  if (amostraRespondida) {
    const a = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.amostra.findUnique({ where: { id: amostraRespondida }, select: SELECAO }));
    if (!a) return "Essa amostra não existe mais no sistema.";
    lista = [a];
  }
  if (!lista.length) return null;

  let atualizacoes: { a: Pendente; u: Atualizacao }[] = [];
  const j = (await extrairJson(INSTRUCAO(lista, hoje), texto)) as { atualizacoes?: { amostra?: unknown; situacao?: unknown; observacao?: unknown; cobrar_em?: unknown }[] } | null;
  if (j && Array.isArray(j.atualizacoes)) {
    for (const x of j.atualizacoes) {
      const a = lista[Number(x.amostra) - 1];
      const status = STATUS_IA[String(x.situacao ?? "").toLowerCase()];
      if (!a || !status) continue;
      atualizacoes.push({ a, u: { status, observacao: String(x.observacao ?? "").trim().slice(0, 500) || null, cobrarEm: lerData(x.cobrar_em, hoje) } });
    }
    if (!atualizacoes.length && !amostraRespondida) return null; // não era sobre amostra
  }
  if (!atualizacoes.length) {
    // Sem IA (ou IA sem resposta útil): só quando dá para saber de qual amostra se trata
    if (lista.length !== 1) return null;
    atualizacoes = [{ a: lista[0], u: lerResposta(texto, hoje) }];
  }

  const linhas: string[] = [];
  for (const { a, u } of atualizacoes) {
    const fechada = u.status !== "EM_TESTE" && u.status !== "ENVIADA";
    const cobrarEm = fechada ? null : u.cobrarEm && u.cobrarEm > hoje ? u.cobrarEm : somarDias(hoje, 7);
    const pode = ctx.permissoes.has("cliente.editar") || a.vendedorId === ctx.usuario.vendedorId;
    if (!pode) { linhas.push(`🔒 ${esc(nomeCli(a.cliente))} · ${esc(a.produto)}: sem permissão para alterar.`); continue; }
    await comEscopo(ESCOPO_SISTEMA, async (tx) => {
      const atual = await tx.amostra.findUnique({ where: { id: a.id }, select: { resultado: true } });
      const obs = u.observacao ? `${dataBR(hoje)} (Telegram): ${u.observacao}` : null;
      await tx.amostra.update({
        where: { id: a.id },
        data: {
          status: u.status, cobrarEm: fechada ? undefined : cobrarEm, retornoEm: fechada ? hoje : undefined,
          resultado: obs ? [atual?.resultado, obs].filter(Boolean).join("\n").slice(-1000) : undefined,
        },
      });
      await tx.auditoria.create({ data: { usuarioId: ctx.usuario.id, acao: "amostra.telegram", entidade: "amostra", entidadeId: a.id, dados: { status: u.status, cobrarEm: cobrarEm ? chave(cobrarEm) : null } } });
    });
    const rotulo = { APROVADA: "✅ aprovada", REPROVADA: "❌ reprovada", SEM_RETORNO: "⏸️ sem retorno", EM_TESTE: "🧪 em teste", ENVIADA: "🧪 enviada" }[u.status];
    linhas.push(`• <b>${esc(nomeCli(a.cliente))}</b> · ${esc(a.produto)}: ${rotulo}${cobrarEm ? `, cobrar de novo em ${dataBR(cobrarEm)}` : ""}${u.observacao ? `\n  <i>${esc(u.observacao)}</i>` : ""}`);
  }
  return ["📝 <b>Amostra atualizada no sistema:</b>", ...linhas].join("\n");
}
