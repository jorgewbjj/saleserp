/**
 * Avisos automáticos pelo Telegram.
 * - Manhã (dias úteis): aniversariantes do dia, tarefas do Planejamento vencendo e amostras para cobrar.
 * - Fim da tarde (dias úteis): resumo do faturado do mês x meta (programado separado, nunca como atingido).
 * - 08:00 (dias úteis): pendências do Planejamento dos clientes da agenda de hoje (visitas-pendencias.ts).
 * - Na hora: programado novo lançado na carteira.
 * - Uma vez por mês (manhã do dia útil de 3/4 do mês): produtos fora do ritmo de compra (ritmo-aviso.ts).
 * Cada pessoa recebe só o que o papel e a carteira dela permitem ver, e pode desligar cada tipo.
 */
import type { Permissao } from "../rbac";
import { ESCOPO_SISTEMA, comEscopo, prisma } from "../db";
import { chave } from "../dias-uteis";
import { enviarTextoComId } from "./api";
import { enviarPushDoAviso } from "../push";
import { brl, dataBR, esc, listar } from "./formato";
import { nomeCliente } from "../nome-curto";
import { DICA_RESPONDER, refTarefas } from "./tarefas-resposta";
import {
  amostrasACobrar, aniversariantes, contextoPorUsuario, linhaAmostra, linhaAniversario, linhaTarefa,
  tarefasPendentes, textoFaturado, type Contexto,
} from "./consultas";

export const AVISOS = [
  { id: "aniversarios", nome: "Aniversariantes do dia", quando: "de manhã", permissao: "cliente.ver" },
  { id: "tarefas", nome: "Tarefas do Planejamento vencendo", quando: "de manhã", permissao: "cliente.ver" },
  { id: "amostras", nome: "Amostras para cobrar retorno", quando: "de manhã", permissao: "cliente.ver" },
  { id: "visitas", nome: "Pendências do Planejamento dos clientes que você visita hoje", quando: "de manhã", permissao: "cliente.ver" },
  { id: "ritmo", nome: "Produtos fora do ritmo de compra dos clientes", quando: "1x por mês, aos 3/4 dos dias úteis", permissao: "faturamento.ver" },
  { id: "programado", nome: "Programado novo lançado", quando: "na hora", permissao: "programacao.ver" },
  { id: "resumo", nome: "Resumo do faturado do mês", quando: "no fim da tarde", permissao: "painel.ver" },
] as const satisfies readonly { id: string; nome: string; quando: string; permissao: Permissao }[];

export type TipoAviso = (typeof AVISOS)[number]["id"];

export const avisoLigado = (ctx: Contexto, tipo: TipoAviso) => {
  const a = AVISOS.find((x) => x.id === tipo)!;
  return ctx.permissoes.has(a.permissao) && !ctx.usuario.telegramAvisosDesligados.includes(tipo);
};

// ---------- Horários ----------

export interface Horarios {
  manha: string; resumo: string; amostras: string; /** agenda de visitas no grupo */ grupo: string;
  /** pendências do Planejamento dos clientes da agenda de hoje */ visitas: string;
}
export const HORARIOS_PADRAO: Horarios = { manha: "07:30", resumo: "18:00", amostras: "14:00", grupo: "08:30", visitas: "08:00" };

export async function lerHorarios(): Promise<Horarios> {
  const c = await prisma.configuracao.findUnique({ where: { chave: "telegram.horarios" } });
  const v = (c?.valor ?? {}) as Partial<Horarios>;
  return { manha: v.manha ?? HORARIOS_PADRAO.manha, resumo: v.resumo ?? HORARIOS_PADRAO.resumo, amostras: v.amostras ?? HORARIOS_PADRAO.amostras, grupo: v.grupo ?? HORARIOS_PADRAO.grupo, visitas: v.visitas ?? HORARIOS_PADRAO.visitas };
}

// ---------- Já falou com a pessoa hoje? ----------

/** Quem mandou mensagem ao bot desde que o servidor subiu (usuarioId -> quando). Complementa o banco. */
const g = globalThis as unknown as { __telegramUltimaConversa?: Map<string, number> };
const ultimaConversa = (g.__telegramUltimaConversa ??= new Map());

/** Chamado quando a pessoa escreve ou manda áudio ao bot (conversa particular). */
export function registrarConversa(usuarioId: string, quando = new Date()) {
  ultimaConversa.set(usuarioId, quando.getTime());
}

/** Registro de "nada a avisar" de manhã: não saiu mensagem nenhuma. */
const SEM_AVISO = "(nada a avisar)";

/** Início do dia `hoje` em São Paulo (UTC-3, sem horário de verão). */
export const inicioDoDiaSP = (hoje: Date) => new Date(`${chave(hoje)}T00:00:00-03:00`);

