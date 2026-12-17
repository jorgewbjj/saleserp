/**
 * Aviso de produtos fora do ritmo de compra pelo Telegram (pedido do Jorge 2026-12-17).
 * - Uma vez por mês, na manhã do dia útil que marca 3/4 dos dias úteis do mês (se o servidor estiver fora,
 *   no próximo dia útil do mês), mensagem própria para cada um: vendedor recebe os clientes da carteira dele,
 *   administrador a empresa toda. Diretor/gerente com acesso à empresa toda não recebe (não duplicar).
 * - Cada falta (cliente × produto × situação × mês esperado) sai uma vez só por pessoa (tabela aviso_ritmo).
 * - A mensagem mostra o ritmo sugerido pelo histórico e pede para o vendedor confirmar ou corrigir
 *   ("1 ok", "2 a cada 3 meses", "3 sazonal mar a mai", "4 parou de usar"). A resposta vira ritmo_manual,
 *   que passa a valer no lugar do detectado (na tela e nos próximos avisos).
 */
import { prisma } from "../db";
import { chave, diaTresQuartos } from "../dias-uteis";
import { acompanhamentoRitmo, type LinhaRitmo } from "../acompanhamento";
import { lerRespostaRitmo, textoRitmo, type RespostaRitmo, type Ritmo } from "../ritmo-compra";
import { deIdx } from "../produtos";
import { rotuloMes } from "../vendas";
import { avisoLigado, enviarRegistrado, lerRitmoVendedores } from "./avisos";
import { contextoPorUsuario, type Contexto } from "./consultas";
import { brl, esc } from "./formato";
import { extrairJson } from "./ia";

/** Faltas no máximo por mensagem (as de maior R$/mês primeiro; o resto fica na tela e volta no mês seguinte). */
const MAX_POR_MES = 15;
const TIPO = "ritmo";
const PREFIXO = "ritmo:";

const chaveFalta = (l: LinhaRitmo) => `${l.clienteId}|${l.produtoId}|${l.estado}|${l.esperado}`;
const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);

/** Item da mensagem, guardado na referência do envio para ler a resposta depois. */
interface ItemEnviado { c: string; p: string; cli: string; prod: string; r: Ritmo }

export async function faltasNovas(ctx: Contexto, hoje: Date) {
  if (!avisoLigado(ctx, "ritmo")) return { itens: [], ref: 0 };
  const admin = ctx.usuario.papel === "ADMIN";
  if (!admin && (ctx.escopo.tudo || !(await lerRitmoVendedores()))) return { itens: [], ref: 0 };
  const d = await acompanhamentoRitmo(ctx.escopo, {}, hoje);
  if (!d) return { itens: [], ref: 0 };
  const candidatos = d.lista.filter((l) => l.estado === "atrasado" || l.estado === "epoca_chegando");
  if (!candidatos.length) return { itens: [], ref: d.ref };
  const ja = new Set((await prisma.avisoRitmo.findMany({
    where: { usuarioId: ctx.usuario.id, chave: { in: candidatos.map(chaveFalta) } }, select: { chave: true },
  })).map((a) => a.chave));
  // A lista já vem do maior R$/mês
  return { itens: candidatos.filter((l) => !ja.has(chaveFalta(l))).slice(0, MAX_POR_MES), ref: d.ref };
}

export function textoAviso(ctx: Contexto, itens: LinhaRitmo[], ref: number) {
  const linhas = itens.map((l, i) => {
    const quando = l.estado === "epoca_chegando"
      ? `época ${l.esperado > ref ? "começa" : "começou"} em ${rot(l.esperado)}`
      : `sem comprar desde ${rot(l.ultimaCompra)}${l.ritmo.tipo === "ciclo" ? ` (esperado em ${rot(l.esperado)})` : ""}`;
    const ritmo = l.manual ? `compra ${textoRitmo(l.ritmo)} (confirmado)` : `pelo histórico compra <b>${textoRitmo(l.ritmo)}</b>`;
    const valor = ctx.tecnico ? "" : ` · ≈ ${brl(l.mediaValor)}/compra`;
    const quem = ctx.escopo.tudo && l.vendedor ? ` · ${esc(l.vendedor)}` : "";
    return `${i + 1}. ${l.estado === "atrasado" ? "🔴" : "🟡"} <b>${esc(l.cliente)}</b> — ${esc(l.produto)}\n    ${ritmo}; ${quando}${valor}${quem}`;
  });
  const pedir = itens.some((l) => !l.manual);
  return [
    "🔁 <b>Fora do ritmo de compra</b>",
    ...linhas,
    "",
    pedir
      ? "O ritmo está certo? Toque em <b>Responder</b> e diga pelo número (pode ser áudio): <i>1 ok</i>, <i>2 compra a cada 3 meses</i>, <i>3 sazonal de mar a mai</i>, <i>4 parou de usar</i>."
      : "Lista completa em Produtos › Acompanhamento.",
  ].join("\n");
}

