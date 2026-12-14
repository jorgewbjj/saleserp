/**
 * Programação do dia pelo Telegram.
 * No horário da manhã (dias úteis) o bot pergunta a quem tem a opção ligada (tela Telegram, admin)
 * quais empresas vai visitar e o assunto. A resposta (texto ou áudio) vira visitas na agenda de hoje.
 */
import { comEscopo, prisma, ESCOPO_SISTEMA } from "../db";
import { chave } from "../dias-uteis";
import { enviarRegistrado, jaFalouHoje } from "./avisos";
import type { Contexto } from "./consultas";
import { agoraSP, esc } from "./formato";
import { extrairJson } from "./ia";
import { acharClientes } from "./ia-ferramentas";

/** Até que horas (São Paulo) a resposta ainda é tratada como programação do dia. */
const RESPONDE_ATE_MIN = 13 * 60;

const chavePergunta = (hoje: Date, usuarioId: string) => `agenda_pergunta:${chave(hoje)}:${usuarioId}`;
const chaveResposta = (hoje: Date, usuarioId: string) => `agenda_resposta:${chave(hoje)}:${usuarioId}`;

const EXPLICA_PERGUNTA =
  "Mande a <b>empresa</b> e o <b>assunto</b> de cada visita, uma por linha (pode ser áudio). Exemplo:\n" +
  "<i>Karsten - apresentar TS 1079\nMalwee - cobrar retorno da amostra</i>";

/** Com "Bom dia" só se for a primeira mensagem do dia para a pessoa (regra do Jorge: não repetir). */
export const textoPergunta = (saudar: boolean) =>
  (saudar ? "☀️ <b>Bom dia!</b> Qual é a sua programação de hoje?" : "📅 Qual é a sua programação de hoje?") + "\n\n" + EXPLICA_PERGUNTA;

/**
 * Manda a pergunta (uma vez por dia) para quem tem a opção ligada e uma pessoa da Equipe ligada ao usuário.
 * Quem já tem programação na agenda de hoje não recebe (regra do Jorge).
 */
export async function perguntarAgenda(hoje: Date) {
  const lista = await prisma.usuario.findMany({
    where: { ativo: true, telegramPerguntaAgenda: true, telegramChatId: { not: null }, vendedorId: { not: null } },
    select: { id: true, telegramChatId: true, vendedorId: true },
  });
  if (!lista.length) return 0;
  const comAgenda = new Set((await comEscopo(ESCOPO_SISTEMA, (tx) => tx.agendaVisita.findMany({
    where: { data: hoje, pessoaId: { in: lista.map((u) => u.vendedorId!) } }, select: { pessoaId: true }, distinct: ["pessoaId"],
  }))).map((a) => a.pessoaId));
  let n = 0;
  for (const u of lista) {
    if (comAgenda.has(u.vendedorId!)) continue;
    try {
      if (!(await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId! }, "agenda_pergunta", textoPergunta(!(await jaFalouHoje(u.id, hoje))), { chave: chavePergunta(hoje, u.id) }))) n++;
    } catch (e) {
      console.warn("[telegram] pergunta da agenda falhou:", (e as Error).message);
    }
  }
  return n;
}

/** Perguntou hoje, ainda não respondeu e ainda é de manhã/meio-dia. */
export async function aguardandoAgenda(usuarioId: string, hoje: Date) {
  if (agoraSP().minutos >= RESPONDE_ATE_MIN) return false;
  const [p, r] = await Promise.all([
    prisma.telegramEnvio.findUnique({ where: { chave: chavePergunta(hoje, usuarioId) }, select: { id: true } }),
    prisma.telegramEnvio.findUnique({ where: { chave: chaveResposta(hoje, usuarioId) }, select: { id: true } }),
  ]);
  return Boolean(p && !r);
}