/**
 * Regra do Jorge: se o bot já deu bom dia ou já conversou com a pessoa hoje, a próxima mensagem não repete o "bom dia".
 * Conta: mensagem enviada hoje (aviso da manhã, pergunta da programação, manual…), pergunta feita à IA hoje
 * ou mensagem da pessoa ao bot hoje.
 */
export async function jaFalouHoje(usuarioId: string, hoje: Date) {
  const desde = inicioDoDiaSP(hoje);
  if ((ultimaConversa.get(usuarioId) ?? 0) >= desde.getTime()) return true;
  const [envio, pergunta] = await Promise.all([
    prisma.telegramEnvio.findFirst({
      where: { usuarioId, ok: true, criadoEm: { gte: desde }, NOT: { texto: SEM_AVISO } },
      select: { id: true },
    }),
    prisma.iaPergunta.findFirst({ where: { usuarioId, criadoEm: { gte: desde } }, select: { id: true } }),
  ]);
  return Boolean(envio || pergunta);
}

// ---------- Envio com registro ----------

/** Envia e registra. Com `chave`, o mesmo aviso nunca sai duas vezes (ex.: reinício do servidor). */
export async function enviarRegistrado(
  destino: { usuarioId: string | null; chatId: bigint | null },
  tipo: string, html: string, opcoes: { chave?: string; enviadoPorId?: string; referencia?: string } = {},
) {
  if (opcoes.chave && await prisma.telegramEnvio.findUnique({ where: { chave: opcoes.chave }, select: { id: true } })) return "repetido";
  // Sem Telegram ligado (só notificações do app): registra como enviado e segue só para o push
  const { erro, mensagemId } = destino.chatId === null ? { erro: null, mensagemId: null } : await enviarTextoComId(destino.chatId, html);
  await prisma.telegramEnvio.create({
    data: {
      usuarioId: destino.usuarioId, tipo, texto: html.slice(0, 4000), ok: !erro, erro,
      // Falhou: não grava a chave, para tentar de novo na próxima volta
      chave: erro ? null : opcoes.chave ?? null, enviadoPorId: opcoes.enviadoPorId ?? null,
      mensagemId: mensagemId === null ? null : BigInt(mensagemId), referencia: opcoes.referencia ?? null,
    },
  }).catch(() => undefined);
  // Mesmo aviso, resumido, nas notificações do app (aparelhos que ativaram). Não atrapalha o Telegram se falhar.
  // Aviso com chave que falhou no Telegram é tentado de novo a cada volta: aí a notificação espera dar certo, para não repetir.
  if (destino.usuarioId && !(erro && opcoes.chave)) await enviarPushDoAviso(destino.usuarioId, tipo, html).catch((e) => console.warn("[push]", (e as Error).message));
  return erro;
}

/** Quem recebe avisos: Telegram ligado ou notificações do app ativadas em algum aparelho. */
export const COM_CANAL = { OR: [{ telegramChatId: { not: null } }, { pushAssinaturas: { some: {} } }] };

const vinculados = () => prisma.usuario.findMany({
  where: { ativo: true, ...COM_CANAL },
  select: { id: true, telegramChatId: true },
});

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// ---------- Ritmo de compra (envio em ritmo-aviso.ts) ----------

const CHAVE_RITMO_VENDEDORES = "telegram.ritmo_vendedores";

/** Aviso de ritmo vai para os vendedores? Padrão sim (Jorge, 2026-12-17); o admin pode segurar só para administradores. */
export async function lerRitmoVendedores() {
  const c = await prisma.configuracao.findUnique({ where: { chave: CHAVE_RITMO_VENDEDORES } });
  return c?.valor !== false;
}
export async function gravarRitmoVendedores(ligar: boolean) {
  await prisma.configuracao.upsert({ where: { chave: CHAVE_RITMO_VENDEDORES }, create: { chave: CHAVE_RITMO_VENDEDORES, valor: ligar }, update: { valor: ligar } });
}

// ---------- Manhã ----------