/** Hoje é dia do aviso mensal? A partir do dia útil de 3/4 do mês (o envio é um só por mês e pessoa). */
export function ehDiaDoAvisoRitmo(hoje: Date, extras: Set<string>) {
  const dia = diaTresQuartos(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, extras);
  return dia !== null && hoje.getTime() >= dia.getTime();
}

/** Manda as faltas novas a cada pessoa ligada. Chamado no horário da manhã dos dias úteis. */
export async function enviarRitmo(hoje: Date) {
  const inicio = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1));
  const fim = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 1));
  const extras = new Set((await prisma.diaNaoUtil.findMany({ where: { data: { gte: inicio, lt: fim } }, select: { data: true } })).map((d) => chave(d.data)));
  if (!ehDiaDoAvisoRitmo(hoje, extras)) return 0;
  const mes = chave(hoje).slice(0, 7);
  let n = 0;
  const usuarios = await prisma.usuario.findMany({ where: { ativo: true, telegramChatId: { not: null } }, select: { id: true, telegramChatId: true } });
  for (const u of usuarios) {
    const k = `${TIPO}:${mes}:${u.id}`;
    if (await prisma.telegramEnvio.findUnique({ where: { chave: k }, select: { id: true } })) continue;
    try {
      const ctx = await contextoPorUsuario(u.id);
      if (!ctx) continue;
      const { itens, ref: mesRef } = await faltasNovas(ctx, hoje);
      if (!itens.length) continue;
      const ref: ItemEnviado[] = itens.map((l) => ({ c: l.clienteId, p: l.produtoId, cli: l.cliente, prod: l.produto, r: l.ritmo }));
      const erro = await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId! }, TIPO, textoAviso(ctx, itens, mesRef), { chave: k, referencia: PREFIXO + JSON.stringify(ref) });
      if (erro) continue;
      n++;
      await prisma.avisoRitmo.createMany({ data: itens.map((l) => ({ usuarioId: u.id, chave: chaveFalta(l) })), skipDuplicates: true });
    } catch (e) {
      console.warn("[telegram] aviso de ritmo falhou:", (e as Error).message);
    }
  }
  return n;
}

// ---------- Resposta do vendedor ----------

/** A mensagem respondida (botão Responder) é um aviso de ritmo? Devolve os itens dela. */
export async function ritmoDaMensagem(usuarioId: string, mensagemId: number | undefined): Promise<ItemEnviado[] | null> {
  if (!mensagemId) return null;
  const e = await prisma.telegramEnvio.findFirst({ where: { usuarioId, mensagemId: BigInt(mensagemId), tipo: TIPO }, select: { referencia: true } });
  if (!e?.referencia?.startsWith(PREFIXO)) return null;
  try { return JSON.parse(e.referencia.slice(PREFIXO.length)) as ItemEnviado[]; } catch { return null; }
}

/**
 * Separa a resposta por número de item: "1 ok, 2 a cada 3 meses\n3 parou" → {1: "ok", 2: "a cada 3 meses", 3: "parou"}.
 * Com um item só, sem número, o texto todo é dele.
 */
export function separarPorItem(texto: string, total: number): Map<number, string> {
  const r = new Map<number, string>();
  // Número de item: no começo ou depois de espaço/pontuação, mas não "cada 3 meses", "de 2 em 2", "3x"
  const validas = [...texto.matchAll(/(?:^|(?<=[\s,;.]))(?:item\s*|n[º°o]?\s*)?(\d{1,2})(?![\d/])\s*[-:)–.]?\s*/gi)].filter((m) => {
    const n = Number(m[1]);
    if (!(n >= 1 && n <= total)) return false;
    const antes = texto.slice(0, m.index!).toLowerCase();
    const depois = texto.slice(m.index! + m[0].length).toLowerCase();
    return !/(cada|de|em|a)\s*$/.test(antes) && !/^(m[eê]s|meses|em\b|x\b|vez)/.test(depois);
  });
  if (!validas.length) {
    if (total === 1) r.set(1, texto.trim());
    return r;
  }
  validas.forEach((m, i) => {
    const ini = m.index! + m[0].length;
    const fim = i + 1 < validas.length ? validas[i + 1].index! : texto.length;
    r.set(Number(m[1]), texto.slice(ini, fim).replace(/[,;.\s]+$/, "").replace(/\s+e$/i, "").trim());
  });
  return r;
}