/** Texto que parece pergunta ao bot (não programação). */
export function pareceConsulta(texto: string) {
  const t = texto.trim().toLowerCase();
  return t.startsWith("/") || /\?\s*$/.test(t) ||
    /^(qual|quais|quanto|quantos|quantas|como|quem|onde|quando|por que|porque|me (mostra|diz|fala|passa)|mostra|lista|liste)\b/.test(t);
}

export interface ItemAgenda { empresa: string; assunto: string | null }

/** Sem IA: uma visita por linha (ou separada por ";"), "empresa - assunto" ou "empresa: assunto". */
export function separarAgenda(texto: string): ItemAgenda[] {
  return texto.split(/\n|;/).map((l) => l.replace(/^\s*[-•*\d.)]+\s*/, "").trim()).filter(Boolean).map((l) => {
    const m = /^(.+?)\s*(?:\s[-–—]\s|:)\s*(.+)$/.exec(l);
    return m ? { empresa: m[1].trim(), assunto: m[2].trim() } : { empresa: l, assunto: null };
  }).slice(0, 15);
}

const INSTRUCAO = `Você recebe a programação do dia de um vendedor (texto ou transcrição de áudio, em português).
Extraia cada visita/atividade com a empresa e o assunto.
Responda só JSON no formato {"visitas":[{"empresa":"...","assunto":"..."}]}.
- "empresa": nome do cliente como foi dito (ou a atividade, ex.: "Escritório", "Folga", se não for cliente).
- "assunto": o que vai fazer lá, curto; use "" se não disser.
- Não invente visitas. No máximo 15.`;

async function entender(texto: string): Promise<ItemAgenda[]> {
  const j = (await extrairJson(INSTRUCAO, texto)) as { visitas?: { empresa?: unknown; assunto?: unknown }[] } | null;
  const lista = Array.isArray(j?.visitas)
    ? j.visitas.map((v) => ({ empresa: String(v.empresa ?? "").trim(), assunto: String(v.assunto ?? "").trim() || null })).filter((v) => v.empresa)
    : [];
  return lista.length ? lista.slice(0, 15) : separarAgenda(texto);
}

/** Grava a resposta como visitas de hoje na agenda da pessoa da Equipe ligada ao usuário. */
export async function registrarAgendaDoDia(ctx: Contexto, texto: string, hoje: Date): Promise<string> {
  const pessoaId = ctx.usuario.vendedorId;
  if (!pessoaId) return "Seu usuário não está ligado a uma pessoa da Equipe, então não dá para gravar na agenda.";
  const itens = await entender(texto);
  if (!itens.length) return "Não entendi a programação. Mande a empresa e o assunto, uma visita por linha.";
  const gravados = await comEscopo(ctx.escopo, async (tx) => {
    const r: { nome: string; assunto: string | null; achou: boolean }[] = [];
    for (const it of itens) {
      const [c] = await acharClientes(tx, it.empresa, 1);
      const nome = c ? c.nomeCurto || c.razaoSocial : it.empresa.slice(0, 120);
      await tx.agendaVisita.create({
        data: { data: hoje, pessoaId, clienteId: c?.id ?? null, descricao: c ? c.razaoSocial : nome, assunto: it.assunto?.slice(0, 200) ?? null, criadoPorId: ctx.usuario.id },
      });
      r.push({ nome, assunto: it.assunto, achou: Boolean(c) });
    }
    return r;
  });
  await prisma.telegramEnvio.create({
    data: { usuarioId: ctx.usuario.id, tipo: "agenda_resposta", texto: texto.slice(0, 4000), ok: true, chave: chaveResposta(hoje, ctx.usuario.id) },
  }).catch(() => undefined);
  const linhas = gravados.map((g) => `• <b>${esc(g.nome)}</b>${g.assunto ? ` — ${esc(g.assunto)}` : ""}${g.achou ? "" : " <i>(não achei na lista de clientes: gravei como texto)</i>"}`);
  return ["📅 <b>Gravado na sua agenda de hoje:</b>", ...linhas, "", "Para corrigir, abra a Programação no sistema."].join("\n");
}