/** `saudar` = false quando já falou com a pessoa hoje: abre só com o dia, sem "Bom dia". */
export async function textoManha(ctx: Contexto, hoje: Date, saudar = true) {
  const blocos: string[] = [];
  /** Tarefas mostradas (ordem da mensagem), para a resposta atualizar o Planejamento */
  let tarefas: string[] = [];
  if (avisoLigado(ctx, "aniversarios")) {
    const lista = (await aniversariantes(ctx.escopo, hoje, 0));
    if (lista.length) blocos.push(`<b>🎂 Aniversariantes de hoje</b>\n${listar(lista, linhaAniversario, 25)}`);
  }
  if (avisoLigado(ctx, "tarefas")) {
    const lista = await tarefasPendentes(ctx, hoje);
    if (lista.length) {
      blocos.push(`<b>📋 Planejamento: vencidas e para hoje</b>\n${listar(lista, linhaTarefa(hoje), 20)}\n${DICA_RESPONDER}`);
      tarefas = lista.slice(0, 20).map((t) => t.id);
    }
  }
  if (avisoLigado(ctx, "amostras")) {
    const lista = await amostrasACobrar(ctx.escopo, hoje);
    if (lista.length) blocos.push(`<b>🧪 Amostras para cobrar retorno</b>\n${listar(lista, linhaAmostra(hoje), 20)}`);
  }
  if (!blocos.length) return null;
  const nome = esc(ctx.usuario.nome.trim().split(/\s+/)[0]);
  const dia = `${DIAS[hoje.getUTCDay()]}, ${dataBR(hoje)}`;
  const topo = saudar ? `☀️ <b>Bom dia, ${nome}!</b> ${dia}` : `📅 <b>${dia[0].toUpperCase()}${dia.slice(1)}</b>`;
  return { texto: [topo, ...blocos].join("\n\n"), tarefas };
}

export async function enviarManha(hoje: Date) {
  let n = 0;
  for (const u of await vinculados()) {
    const k = `manha:${chave(hoje)}:${u.id}`;
    if (await prisma.telegramEnvio.findUnique({ where: { chave: k }, select: { id: true } })) continue;
    try {
      const ctx = await contextoPorUsuario(u.id);
      if (!ctx) continue;
      const m = await textoManha(ctx, hoje, !(await jaFalouHoje(u.id, hoje)));
      // Nada a avisar: registra mesmo assim para não recalcular a cada minuto
      if (!m) { await prisma.telegramEnvio.create({ data: { usuarioId: u.id, tipo: "manha", texto: SEM_AVISO, ok: true, chave: k } }); continue; }
      if (!(await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId }, "manha", m.texto, { chave: k, referencia: refTarefas(m.tarefas) }))) n++;
    } catch (e) {
      console.warn("[telegram] aviso da manhã falhou:", (e as Error).message);
    }
  }
  return n;
}

// ---------- Resumo do fim do dia ----------

export async function enviarResumo(hoje: Date) {
  let n = 0;
  for (const u of await vinculados()) {
    const k = `resumo:${chave(hoje)}:${u.id}`;
    if (await prisma.telegramEnvio.findUnique({ where: { chave: k }, select: { id: true } })) continue;
    try {
      const ctx = await contextoPorUsuario(u.id);
      if (!ctx || !avisoLigado(ctx, "resumo")) continue;
      const texto = await textoFaturado(ctx, hoje, "🌙 Resumo do dia");
      if (!(await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId }, "resumo", texto, { chave: k }))) n++;
    } catch (e) {
      console.warn("[telegram] resumo falhou:", (e as Error).message);
    }
  }
  return n;
}

// ---------- Programado novo ----------

/** Pega os programados ainda não avisados, marca como avisados e manda a cada um o que é da sua carteira. */
export async function avisarProgramadosNovos(hoje: Date) {
  const novos = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const lista = await tx.programacao.findMany({
      where: { avisadoTelegram: false },
      orderBy: { dataPrevista: "asc" },
      take: 500,
      select: {
        id: true, status: true, dataPrevista: true, valor: true, vendedorId: true,
        cliente: { select: { razaoSocial: true, nomeCurto: true } }, vendedor: { select: { nome: true } },
      },
    });
    if (lista.length) await tx.programacao.updateMany({ where: { id: { in: lista.map((p) => p.id) } }, data: { avisadoTelegram: true } });
    return lista.filter((p) => p.status === "PREVISTO");
  });
  if (!novos.length) return 0;
  let n = 0;
  for (const u of await vinculados()) {
    try {
      const ctx = await contextoPorUsuario(u.id);
      if (!ctx || !avisoLigado(ctx, "programado")) continue;
      const meus = ctx.escopo.tudo ? novos : novos.filter((p) => p.vendedorId && (ctx.escopo as { vendedorIds: string[] }).vendedorIds.includes(p.vendedorId));
      if (!meus.length) continue;
      const total = meus.reduce((s, p) => s + Number(p.valor), 0);
      const texto = [
        `<b>📦 ${meus.length === 1 ? "Programado novo" : `${meus.length} programados novos`}</b>${meus.length > 1 ? ` · ${brl(total)}` : ""}`,
        listar(meus, (p) => `${p.dataPrevista < hoje ? "⚠️ " : ""}${dataBR(p.dataPrevista)} ${esc(nomeCliente(p.cliente))} — <b>${brl(Number(p.valor))}</b>${ctx.escopo.tudo && p.vendedor ? ` · ${esc(p.vendedor.nome)}` : ""}`, 25),
      ].join("\n");
      if (!(await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId }, "programado", texto))) n++;
    } catch (e) {
      console.warn("[telegram] aviso de programado falhou:", (e as Error).message);
    }
  }
  return n;
}