const INSTRUCAO = (itens: ItemEnviado[]) => `Um vendedor respondeu sobre o ritmo de compra de produtos dos clientes dele.
Itens (número: cliente · produto · ritmo sugerido):
${itens.map((x, i) => `${i + 1}: ${x.cli} · ${x.prod} · ${textoRitmo(x.r)}`).join("\n")}
Devolva JSON {"itens":[{"n":<número>,"resposta":"confirma|ciclo|sazonal|sem_aviso","ciclo":<meses entre compras, se ciclo>,"meses":[<meses do ano 1-12 da época, se sazonal>]}]}.
- "ok", "certo", "isso" = confirma. "de 2 em 2 meses", "bimestral" = ciclo 2. "só compra de março a maio" = sazonal [3,4,5].
- "parou de usar", "trocou de fornecedor", "não avisar mais" = sem_aviso.
- Se houver um item só, a resposta é sobre ele. Itens de que a resposta não fala ficam de fora.`;

async function lerComIa(texto: string, itens: ItemEnviado[]) {
  const j = (await extrairJson(INSTRUCAO(itens), texto)) as { itens?: { n?: unknown; resposta?: unknown; ciclo?: unknown; meses?: unknown }[] } | null;
  const r = new Map<number, RespostaRitmo>();
  for (const x of j?.itens ?? []) {
    const n = Number(x.n);
    if (!(n >= 1 && n <= itens.length)) continue;
    const resp = String(x.resposta ?? "");
    if (resp === "confirma") r.set(n, { tipo: "confirma" });
    else if (resp === "sem_aviso") r.set(n, { tipo: "sem_aviso" });
    else if (resp === "ciclo" && Number(x.ciclo) >= 1 && Number(x.ciclo) <= 12) r.set(n, { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: Math.round(Number(x.ciclo)) } });
    else if (resp === "sazonal" && Array.isArray(x.meses)) {
      const meses = x.meses.map(Number).filter((m) => m >= 1 && m <= 12);
      if (meses.length) r.set(n, { tipo: "ritmo", ritmo: { tipo: "sazonal", meses } });
    }
  }
  return r;
}

/** Grava o que o vendedor disse sobre um item (confirmação, ritmo novo ou parar de avisar). */
export async function gravarRitmo(usuarioId: string, clienteId: string, produtoId: string, resp: RespostaRitmo, sugerido: Ritmo | null, origem: string) {
  const ritmo = resp.tipo === "ritmo" ? resp.ritmo : resp.tipo === "confirma" ? sugerido : null;
  const dados = resp.tipo === "sem_aviso"
    ? { tipo: "SEM_AVISO" as const, ciclo: null, meses: [] }
    : ritmo?.tipo === "sazonal" ? { tipo: "SAZONAL" as const, ciclo: null, meses: ritmo.meses }
    : { tipo: "CICLO" as const, ciclo: ritmo?.tipo === "ciclo" ? ritmo.ciclo : 1, meses: [] };
  const o = resp.tipo === "confirma" ? "confirmado" : origem;
  await prisma.ritmoManual.upsert({
    where: { clienteId_produtoId: { clienteId, produtoId } },
    create: { clienteId, produtoId, ...dados, origem: o, usuarioId },
    update: { ...dados, origem: o, usuarioId },
  });
  await prisma.auditoria.create({ data: { usuarioId, acao: "ritmo.gravar", entidade: "ritmo_manual", entidadeId: `${clienteId}|${produtoId}`, dados: { origem: o, ...dados } } });
}

/** Responde a uma mensagem de aviso de ritmo. Devolve o texto de confirmação. */
export async function responderRitmo(ctx: Contexto, texto: string, itens: ItemEnviado[]): Promise<string> {
  let respostas = new Map<number, RespostaRitmo>();
  for (const [n, t] of separarPorItem(texto, itens.length)) {
    const r = lerRespostaRitmo(t);
    if (r) respostas.set(n, r);
  }
  // Sem número ou com frase livre: tenta a IA
  if (!respostas.size) respostas = await lerComIa(texto, itens).catch(() => new Map());
  if (!respostas.size) {
    return "Não entendi qual ritmo. 🤔 Responda pelo número do item, por exemplo: <i>1 ok</i>, <i>2 a cada 3 meses</i>, <i>3 sazonal de mar a mai</i> ou <i>4 parou de usar</i>.";
  }
  if (!ctx.permissoes.has("cliente.editar")) return "🔒 Sem permissão para alterar o ritmo de compra dos clientes.";
  const linhas: string[] = [];
  for (const [n, r] of [...respostas].sort((a, b) => a[0] - b[0])) {
    const x = itens[n - 1];
    await gravarRitmo(ctx.usuario.id, x.c, x.p, r, x.r, "telegram");
    const txt = r.tipo === "sem_aviso" ? "🔕 não avisar mais" : r.tipo === "confirma" ? `✅ ${textoRitmo(x.r)} (confirmado)` : `✏️ ${textoRitmo(r.ritmo)} (era ${textoRitmo(x.r)})`;
    linhas.push(`• <b>${esc(x.cli)}</b> — ${esc(x.prod)}: ${txt}`);
  }
  return ["📝 <b>Ritmo de compra atualizado:</b>", ...linhas].join("\n");
}
