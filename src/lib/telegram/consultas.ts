/**
 * Respostas do bot: cada consulta usa o papel e o escopo do usuário ligado ao chat.
 * Tudo passa por comEscopo() / dadosPainel(), então o RLS do banco garante que
 * o vendedor só vê a própria carteira, como nas telas.
 */
import type { Papel, Prisma } from "@prisma/client";
import { comEscopo, prisma, type Escopo } from "../db";
import { escopoDoUsuario } from "../escopo";
import { PERMISSOES, permissoesEfetivas, type Permissao } from "../rbac";
import { dadosPainel } from "../painel";
import { chave } from "../dias-uteis";
import { segundaDaSemana, somarDias } from "../datas";
import { COMANDOS, MESES, brl, dataBR, esc, listar, normalizar, pct, type Comando } from "./formato";
import { nomeCliente } from "../nome-curto";
import { PERMISSOES_DE_VALORES, semValoresPorTipo } from "./sigilo";

export interface Contexto {
  usuario: {
    id: string; nome: string; papel: Papel; vendedorId: string | null;
    telegramAvisosDesligados: string[]; permissoesExtra: string[]; permissoesRemovidas: string[];
  };
  escopo: Escopo;
  permissoes: Set<Permissao>;
  /** Técnico ou laboratório: sem nenhum valor (faturado, preço, margem) no Telegram */
  tecnico: boolean;
  /** Acesso total no bot (opção ligada pelo admin na tela Telegram) */
  acessoTotal: boolean;
}

const SELECAO_USUARIO = {
  id: true, nome: true, papel: true, vendedorId: true, ativo: true,
  telegramAvisosDesligados: true, permissoesExtra: true, permissoesRemovidas: true, telegramAcessoTotal: true,
  vendedor: { select: { tipo: true } },
} as const;

/**
 * Técnico e laboratório (pessoa da Equipe com tipo TECNICO ou LABORATORIO) nunca veem valores no Telegram:
 * faturado, metas, programado, preços, valores médios ou margem. O corte é aqui, no servidor,
 * então vale para comandos fixos, avisos e perguntas à IA, seja qual for o papel do usuário.
 * O acesso total NÃO desfaz essa trava (veja sigilo.ts).
 */
export { PERMISSOES_DE_VALORES };

/** No bot só existe leitura: com acesso total, a pessoa recebe todas as permissões de ver. */
const PERMISSOES_DE_LEITURA = (Object.keys(PERMISSOES) as Permissao[]).filter((p) => p.endsWith(".ver"));

export type UsuarioDoContexto = Prisma.UsuarioGetPayload<{ select: typeof SELECAO_USUARIO }>;

export function montarContexto(u: UsuarioDoContexto, escopo: Escopo): Contexto {
  // Administrador nunca tem a trava, mesmo marcado como técnico na Equipe (pedido do Jorge, 2026-12-13)
  const tecnico = u.papel !== "ADMIN" && semValoresPorTipo(u.vendedor?.tipo);
  const permissoes = permissoesEfetivas(u);
  if (u.telegramAcessoTotal) for (const p of PERMISSOES_DE_LEITURA) permissoes.add(p);
  if (tecnico) {
    // Técnico/laboratório: tira valores SEMPRE, mesmo com acesso total; sem SQL livre nem "acesso total".
    for (const p of PERMISSOES_DE_VALORES) permissoes.delete(p);
    return { usuario: u, escopo: u.telegramAcessoTotal ? { tudo: true } : escopo, permissoes, tecnico: true, acessoTotal: false };
  }
  if (u.telegramAcessoTotal) return { usuario: u, escopo: { tudo: true }, permissoes, tecnico: false, acessoTotal: true };
  return { usuario: u, escopo, permissoes, tecnico: false, acessoTotal: false };
}

/** Lê o usuário de novo a cada mensagem: desativar ou trocar o papel vale na hora. */
export async function contextoPorChat(chatId: bigint): Promise<Contexto | "inativo" | null> {
  const u = await prisma.usuario.findUnique({ where: { telegramChatId: chatId }, select: SELECAO_USUARIO });
  if (!u) return null;
  if (!u.ativo) return "inativo";
  return montarContexto(u, await escopoDoUsuario(u));
}

export async function contextoPorUsuario(id: string): Promise<Contexto | null> {
  const u = await prisma.usuario.findUnique({ where: { id }, select: SELECAO_USUARIO });
  if (!u || !u.ativo) return null;
  return montarContexto(u, await escopoDoUsuario(u));
}

