/**
 * Cobrança de amostras pelo Telegram.
 * - No horário de cobrança (padrão 14:00, dias úteis), cada amostra que chegou na data de cobrar gera uma mensagem
 *   para o vendedor responsável (usuário ligado à pessoa da Equipe dona da amostra).
 * - A resposta (texto ou áudio; de preferência "Responder" na mensagem) atualiza a amostra:
 *   situação, observação e nova data de cobrança.
 * - A qualquer hora a pessoa também pede a lista (amostras-lista.ts) e atualiza pelo número ("1 aprovada, 2 reprovada")
 *   ou direto pelo cliente ("a amostra da Karsten foi aprovada").
 * - Amostras de quem não tem Telegram ligado vão num aviso para os gestores (telegram.avisar).
 */
import type { StatusAmostra } from "@prisma/client";
import { comEscopo, prisma, ESCOPO_SISTEMA } from "../db";
import { chave } from "../dias-uteis";
import { somarDias } from "../datas";
import { permissoesEfetivas } from "../rbac";
import { enviarRegistrado } from "./avisos";
import type { Contexto } from "./consultas";
import { dataBR, esc, lerData, listar, normalizar } from "./formato";
export { lerData };
import { extrairJson } from "./ia";
import { pareceConsulta } from "./agenda-dia";
import { ABERTAS, SELECAO_AMOSTRA as SELECAO, amostrasCitadas, amostrasPorId, montarLista, ultimaLista, type Amostra, type RespostaComRef } from "./amostras-lista";

const POR_VENDEDOR_DIA = 8;
const DIAS_PENDENTE = 7;
const nomeCli = (c: { razaoSocial: string; nomeCurto: string | null }) => c.nomeCurto || c.razaoSocial;
export const REF = (id: string) => `amostra:${id}`;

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

/** status null = só observação ou nova data, sem mudar a situação */
export interface Atualizacao { status: StatusAmostra | null; observacao: string | null; cobrarEm: Date | null }

const STATUS_IA: Record<string, StatusAmostra> = { aprovada: "APROVADA", reprovada: "REPROVADA", em_teste: "EM_TESTE", sem_retorno: "SEM_RETORNO" };

/** A mensagem traz resultado de teste? ("aprovou", "ainda testando", "sem retorno"…) */
export const falaDeResultado = (texto: string) =>
  /aprov|reprov|em teste|testand|vai testar|sem retorno|nao (gost|funcion|respond|retorn)/.test(normalizar(texto));

/** Sem IA: palavras-chave. */
export function lerResposta(texto: string, hoje: Date): Atualizacao {
  const t = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const status: StatusAmostra = /reprov|nao aprov|recus|nao gost|nao funcion/.test(t) ? "REPROVADA"
    : /aprov|gostou|funcionou|fechou|vai comprar/.test(t) ? "APROVADA"
    : /sem retorno|nao (respond|retorn)|sumiu/.test(t) ? "SEM_RETORNO" : "EM_TESTE";
  return { status, observacao: texto.trim().slice(0, 500), cobrarEm: lerData(texto, hoje) };
}

/** Sem IA: "1 aprovada, 2 em teste até 10/01, 3 reprovada" (número no começo ou depois de vírgula, ponto e vírgula ou linha). */
export function lerPorNumero(texto: string, hoje: Date): { n: number; u: Atualizacao }[] {
  const partes = texto.split(/(?:^|[,;\n])\s*(\d{1,3})(?:\s*[.):-]\s*|\s+)(?=\D)/);
  const r: { n: number; u: Atualizacao }[] = [];
  for (let i = 1; i < partes.length; i += 2) {
    const t = partes[i + 1].trim();
    if (falaDeResultado(t)) r.push({ n: +partes[i], u: lerResposta(t, hoje) });
  }
  return r;
}

interface Item { n: number; a: Amostra }
const SITUACAO: Record<StatusAmostra, string> = { ENVIADA: "enviada", EM_TESTE: "em teste", APROVADA: "aprovada", REPROVADA: "reprovada", SEM_RETORNO: "sem retorno" };

