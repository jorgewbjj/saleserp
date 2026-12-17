/**
 * Criar tarefa do Planejamento pelo Telegram, por texto ou áudio (pedido do Jorge, 2026-12-17).
 * - "criar tarefa na Malwee: apresentar o Hanierperse até 20/01, responsável Sandro" → a IA (extrairJson) separa
 *   cliente, tarefa, produto, prazo, responsáveis, prioridade e observação.
 * - O que faltar ou não ficar claro (cliente não achado ou mais de um parecido, tarefa, prazo, responsável que
 *   não está na Equipe) o bot pergunta; a resposta seguinte completa o rascunho. "cancelar" desiste.
 * - Rascunho fica na memória do servidor por 30 min (reinício do servidor perde o rascunho).
 * - Precisa de cliente.editar (como na tela). Cliente buscado dentro da carteira de quem pede (mesmo escopo da tela).
 * - Responsável não dito = vendedor da carteira do cliente (como na tela); sem carteira, quem pediu.
 */
import type { PrioridadeEstrategia } from "@prisma/client";
import { comEscopo, prisma } from "../db";
import { chave } from "../dias-uteis";
import { nomeCliente } from "../nome-curto";
import { avisar } from "../tempo-real";
import { melhores, notaBusca } from "./busca";
import type { Contexto } from "./consultas";
import { dataBR, esc, lerData, normalizar } from "./formato";
import { extrairJson } from "./ia";
import { acharClientes } from "./ia-ferramentas";

const VALIDADE_MS = 30 * 60_000;

interface ClienteOpcao { id: string; nome: string; vendedorId: string | null }
export interface Rascunho {
  cliente: ClienteOpcao | null;
  /** Clientes parecidos esperando a pessoa escolher */
  opcoes: ClienteOpcao[];
  /** O que a pessoa disse do cliente quando não achamos */
  clienteDito: string | null;
  titulo: string | null;
  produto: string | null;
  prazo: Date | null;
  semPrazo: boolean;
  responsaveis: { id: string; nome: string }[];
  responsaveisNaoAchados: string[];
  prioridade: PrioridadeEstrategia | null;
  descricao: string | null;
  em: number;
}

const g = globalThis as unknown as { __rascunhosTarefa?: Map<string, Rascunho> };
const rascunhos: Map<string, Rascunho> = (g.__rascunhosTarefa ??= new Map());

export function rascunhoDe(usuarioId: string, agora = Date.now()) {
  const r = rascunhos.get(usuarioId);
  if (r && agora - r.em > VALIDADE_MS) { rascunhos.delete(usuarioId); return null; }
  return r ?? null;
}
export const esquecerRascunho = (usuarioId: string) => rascunhos.delete(usuarioId);

/** "cria uma tarefa na Malwee…", "nova tarefa para a Karsten", "anota uma tarefa: …" */
export function pedeTarefaNova(texto: string) {
  const t = normalizar(texto);
  return /\b(cri[ae]r?|crie|criando|cadastr\w*|abr[aei]r?|adicion\w*|lanc\w*|inclu\w*|coloc\w*|anot\w*|registr\w*|bot[ae]|p[oõ]e|nova|novo)\b[^.?!\n]{0,25}\btarefas?\b/.test(t)
    || /\btarefas? nova\b/.test(t);
}

const PRIORIDADE_IA: Record<string, PrioridadeEstrategia> = { baixa: "BAIXA", media: "MEDIA", alta: "ALTA", urgente: "URGENTE" };

const vazio = (): Rascunho => ({
  cliente: null, opcoes: [], clienteDito: null, titulo: null, produto: null, prazo: null, semPrazo: false,
  responsaveis: [], responsaveisNaoAchados: [], prioridade: null, descricao: null, em: Date.now(),
});