export const SEM_PERMISSAO = "🔒 Seu usuário não tem acesso a essa informação no sistema.";
const PERMISSAO_DO_COMANDO: Partial<Record<Comando, Permissao>> = {
  faturado: "painel.ver",
  programado: "programacao.ver",
  agenda: "agenda.ver",
  aniversariantes: "cliente.ver",
  tarefas: "cliente.ver",
  amostras: "cliente.ver",
  cliente: "cliente.ver",
};

export const podeComando = (ctx: Contexto, cmd: Comando) => {
  const p = PERMISSAO_DO_COMANDO[cmd];
  return !p || ctx.permissoes.has(p);
};

const iaLigadaTexto = () => (process.env.GROQ_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim())
  ? "<i>Ou pergunte do seu jeito, por exemplo: \"quais clientes mais caíram este ano?\" ou \"como está o Sandro na meta?\". A IA responde só com o que você pode ver no sistema.</i>"
  : "<i>Também entendo frases simples, como \"faturado do mês\" ou \"cliente malwee\".</i>";

const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const inicioMes = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const DIA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function textoAjuda(ctx: Contexto | null) {
  const linhas = COMANDOS.filter((c) => !ctx || podeComando(ctx, c.cmd)).map((c) => `/${c.cmd} — ${esc(c.descricao)}`);
  return [
    ctx ? `Olá, ${esc(primeiroNome(ctx.usuario.nome))}! O que você quer consultar?` : "Comandos do Sales ERP:",
    "",
    ...linhas,
    "",
    iaLigadaTexto(),
  ].join("\n");
}

// ---------- Faturado ----------

export async function textoFaturado(ctx: Contexto, hoje: Date, titulo?: string, porVendedor = true) {
  const ano = hoje.getUTCFullYear(), mes = hoje.getUTCMonth() + 1;
  const { painel: p, ranking } = await dadosPainel(ctx.escopo, ano, mes, hoje);
  const quem = ctx.escopo.tudo ? "Empresa" : "Sua carteira";
  const temMeta = p.meta > 0;
  const fonte = p.dataFonte
    ? ` · dados até ${dataBR(p.dataFonte)}${p.fonte === "relatorio" ? " (relatório de vendas)" : p.fonte === "fotos" ? " (foto diária)" : ""}`
    : "";
  const linhas = [
    `<b>${titulo ?? "📊 Faturado"} — ${MESES[mes - 1]}/${ano}</b>`,
    `<i>${quem}</i>`,
    "",
    `Meta: ${temMeta ? brl(p.meta) : "não definida"}`,
    `Faturado: <b>${brl(p.faturado)}</b>${temMeta ? ` (${pct(p.atingidoPct)} da meta)` : ""}`,
  ];
  if (temMeta) {
    const falta = p.faltaParaMeta > 0
      ? `Falta: ${brl(p.faltaParaMeta)}${p.necessarioPorDiaUtil !== null ? ` · ${brl(p.necessarioPorDiaUtil)} por dia útil` : ""}`
      : "✅ Meta batida!";
    linhas.push(falta);
  }
  if (p.forecast !== null) linhas.push(`Forecast: ${brl(p.forecast)}${temMeta ? ` (${pct(p.forecastPct)})` : ""}`);
  linhas.push(`Programado: ${brl(p.programado)} <i>(não conta como atingido)</i>`);
  linhas.push(`Dias úteis: ${p.diasUteisDecorridos} de ${p.diasUteisTotal}${fonte}`);
  if (porVendedor && ctx.escopo.tudo && ranking.length) {
    linhas.push("", "<b>Por vendedor</b>");
    linhas.push(listar(ranking, (r) => `• ${esc(r.nome)}: ${brl(r.faturado)}${r.meta > 0 ? ` (${pct(r.pct)})` : ""}`, 12));
  }
  return linhas.join("\n");
}

// ---------- Programado ----------

export async function textoProgramado(ctx: Contexto, hoje: Date) {
  const itens = await comEscopo(ctx.escopo, (tx) => tx.programacao.findMany({
    where: { status: "PREVISTO", dataPrevista: { gte: inicioMes(hoje) } },
    orderBy: { dataPrevista: "asc" },
    take: 200,
    select: { dataPrevista: true, valor: true, cliente: { select: { razaoSocial: true, nomeCurto: true } }, vendedor: { select: { nome: true } } },
  }));
  if (!itens.length) return "📦 Nenhum programado em aberto.";
  const total = itens.reduce((s, i) => s + Number(i.valor), 0);
  const atrasados = itens.filter((i) => i.dataPrevista < hoje);
  const linha = (i: (typeof itens)[number]) =>
    `${i.dataPrevista < hoje ? "⚠️ " : ""}${dataBR(i.dataPrevista)} ${esc(nomeCliente(i.cliente))} — ${brl(Number(i.valor))}${ctx.escopo.tudo && i.vendedor ? ` · ${esc(i.vendedor.nome)}` : ""}`;
  return [
    `<b>📦 Programado a faturar</b>`,
    `Total: <b>${brl(total)}</b> em ${itens.length} ${itens.length === 1 ? "pedido" : "pedidos"}${atrasados.length ? ` · ⚠️ ${atrasados.length} atrasado(s)` : ""}`,
    "<i>Programado não conta como atingido da meta.</i>",
    "",
    listar(itens, linha, 30),
  ].join("\n");
}