const INSTRUCAO = (itens: Item[], hoje: Date) => `Hoje é ${chave(hoje)}. Um vendedor escreveu sobre amostras enviadas a clientes.
Amostras (número: cliente · produto · situação atual):
${itens.map(({ n, a }) => `${n}: ${nomeCli(a.cliente)} · ${a.produto} · ${SITUACAO[a.status]}`).join("\n")}
Para cada amostra de que a mensagem fala, devolva JSON {"atualizacoes":[{"amostra":<número>,"situacao":"aprovada|reprovada|em_teste|sem_retorno ou vazio","observacao":"...","cobrar_em":"AAAA-MM-DD ou vazio"}],"duvida":[]}.
- Identifique a amostra pelo número que ele citar (também por extenso: "a um", "a segunda"), pelo cliente ou pelo produto.${itens.length === 1 ? "\n- Só há uma amostra na lista: a mensagem é sobre ela." : ""}
- Prefira as que estão em aberto (enviada, em teste); só mexa em uma já resolvida se ele citar o número dela ou estiver corrigindo.
- "todas" vale para todas as da lista (ou todas as do cliente citado).
- "ainda testando", "vai testar", "pediu mais prazo" = em_teste; use cobrar_em se disser quando cobrar de novo.
- Só um comentário, sem dizer o resultado: situacao vazia e o comentário em observacao.
- observacao: só o que ele disse além da situação e da data (ex.: "cor ficou fraca"); vazia se não disse mais nada.
- Se ele cita um cliente com mais de uma amostra na lista e não dá para saber qual é, não escolha: ponha os números possíveis em "duvida".
- Se a mensagem é uma pergunta, um plano (ex.: "levar amostra na Karsten"), uma tarefa ou outro assunto, devolva {"atualizacoes":[],"duvida":[]}.`;

/** De onde veio a resposta: cobrança de uma amostra, lista numerada ou mensagem solta (null). */
export type AlvoResposta = { amostra: string } | { lista: Map<number, string> } | null;

async function itensDoAlvo(ctx: Contexto, texto: string, hoje: Date, alvo: AlvoResposta): Promise<Item[]> {
  if (alvo && "amostra" in alvo) {
    const a = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.amostra.findUnique({ where: { id: alvo.amostra }, select: SELECAO }));
    return a ? [{ n: 1, a }] : [];
  }
  const mapa = alvo ? alvo.lista : (await ultimaLista(ctx, hoje)).mapa;
  const porId = new Map((await amostrasPorId(ctx, [...mapa.values()])).map((a) => [a.id, a]));
  const itens = [...mapa].filter(([, id]) => porId.has(id)).map(([n, id]) => ({ n, a: porId.get(id)! })).sort((x, y) => x.n - y.n);
  if (alvo) return itens;
  // Mensagem solta: a última lista (mesmos números), as cobradas nos últimos dias e as do cliente citado
  let n = Math.max(0, ...mapa.keys());
  const extras = [...await pendentes(ctx, hoje), ...(falaDeResultado(texto) || /amostra/i.test(texto) ? await amostrasCitadas(ctx, texto) : [])];
  for (const a of extras) if (!itens.some((x) => x.a.id === a.id)) itens.push({ n: ++n, a });
  return itens;
}

/**
 * Tenta tratar a mensagem como atualização de amostras. Devolve a confirmação (ou a pergunta "qual delas?"),
 * ou null se a mensagem não é sobre as amostras (segue para o fluxo normal).
 */