export const INSTRUCAO_NOVA = (r: Rascunho, hoje: Date) => `Hoje é ${chave(hoje)}. Um vendedor está criando uma tarefa no Planejamento comercial (por cliente) pelo Telegram.
${r.titulo || r.cliente || r.opcoes.length ? `Já anotado: ${JSON.stringify({
    cliente: r.cliente?.nome ?? r.clienteDito, tarefa: r.titulo, produto: r.produto, prazo: r.prazo ? chave(r.prazo) : r.semPrazo ? "sem prazo" : null,
    responsaveis: r.responsaveis.map((x) => x.nome),
  })}\n` : ""}${r.opcoes.length ? `Ele precisa escolher o cliente entre:\n${r.opcoes.map((o, i) => `${i + 1}: ${o.nome}`).join("\n")}\n` : ""}Leia a mensagem e devolva JSON {"cancelar":false,"cliente":"","cliente_opcao":0,"tarefa":"","produto":"","prazo":"AAAA-MM-DD ou vazio","sem_prazo":false,"responsaveis":[],"responsavel_carteira":false,"prioridade":"baixa|media|alta|urgente|","observacao":""}.
- Preencha só o que a mensagem diz; o resto vazio (o que já foi anotado fica).
- cliente: nome da empresa como ele falou (sem "na", "para a"). cliente_opcao: número da lista acima, se ele escolheu um.
- tarefa: o que deve ser feito, curto e no infinitivo (ex.: "Apresentar o Hanierperse", "Levar amostra de reativo", "Cotar preço do RED 2045"). Não repita cliente, prazo nem responsável na tarefa.
- produto: produto citado, se houver (ex.: Hanierperse, Hanircron, RED 2045).
- prazo: "até 20/01", "dia 15", "semana que vem" (segunda da próxima semana), "fim do mês" (último dia do mês), "mês que vem" (dia 1 do próximo mês); calcule a partir de hoje. "sem prazo", "não tem prazo" = sem_prazo true.
- responsaveis: nomes de pessoas da equipe que vão cuidar ("responsável Sandro", "o Beto e eu"); "eu"/"comigo" = "eu". "o da carteira", "deixa o padrão", "tanto faz" = responsavel_carteira true.
- observacao: detalhe extra que não é tarefa nem prazo.
- cancelar true só se ele desistir ("cancela", "esquece", "deixa pra lá").`;

/** Junta o que a IA leu no rascunho. Devolve o rascunho novo (clientes e responsáveis ainda por buscar ficam em `*Dito`). */
export function juntar(r: Rascunho, j: Record<string, unknown>, hoje: Date) {
  const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
  const novo: Rascunho & { buscarCliente: string | null; buscarResp: string[] } = { ...r, em: Date.now(), buscarCliente: null, buscarResp: [] };
  const opcao = Number(j.cliente_opcao);
  if (r.opcoes.length && opcao >= 1 && opcao <= r.opcoes.length) { novo.cliente = r.opcoes[opcao - 1]; novo.opcoes = []; }
  else if (s(j.cliente, 120)) novo.buscarCliente = s(j.cliente, 120);
  if (s(j.tarefa, 300)) novo.titulo = s(j.tarefa, 300);
  if (s(j.produto, 200)) novo.produto = s(j.produto, 200);
  const prazo = lerData(j.prazo, hoje);
  if (prazo) { novo.prazo = prazo; novo.semPrazo = false; } else if (j.sem_prazo === true) { novo.prazo = null; novo.semPrazo = true; }
  if (Array.isArray(j.responsaveis)) novo.buscarResp = j.responsaveis.map((x) => String(x ?? "").trim()).filter(Boolean).slice(0, 6);
  const p = PRIORIDADE_IA[normalizar(String(j.prioridade ?? ""))];
  if (p) novo.prioridade = p;
  if (s(j.observacao, 1000)) novo.descricao = [r.descricao, s(j.observacao, 1000)].filter(Boolean).join("\n");
  return novo;
}