// ---------- Agenda ----------

export async function textoAgenda(ctx: Contexto, hoje: Date, arg = "") {
  const segunda = segundaDaSemana(hoje);
  const sabado = somarDias(segunda, 5);
  // "/agenda todos" mostra a agenda de hoje de todo mundo que o usuário enxerga
  const propria = !!ctx.usuario.vendedorId && !/todos|equipe|geral/.test(normalizar(arg));
  const itens = await comEscopo(ctx.escopo, (tx) => tx.agendaVisita.findMany({
    where: propria
      ? { pessoaId: ctx.usuario.vendedorId!, data: { gte: segunda, lt: sabado } }
      : { data: hoje },
    orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
    select: { data: true, descricao: true, assunto: true, pessoa: { select: { nome: true } }, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
  })).then((l) => l.map((i) => ({ ...i, descricao: i.cliente ? nomeCliente(i.cliente) : i.descricao })));
  if (propria) {
    if (!itens.length) return `🗓️ Sua agenda da semana de ${dataBR(segunda)} está vazia.${ctx.escopo.tudo ? "\nPara ver a de todos hoje: <code>/agenda todos</code>" : ""}`;
    const porDia = new Map<string, typeof itens>();
    for (const i of itens) porDia.set(chave(i.data), [...(porDia.get(chave(i.data)) ?? []), i]);
    const blocos = [...porDia.values()].map((l) =>
      `<b>${DIA_SEMANA[l[0].data.getUTCDay()]} ${dataBR(l[0].data)}${chave(l[0].data) === chave(hoje) ? " (hoje)" : ""}</b>\n` +
      l.map((i) => `• ${esc(i.descricao)}${i.assunto ? ` — <i>${esc(i.assunto)}</i>` : ""}`).join("\n"));
    return [`<b>🗓️ Sua agenda — semana de ${dataBR(segunda)}</b>`, ...blocos, ...(ctx.escopo.tudo ? ["<i>Agenda de todos hoje: /agenda todos</i>"] : [])].join("\n\n");
  }
  if (!itens.length) return `🗓️ Nenhuma visita na agenda de hoje (${dataBR(hoje)}).`;
  return [`<b>🗓️ Agenda de hoje (${dataBR(hoje)})</b>`, "",
    listar(itens, (i) => `• <b>${esc(i.pessoa.nome)}</b>: ${esc(i.descricao)}${i.assunto ? ` — <i>${esc(i.assunto)}</i>` : ""}`, 40)].join("\n");
}

// ---------- Aniversariantes ----------

export async function aniversariantes(escopo: Escopo, hoje: Date, dias: number) {
  const contatos = await comEscopo(escopo, (tx) => tx.contato.findMany({
    where: { aniversario: { not: null }, cliente: { id: { not: "" } } }, // join força o RLS do cliente
    select: { nome: true, cargo: true, telefone: true, aniversario: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
  }));
  const porMmdd = new Map<string, Date>();
  for (let i = 0; i <= dias; i++) { const d = somarDias(hoje, i); porMmdd.set(chave(d).slice(5), d); }
  return contatos
    .filter((c) => c.aniversario && porMmdd.has(chave(c.aniversario).slice(5)))
    .map((c) => ({ nome: c.nome, cargo: c.cargo, telefone: c.telefone, empresa: nomeCliente(c.cliente), dia: porMmdd.get(chave(c.aniversario!).slice(5))! }))
    .sort((a, b) => a.dia.getTime() - b.dia.getTime() || a.nome.localeCompare(b.nome));
}

export const linhaAniversario = (a: { nome: string; cargo: string | null; empresa: string; telefone?: string | null }) =>
  `🎂 ${esc(a.nome)}${a.cargo ? ` (${esc(a.cargo)})` : ""} — ${esc(a.empresa)}${a.telefone ? ` · ${esc(a.telefone)}` : ""}`;

export async function textoAniversariantes(ctx: Contexto, hoje: Date) {
  const lista = await aniversariantes(ctx.escopo, hoje, 7);
  const deHoje = lista.filter((a) => chave(a.dia) === chave(hoje));
  const proximos = lista.filter((a) => chave(a.dia) !== chave(hoje));
  if (!lista.length) return "🎂 Nenhum aniversariante hoje nem nos próximos 7 dias.";
  const r = ["<b>🎂 Aniversariantes</b>", ""];
  r.push(deHoje.length ? `<b>Hoje</b>\n${listar(deHoje, linhaAniversario, 30)}` : "Hoje: ninguém.");
  if (proximos.length) r.push("", `<b>Próximos 7 dias</b>\n${listar(proximos, (a) => `${dataBR(a.dia)} · ${linhaAniversario(a)}`, 30)}`);
  return r.join("\n");
}

// ---------- Tarefas do Planejamento ----------

const PRIORIDADE = { BAIXA: "baixa", MEDIA: "média", ALTA: "alta", URGENTE: "URGENTE" } as const;

/** Estratégias abertas com prazo até `ate`. Quem tem carteira vê as que é responsável; quem não tem e vê tudo, todas. */
export async function tarefasPendentes(ctx: Contexto, ate: Date) {
  const vid = ctx.usuario.vendedorId;
  if (!vid && !ctx.escopo.tudo) return [];
  return comEscopo(ctx.escopo, (tx) => tx.estrategia.findMany({
    where: {
      status: { in: ["A_FAZER", "EM_ANDAMENTO"] },
      prazo: { not: null, lte: ate },
      ...(vid ? { responsaveis: { has: vid } } : {}),
    },
    orderBy: [{ prazo: "asc" }, { prioridade: "desc" }],
    take: 100,
    select: { titulo: true, prazo: true, prioridade: true, produto: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
  }));
}

export const linhaTarefa = (hoje: Date) => (t: Awaited<ReturnType<typeof tarefasPendentes>>[number]) => {
  const k = chave(t.prazo!), h = chave(hoje);
  const marca = k < h ? "⚠️ venceu" : k === h ? "⏰ hoje" : "📌";
  return `${marca} ${dataBR(t.prazo!)} · <b>${esc(nomeCliente(t.cliente))}</b>: ${esc(t.titulo)}${t.produto ? ` (${esc(t.produto)})` : ""}${t.prioridade === "ALTA" || t.prioridade === "URGENTE" ? ` · prioridade ${PRIORIDADE[t.prioridade]}` : ""}`;
};

export async function textoTarefas(ctx: Contexto, hoje: Date) {
  const lista = await tarefasPendentes(ctx, somarDias(hoje, 7));
  if (!lista.length) return "✅ Nenhuma tarefa do Planejamento vencida ou vencendo nos próximos 7 dias.";
  return [`<b>📋 Planejamento — tarefas com prazo até ${dataBR(somarDias(hoje, 7))}</b>`, "", listar(lista, linhaTarefa(hoje), 30)].join("\n");
}

// ---------- Amostras ----------

export async function amostrasACobrar(escopo: Escopo, ate: Date) {
  return comEscopo(escopo, (tx) => tx.amostra.findMany({
    where: { status: { in: ["ENVIADA", "EM_TESTE"] }, cobrarEm: { not: null, lte: ate } },
    orderBy: { cobrarEm: "asc" },
    take: 100,
    select: { produto: true, contato: true, cobrarEm: true, dataEnvio: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
  }));
}

export const linhaAmostra = (hoje: Date) => (a: Awaited<ReturnType<typeof amostrasACobrar>>[number]) =>
  `${chave(a.cobrarEm!) <= chave(hoje) ? "⚠️" : "🧪"} ${dataBR(a.cobrarEm!)} · <b>${esc(nomeCliente(a.cliente))}</b>: ${esc(a.produto)}${a.contato ? ` · falar com ${esc(a.contato)}` : ""} <i>(enviada ${dataBR(a.dataEnvio)})</i>`;

export async function textoAmostras(ctx: Contexto, hoje: Date) {
  const lista = await amostrasACobrar(ctx.escopo, somarDias(hoje, 3));
  if (!lista.length) return "🧪 Nenhuma amostra para cobrar retorno agora.";
  return [`<b>🧪 Amostras para cobrar retorno</b>`, "", listar(lista, linhaAmostra(hoje), 30)].join("\n");
}

// ---------- Cliente ----------

export async function textoCliente(ctx: Contexto, hoje: Date, busca: string) {
  const q = busca.trim().slice(0, 80);
  if (q.length < 2) return "Escreva o nome do cliente. Ex.: <code>/cliente malwee</code>";
  return comEscopo(ctx.escopo, async (tx) => {
    const achados = await tx.cliente.findMany({
      where: { OR: [
        { razaoSocial: { contains: q, mode: "insensitive" } },
        { nomeFantasia: { contains: q, mode: "insensitive" } },
        { nomeCurto: { contains: q, mode: "insensitive" } },
        { codigo: q },
      ] },
      orderBy: { razaoSocial: "asc" },
      take: 10,
      select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true, cidade: true, uf: true, prazo: true, vendedor: { select: { nome: true } } },
    });
    if (!achados.length) return `Não achei cliente com "${esc(q)}"${ctx.escopo.tudo ? "" : " na sua carteira"}.`;
    const exato = achados.find((c) => c.razaoSocial.toLowerCase() === q.toLowerCase() || c.nomeCurto?.toLowerCase() === q.toLowerCase() || c.codigo === q);
    if (achados.length > 1 && !exato) {
      return [`Achei ${achados.length}${achados.length === 10 ? "+" : ""} clientes. Qual deles?`, "",
        ...achados.map((c) => `• <code>/cliente ${esc(c.codigo ?? nomeCliente(c))}</code> ${c.codigo ? esc(nomeCliente(c)) : ""}`)].join("\n");
    }
    const c = exato ?? achados[0];
    const cabecalho = [
      `<b>🏢 ${esc(nomeCliente(c))}</b>${c.codigo ? ` (${esc(c.codigo)})` : ""}`,
      nomeCliente(c) !== c.razaoSocial ? esc(c.razaoSocial) : null,
      [c.cidade, c.uf].filter(Boolean).map((x) => esc(x!)).join("/") || null,
      `Vendedor: ${c.vendedor ? esc(c.vendedor.nome) : "sem vendedor"}${c.prazo && ctx.permissoes.has("faturamento.ver") ? ` · prazo ${esc(c.prazo)}` : ""}`,
    ].filter((x) => x !== null);
    // Sem permissão de ver valores (ex.: técnico): só o cadastro
    if (!ctx.permissoes.has("faturamento.ver")) return cabecalho.join("\n");
    const ano = hoje.getUTCFullYear(), mes = hoje.getUTCMonth() + 1;
    const [meses, prog] = await Promise.all([
      tx.vendaMensal.groupBy({
        by: ["ano", "mes"], _sum: { valor: true },
        where: { clienteId: c.id, ano: { gte: ano - 1 } },
        orderBy: [{ ano: "asc" }, { mes: "asc" }],
      }),
      tx.programacao.findMany({
        where: { clienteId: c.id, status: "PREVISTO" }, orderBy: { dataPrevista: "asc" }, take: 5,
        select: { dataPrevista: true, valor: true },
      }),
    ]);
    const val = (a: number, m: number) => Number(meses.find((x) => x.ano === a && x.mes === m)?._sum.valor ?? 0);
    let anoAtual = 0, anoAnterior = 0;
    for (let m = 1; m <= mes; m++) { anoAtual += val(ano, m); anoAnterior += val(ano - 1, m); }
    const ultimos: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(ano, mes - 1 - i, 1));
      const a = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
      ultimos.push(`${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}: ${brl(val(a, m))}`);
    }
    const ultimaCompra = [...meses].reverse().find((x) => Number(x._sum.valor ?? 0) > 0);
    const variacao = anoAnterior > 0 ? anoAtual / anoAnterior - 1 : null;
    const r = [
      ...cabecalho,
      "",
      `Faturado ${ano} (jan–${MESES[mes - 1].slice(0, 3)}): <b>${brl(anoAtual)}</b>`,
      `Mesmo período ${ano - 1}: ${brl(anoAnterior)}${variacao !== null ? ` (${variacao >= 0 ? "+" : ""}${pct(variacao)})` : ""}`,
      `Última compra: ${ultimaCompra ? `${MESES[ultimaCompra.mes - 1]}/${ultimaCompra.ano}` : "sem registro"}`,
      "",
      "<b>Últimos 6 meses</b>",
      ...ultimos,
    ].filter((x) => x !== null);
    if (prog.length && ctx.permissoes.has("programacao.ver")) {
      r.push("", "<b>Programado em aberto</b>", ...prog.map((p) => `${p.dataPrevista < hoje ? "⚠️ " : ""}${dataBR(p.dataPrevista)} — ${brl(Number(p.valor))}`));
    }
    return r.join("\n");
  });
}
