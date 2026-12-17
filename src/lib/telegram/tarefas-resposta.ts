/**
 * Atualizar tarefas do Planejamento respondendo no Telegram (pedido do Jorge, 2026-12-17).
 * - O aviso da manhã (bloco "Planejamento") e o aviso de visita (pendências do cliente) guardam na referência
 *   do envio os ids das tarefas mostradas, na mesma ordem da mensagem: "tarefas:<id>,<id>,…".
 * - Quem toca em "Responder" (texto ou áudio) e diz "feito", "em andamento", "adiar para 20/12", "cancelar"…
 *   tem a resposta lida pela IA (extrairJson: Claude ou Groq, conforme IA_PROVEDOR) e a tarefa é atualizada:
 *   status, prazo e uma observação anotada na descrição com data e nome.
 * - Mensagem solta (sem Responder) também vale para as tarefas avisadas à pessoa nos últimos dias,
 *   desde que a IA reconheça de qual tarefa se trata; senão segue para o fluxo normal (pergunta à IA).
 * - Pode atualizar: responsável pela tarefa, dono da carteira do cliente ou quem tem cliente.editar.
 */
import type { StatusEstrategia } from "@prisma/client";
import { ESCOPO_SISTEMA, comEscopo, prisma } from "../db";
import { chave } from "../dias-uteis";
import { somarDias } from "../datas";
import { nomeCliente } from "../nome-curto";
import { avisar } from "../tempo-real";
import type { Contexto } from "./consultas";
import { dataBR, esc, lerData } from "./formato";
import { extrairJson } from "./ia";

export const PREFIXO_TAREFAS = "tarefas:";
const DIAS_SOLTA = 3;
const MAX_LISTA = 40;

/** Referência do envio com as tarefas mostradas (ordem da mensagem). */
export const refTarefas = (ids: string[]) => (ids.length ? PREFIXO_TAREFAS + ids.join(",") : undefined);
export const idsDaRef = (ref: string | null | undefined) =>
  ref?.startsWith(PREFIXO_TAREFAS) ? ref.slice(PREFIXO_TAREFAS.length).split(",").filter(Boolean) : [];

export const DICA_RESPONDER =
  "↩️ <i>Toque em Responder nesta mensagem (pode ser áudio) para atualizar: feito, em andamento, adiar para 20/12, cancelar…</i>";

const SELECAO = {
  id: true, ano: true, titulo: true, produto: true, status: true, prazo: true, descricao: true,
  vendedorId: true, responsaveis: true, cliente: { select: { razaoSocial: true, nomeCurto: true } },
} as const;
type Tarefa = Awaited<ReturnType<typeof carregar>>[number];

async function carregar(ids: string[]) {
  if (!ids.length) return [];
  const lista = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.estrategia.findMany({ where: { id: { in: ids } }, select: SELECAO }));
  const pos = new Map(ids.map((id, i) => [id, i]));
  return lista.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
}

/** A mensagem respondida (botão Responder) trazia tarefas do Planejamento? Devolve os ids, na ordem da mensagem. */
export async function tarefasDaMensagem(usuarioId: string, mensagemId: number | undefined) {
  if (!mensagemId) return null;
  const e = await prisma.telegramEnvio.findFirst({
    where: { usuarioId, mensagemId: BigInt(mensagemId), referencia: { startsWith: PREFIXO_TAREFAS } }, select: { referencia: true },
  });
  const ids = idsDaRef(e?.referencia);
  return ids.length ? ids : null;
}

/** Tarefas ainda abertas que foram avisadas a esta pessoa nos últimos dias (para mensagem solta). */
async function avisadasRecentes(usuarioId: string, hoje: Date) {
  const envios = await prisma.telegramEnvio.findMany({
    where: { usuarioId, ok: true, referencia: { startsWith: PREFIXO_TAREFAS }, criadoEm: { gte: somarDias(hoje, -DIAS_SOLTA) } },
    orderBy: { criadoEm: "desc" }, select: { referencia: true },
  });
  const ids = [...new Set(envios.flatMap((e) => idsDaRef(e.referencia)))].slice(0, MAX_LISTA);
  return (await carregar(ids)).filter((t) => t.status === "A_FAZER" || t.status === "EM_ANDAMENTO");
}