/** O que ainda falta perguntar (vazio = pode criar). */
export function faltando(r: Rascunho): string[] {
  const f: string[] = [];
  if (!r.cliente) {
    if (r.opcoes.length) f.push(`Achei mais de um cliente parecido. Qual deles?\n${r.opcoes.map((o, i) => `  ${i + 1}. ${esc(o.nome)}`).join("\n")}`);
    else if (r.clienteDito) f.push(`Não achei o cliente "<b>${esc(r.clienteDito)}</b>" na sua carteira. Qual é o nome dele no sistema?`);
    else f.push("Em qual <b>cliente</b>?");
  }
  if (!r.titulo) f.push("O que é a <b>tarefa</b>? (ex.: apresentar o Hanierperse, levar amostra)");
  if (r.responsaveisNaoAchados.length) f.push(`Não achei na Equipe: <b>${esc(r.responsaveisNaoAchados.join(", "))}</b>. Quem é o responsável?`);
  if (!r.prazo && !r.semPrazo) f.push("Qual o <b>prazo</b>? (ex.: 20/01, fim do mês, ou <i>sem prazo</i>)");
  return f;
}

function resumo(r: Rascunho) {
  return [
    r.cliente ? `Cliente: <b>${esc(r.cliente.nome)}</b>` : null,
    r.titulo ? `Tarefa: ${esc(r.titulo)}${r.produto ? ` (${esc(r.produto)})` : ""}` : null,
    r.prazo ? `Prazo: ${dataBR(r.prazo)}` : null,
    r.responsaveis.length ? `Responsável: ${esc(r.responsaveis.map((x) => x.nome).join(", "))}` : null,
  ].filter(Boolean).join("\n");
}

async function acharResponsaveis(ctx: Contexto, nomes: string[]) {
  const equipe = await prisma.vendedor.findMany({ where: { ativo: true }, select: { id: true, nome: true, codigo: true } });
  const achados: { id: string; nome: string }[] = [], nao: string[] = [];
  for (const n of nomes) {
    if (/^(eu|mim|comigo|eu mesmo)$/i.test(normalizar(n))) {
      const eu = equipe.find((v) => v.id === ctx.usuario.vendedorId);
      if (eu) achados.push({ id: eu.id, nome: eu.nome }); else nao.push(n);
      continue;
    }
    const m = melhores(equipe, (v) => notaBusca(n, v.nome, v.codigo), 2);
    if (m.length === 1 && m[0].nota >= 40) achados.push({ id: m[0].item.id, nome: m[0].item.nome }); else nao.push(n);
  }
  return { achados, nao };
}

/**
 * Trata a mensagem como criação de tarefa (pedido novo ou resposta a uma pergunta do rascunho).
 * Devolve o texto para a pessoa, ou null quando havia rascunho mas a mensagem não tem nada dele
 * (ex.: uma pergunta no meio): o rascunho é descartado e a mensagem segue o fluxo normal.
 */