export async function responderAmostras(ctx: Contexto, texto: string, hoje: Date, alvo: AlvoResposta): Promise<string | RespostaComRef | null> {
  const itens = await itensDoAlvo(ctx, texto, hoje, alvo);
  if (!itens.length) return !alvo ? null : "amostra" in alvo ? "Essa amostra não existe mais no sistema." : "Essas amostras não estão mais disponíveis para você no sistema.";

  const porNumero = new Map(itens.map((x) => [x.n, x.a]));
  const mudancas = new Map<string, { a: Amostra; u: Atualizacao }>();
  const j = (await extrairJson(INSTRUCAO(itens, hoje), texto, 2000)) as
    { atualizacoes?: { amostra?: unknown; situacao?: unknown; observacao?: unknown; cobrar_em?: unknown }[]; duvida?: unknown } | null;
  if (j && Array.isArray(j.atualizacoes)) {
    for (const x of j.atualizacoes) {
      const a = porNumero.get(Number(x.amostra));
      const u: Atualizacao = {
        status: STATUS_IA[String(x.situacao ?? "").toLowerCase().trim().replace(/\s+/g, "_")] ?? null,
        observacao: String(x.observacao ?? "").trim().slice(0, 500) || null, cobrarEm: lerData(x.cobrar_em, hoje),
      };
      if (a && !mudancas.has(a.id) && (u.status || u.observacao || u.cobrarEm)) mudancas.set(a.id, { a, u });
    }
  } else {
    // Sem IA: pelo número, ou quando só há uma amostra possível
    for (const { n, u } of lerPorNumero(texto, hoje)) { const a = porNumero.get(n); if (a) mudancas.set(a.id, { a, u }); }
    if (!mudancas.size && itens.length === 1 && (alvo || falaDeResultado(texto))) mudancas.set(itens[0].a.id, { a: itens[0].a, u: lerResposta(texto, hoje) });
  }
  const duvida = (Array.isArray(j?.duvida) ? j.duvida : []).map((n) => porNumero.get(Number(n)))
    .filter((a): a is Amostra => Boolean(a && !mudancas.has(a.id)));
  if (!mudancas.size && !duvida.length) {
    if (!alvo) return null;
    if ("amostra" in alvo) mudancas.set(itens[0].a.id, { a: itens[0].a, u: lerResposta(texto, hoje) });
    else return pareceConsulta(texto) ? null : "Não entendi qual amostra. Ex.: <i>1 aprovada, 2 em teste até 10/01</i>";
  }

  const linhas: string[] = [];
  for (const { a, u } of mudancas.values()) linhas.push(await aplicar(ctx, a, u, hoje));
  const feito = linhas.length ? ["📝 <b>Atualizado no sistema:</b>", ...linhas].join("\n") : null;
  if (!duvida.length) return feito;
  const pergunta = montarLista("❓ <b>Qual destas?</b>", duvida, 0, 0, { tipo: ctx.usuario.vendedorId ? "minhas" : "todas" }, hoje, false);
  return feito ? { ...pergunta, html: `${feito}\n\n${pergunta.html}` } : pergunta;
}

/** Grava a mudança (com auditoria) e devolve a linha de confirmação. */
async function aplicar(ctx: Contexto, a: Amostra, u: Atualizacao, hoje: Date) {
  const nome = `<b>${esc(nomeCli(a.cliente))}</b> · ${esc(a.produto)}`;
  const vid = ctx.usuario.vendedorId;
  if (!ctx.permissoes.has("cliente.editar") && !(vid && a.vendedorId === vid)) return `🔒 ${nome}: sem permissão para alterar.`;
  const aberta = ABERTAS.includes(u.status ?? a.status);
  // Continua aberta: data dita, ou a que já estava marcada para a frente, ou daqui a 7 dias
  const cobrarEm = !aberta ? null : u.cobrarEm && u.cobrarEm > hoje ? u.cobrarEm : a.cobrarEm && a.cobrarEm > hoje ? a.cobrarEm : somarDias(hoje, 7);
  await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const atual = await tx.amostra.findUnique({ where: { id: a.id }, select: { resultado: true } });
    const obs = u.observacao ? `${dataBR(hoje)} (Telegram, ${ctx.usuario.nome}): ${u.observacao}` : null;
    await tx.amostra.update({
      where: { id: a.id },
      data: {
        status: u.status ?? undefined, cobrarEm: cobrarEm ?? undefined,
        retornoEm: u.status ? (aberta ? null : hoje) : undefined,
        resultado: obs ? [atual?.resultado, obs].filter(Boolean).join("\n").slice(-1000) : undefined,
      },
    });
    await tx.auditoria.create({ data: { usuarioId: ctx.usuario.id, acao: "amostra.telegram", entidade: "amostra", entidadeId: a.id, dados: { status: u.status, cobrarEm: cobrarEm ? chave(cobrarEm) : null } } });
  });
  const rotulo = u.status ? { APROVADA: "✅ aprovada", REPROVADA: "❌ reprovada", SEM_RETORNO: "⏸️ sem retorno", EM_TESTE: "🧪 em teste", ENVIADA: "🧪 enviada" }[u.status]
    : u.observacao ? "💬 comentário anotado" : "📅 nova data";
  return `• ${nome}: ${rotulo}${cobrarEm ? `, cobrar em ${dataBR(cobrarEm)}` : ""}${u.observacao ? `\n  <i>${esc(u.observacao)}</i>` : ""}`;
}