export interface MudancaTarefa { status: StatusEstrategia | null; prazo: Date | null; observacao: string | null }

const STATUS_IA: Record<string, StatusEstrategia> = {
  a_fazer: "A_FAZER", em_andamento: "EM_ANDAMENTO", concluida: "CONCLUIDA", pausada: "PAUSADA", cancelada: "CANCELADA",
};
export const ROTULO_STATUS: Record<StatusEstrategia, string> = {
  A_FAZER: "📋 a fazer", EM_ANDAMENTO: "🔄 em andamento", CONCLUIDA: "✅ concluída", PAUSADA: "⏸️ pausada", CANCELADA: "❌ cancelada",
};

/** Sem IA: palavras-chave (só usado quando dá para saber de qual tarefa se trata). */
export function lerRespostaTarefa(texto: string, hoje: Date): MudancaTarefa {
  const t = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const status: StatusEstrategia | null =
    /cancel|desist|nao vai (mais )?(sair|rolar)|esquece/.test(t) ? "CANCELADA"
    : /paus|parad|suspens|segura/.test(t) ? "PAUSADA"
    : /andamento|comecei|iniciad|fazendo|aguardando|esperando|ainda (nao|em)/.test(t) ? "EM_ANDAMENTO"
    : /\b(feit[oa]s?|conclu|pront[oa]|finaliz|resolvid|entregue|realizad|ok)\b/.test(t) ? "CONCLUIDA"
    : null;
  const prazo = /(adia|prazo|para|ate|dia)\s*\d{1,2}\/\d{1,2}/.test(t) ? lerData(texto, hoje) : null;
  return { status, prazo, observacao: texto.trim().slice(0, 500) || null };
}

const linhaLista = (t: Tarefa, i: number) =>
  `${i + 1}: ${nomeCliente(t.cliente)} · ${t.titulo}${t.produto ? ` (${t.produto})` : ""} · ${t.status === "EM_ANDAMENTO" ? "em andamento" : "a fazer"}${t.prazo ? ` · prazo ${chave(t.prazo)}` : ""}`;

export const INSTRUCAO_TAREFAS = (lista: Tarefa[], hoje: Date, respondeu: boolean) => `Hoje é ${chave(hoje)}. Um vendedor ${respondeu ? "respondeu a uma mensagem com" : "escreveu sobre"} tarefas do Planejamento comercial (por cliente).
Tarefas (número: cliente · tarefa · situação · prazo), na ordem em que apareceram para ele:
${lista.map(linhaLista).join("\n")}
Para cada tarefa de que a mensagem fala, devolva JSON {"atualizacoes":[{"tarefa":<número>,"situacao":"a_fazer|em_andamento|concluida|pausada|cancelada|","prazo":"AAAA-MM-DD ou vazio","observacao":"resumo curto do que ele disse, ou vazio"}]}.
- Identifique a tarefa pelo cliente, pelo assunto ou pelo número que ele citar.${lista.length === 1 ? "\n- Só há uma tarefa: a mensagem é sobre ela." : ""}
- "feito", "fiz", "pronto", "resolvido", "visitei e apresentei", "já mandei" = concluida.
- "comecei", "estou vendo", "aguardando retorno do cliente", "vai testar" = em_andamento.
- "adiar/deixar para 20/12", "semana que vem", "mês que vem" = novo prazo (calcule a data a partir de hoje); situação vazia se ele não mudou a situação.
- "não vai mais", "cliente não quer", "esquece" = cancelada; "segurar", "parado por enquanto" = pausada.
- Só a observação (sem mudar situação nem prazo) também vale, ex.: "cliente pediu cotação de novo".
- "todas feitas" vale para todas as da lista.
- Se a mensagem é uma pergunta ou não fala de nenhuma dessas tarefas, devolva {"atualizacoes":[]}.`;

/**
 * Tenta tratar a mensagem como atualização de tarefa. Devolve o texto de confirmação,
 * ou null se a mensagem não é sobre as tarefas (segue para o fluxo normal).
 */