export async function tratarTarefaNova(ctx: Contexto, texto: string, hoje: Date): Promise<string | null> {
  if (!ctx.permissoes.has("cliente.editar")) { esquecerRascunho(ctx.usuario.id); return "🔒 Seu usuário não pode criar tarefas no Planejamento."; }
  const atual = rascunhoDe(ctx.usuario.id) ?? vazio();
  const j = (await extrairJson(INSTRUCAO_NOVA(atual, hoje), texto)) as Record<string, unknown> | null;
  if (!j) {
    esquecerRascunho(ctx.usuario.id);
    return "Para criar tarefa pelo Telegram preciso da IA, que não respondeu agora. Tente de novo em instantes ou crie na tela do Planejamento.";
  }
  if (j.cancelar === true) { esquecerRascunho(ctx.usuario.id); return "👍 Ok, não criei a tarefa."; }
  const temAlgo = Object.entries(j).some(([k, v]) => k !== "cancelar" && (v === true || (typeof v === "number" && v > 0) || (typeof v === "string" && v.trim() !== "") || (Array.isArray(v) && v.length > 0)));
  if (!temAlgo && !pedeTarefaNova(texto)) { esquecerRascunho(ctx.usuario.id); return null; }

  const r = juntar(atual, j, hoje);
  if (r.buscarCliente) {
    const lista = await comEscopo(ctx.escopo, (tx) => acharClientes(tx, r.buscarCliente!, 5));
    const opcoes = lista.map((c) => ({ id: c.id, nome: nomeCliente(c), vendedorId: null as string | null }));
    r.cliente = opcoes.length === 1 ? opcoes[0] : null;
    r.opcoes = opcoes.length > 1 ? opcoes : [];
    r.clienteDito = opcoes.length ? null : r.buscarCliente;
  }
  if (r.buscarResp.length) {
    const { achados, nao } = await acharResponsaveis(ctx, r.buscarResp);
    r.responsaveis = [...new Map([...r.responsaveis, ...achados].map((x) => [x.id, x])).values()];
    r.responsaveisNaoAchados = nao;
  }
  if (j.responsavel_carteira === true) { r.responsaveis = []; r.responsaveisNaoAchados = []; }
  const { buscarCliente: _c, buscarResp: _r, ...rascunho } = r;
  void _c; void _r;

  const falta = faltando(rascunho);
  if (falta.length) {
    rascunhos.set(ctx.usuario.id, rascunho);
    const feito = resumo(rascunho);
    return [`📋 <b>Nova tarefa no Planejamento</b>`, ...(feito ? [feito] : []), "", ...falta, "", "<i>Responda aqui (pode ser áudio) ou diga cancelar.</i>"].join("\n");
  }

  // Tudo certo: cria
  esquecerRascunho(ctx.usuario.id);
  const c = rascunho.cliente!;
  const criada = await comEscopo(ctx.escopo, async (tx) => {
    const cli = await tx.cliente.findUnique({ where: { id: c.id }, select: { vendedorId: true } });
    if (!cli) return null;
    const responsaveis = rascunho.responsaveis.length ? rascunho.responsaveis.map((x) => x.id)
      : cli.vendedorId ? [cli.vendedorId] : ctx.usuario.vendedorId ? [ctx.usuario.vendedorId] : [];
    const ano = (rascunho.prazo ?? hoje).getUTCFullYear();
    const e = await tx.estrategia.create({
      data: {
        ano, clienteId: c.id, vendedorId: cli.vendedorId, titulo: rascunho.titulo!, produto: rascunho.produto,
        descricao: rascunho.descricao ? `${dataBR(hoje)} (Telegram, ${ctx.usuario.nome}): ${rascunho.descricao}` : null,
        prioridade: rascunho.prioridade ?? "MEDIA", prazo: rascunho.prazo, responsaveis,
        criadoPorId: ctx.usuario.id, atualizadoPor: ctx.usuario.nome,
      },
      select: { id: true, ano: true },
    });
    await tx.auditoria.create({ data: { usuarioId: ctx.usuario.id, acao: "estrategia.telegram.criar", entidade: "estrategia", entidadeId: e.id, dados: { texto: texto.slice(0, 500) } } });
    const nomes = (await tx.vendedor.findMany({ where: { id: { in: responsaveis } }, select: { nome: true } })).map((v) => v.nome);
    return { ...e, nomes };
  });
  if (!criada) return "Esse cliente não está mais disponível para você no sistema. Não criei a tarefa.";
  avisar({ canal: `planejamento:${criada.ano}`, id: criada.id, tipo: "criou", por: ctx.usuario.id, porNome: ctx.usuario.nome });
  return [
    `✅ <b>Tarefa criada no Planejamento ${criada.ano}</b>`,
    `Cliente: <b>${esc(c.nome)}</b>`,
    `Tarefa: ${esc(rascunho.titulo!)}${rascunho.produto ? ` (${esc(rascunho.produto)})` : ""}`,
    `Prazo: ${rascunho.prazo ? dataBR(rascunho.prazo) : "sem prazo"}`,
    `Responsável: ${esc(criada.nomes.join(", ") || "ninguém")}`,
    rascunho.prioridade && rascunho.prioridade !== "MEDIA" ? `Prioridade: ${rascunho.prioridade.toLowerCase()}` : null,
    rascunho.descricao ? `<i>${esc(rascunho.descricao)}</i>` : null,
  ].filter(Boolean).join("\n");
}