export async function responderTarefas(ctx: Contexto, texto: string, hoje: Date, idsRespondidos: string[] | null): Promise<string | null> {
  let lista: Tarefa[];
  if (idsRespondidos) {
    lista = (await carregar(idsRespondidos)).filter((t) => t.status === "A_FAZER" || t.status === "EM_ANDAMENTO");
    if (!lista.length) return "As tarefas dessa mensagem já não estão abertas no Planejamento (foram concluídas, pausadas ou excluídas).";
  } else {
    lista = await avisadasRecentes(ctx.usuario.id, hoje);
    if (!lista.length) return null;
  }

  let mudancas: { t: Tarefa; m: MudancaTarefa }[] = [];
  const j = (await extrairJson(INSTRUCAO_TAREFAS(lista, hoje, Boolean(idsRespondidos)), texto)) as
    { atualizacoes?: { tarefa?: unknown; situacao?: unknown; prazo?: unknown; observacao?: unknown }[] } | null;
  if (j && Array.isArray(j.atualizacoes)) {
    const vistos = new Set<string>();
    for (const x of j.atualizacoes) {
      const t = lista[Number(x.tarefa) - 1];
      if (!t || vistos.has(t.id)) continue;
      const status = STATUS_IA[String(x.situacao ?? "").toLowerCase().trim()] ?? null;
      const prazo = lerData(x.prazo, hoje);
      const observacao = String(x.observacao ?? "").trim().slice(0, 500) || null;
      if (!status && !prazo && !observacao) continue;
      vistos.add(t.id);
      mudancas.push({ t, m: { status, prazo, observacao } });
    }
    if (!mudancas.length && !idsRespondidos) return null; // não era sobre tarefa
  }
  if (!mudancas.length) {
    if (!idsRespondidos) return null;
    // Sem IA (ou IA sem resposta útil): só quando dá para saber de qual tarefa se trata
    const m = lerRespostaTarefa(texto, hoje);
    if (lista.length !== 1 || (!m.status && !m.prazo)) {
      return "Não entendi qual tarefa atualizar. Diga o cliente ou a tarefa e o que aconteceu, ex.: <i>Karsten feito</i>, <i>cotação da Malwee em andamento</i>, <i>adiar a visita da Rovitex para 20/12</i>.";
    }
    mudancas = [{ t: lista[0], m }];
  }

  const vid = ctx.usuario.vendedorId;
  const linhas: string[] = [];
  for (const { t, m } of mudancas) {
    const nome = `<b>${esc(nomeCliente(t.cliente))}</b> · ${esc(t.titulo)}`;
    const pode = (vid && (t.responsaveis.includes(vid) || t.vendedorId === vid)) || ctx.permissoes.has("cliente.editar");
    if (!pode) { linhas.push(`🔒 ${nome}: sem permissão para alterar.`); continue; }
    const obs = m.observacao ? `${dataBR(hoje)} (Telegram, ${ctx.usuario.nome}): ${m.observacao}` : null;
    await comEscopo(ESCOPO_SISTEMA, async (tx) => {
      await tx.estrategia.update({
        where: { id: t.id },
        data: {
          status: m.status ?? undefined,
          prazo: m.prazo ?? undefined,
          descricao: obs ? [t.descricao, obs].filter(Boolean).join("\n").slice(-2000) : undefined,
          atualizadoPor: ctx.usuario.nome,
        },
      });
      await tx.auditoria.create({ data: {
        usuarioId: ctx.usuario.id, acao: "estrategia.telegram", entidade: "estrategia", entidadeId: t.id,
        dados: { status: m.status, prazo: m.prazo ? chave(m.prazo) : null, observacao: m.observacao },
      } });
    });
    avisar({ canal: `planejamento:${t.ano}`, id: t.id, tipo: "editou", por: ctx.usuario.id, porNome: ctx.usuario.nome });
    const partes = [m.status ? ROTULO_STATUS[m.status] : null, m.prazo ? `prazo ${dataBR(m.prazo)}` : null].filter(Boolean);
    linhas.push(`• ${nome}: ${partes.join(", ") || "observação anotada"}${m.observacao ? `\n  <i>${esc(m.observacao)}</i>` : ""}`);
  }
  return [`📝 <b>Planejamento atualizado:</b>`, ...linhas].join("\n");
}
