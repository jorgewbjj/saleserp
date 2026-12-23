/**
 * Lista de amostras pendentes a pedido da pessoa (pedido do Jorge, 2026-12-23).
 * - "/amostras", "quais amostras tenho pendentes?", "amostras do Sandro", "amostras da Karsten": lista numerada
 *   das amostras em aberto (enviada ou em teste), vencidas primeiro, em páginas de 20 ("mais" traz as seguintes).
 * - O envio guarda na referência os ids na ordem da mensagem ("amostras:<início>:<filtro>:<id>,<id>…"), para a
 *   resposta "1 aprovada, 2 reprovada" achar cada uma (a atualização fica em amostras-cobranca.ts).
 */
import type { Prisma, StatusAmostra } from "@prisma/client";
import { comEscopo, prisma } from "../db";
import { somarDias } from "../datas";
import { nomeCliente } from "../nome-curto";
import { fonetico, notaBusca } from "./busca";
import type { Contexto } from "./consultas";
import { dataBR, esc, normalizar } from "./formato";

export const TIPO_LISTA = "amostras_lista";
const PREFIXO = "amostras:";
const POR_PAGINA = 20;
/** Por quantos dias a numeração da última lista vale para mensagem solta (sem Responder) */
const DIAS_LISTA = 1;

export const ABERTAS: StatusAmostra[] = ["ENVIADA", "EM_TESTE"];
export const SELECAO_AMOSTRA = {
  id: true, produto: true, contato: true, objetivo: true, dataEnvio: true, cobrarEm: true, status: true, vendedorId: true,
  cliente: { select: { razaoSocial: true, nomeCurto: true } }, vendedor: { select: { nome: true } },
} as const;
const buscar = (tx: Prisma.TransactionClient, where: Prisma.AmostraWhereInput) => tx.amostra.findMany({
  where, orderBy: [{ cobrarEm: { sort: "asc", nulls: "last" } }, { dataEnvio: "asc" }, { id: "asc" }], select: SELECAO_AMOSTRA,
});
export type Amostra = Awaited<ReturnType<typeof buscar>>[number];
/** Resposta que precisa ser reconhecida depois (guarda a referência do envio). */
export interface RespostaComRef { html: string; tipo: string; referencia: string }

// ---------- Entender o pedido ----------

const PALAVRAS_DO_PEDIDO = new Set((
  "a o as os e de da do das dos em no na nos nas para pra pro com por que eu me mim meu minha meus minhas nos nosso nossa nossas ai aqui la hoje agora favor oi ola bom boa dia tarde noite " +
  "qual quais quanto quantas quantos tem temos tenho ha estao esta ta tao sao foi ficou ficaram ainda faltam falta faltando preciso posso pode poderia quero queria gostaria consegue " +
  "ver veja mostra mostrar mostre manda mandar mande envia enviar envie passa passar passe lista listar liste traz trazer diz diga fala saber " +
  "amostra amostras pendente pendentes pendencia pendencias aberto aberta abertos abertas atualizar atualiza atualizacao status situacao retorno cobrar cobranca vencida vencidas atrasada atrasadas " +
  "aguardando esperando resposta cliente clientes empresa vendedor vendedora todos todas tudo equipe geral cada uma um"
).split(" "));

/** Parte do texto que não é do pedido em si: o nome do vendedor ou do cliente ("amostras do Sandro" → "sandro"). */
export function alvoDoPedido(texto: string) {
  return normalizar(texto).split(/[^a-z0-9]+/).filter((p) => p && !PALAVRAS_DO_PEDIDO.has(p)).join(" ");
}

/** "quais amostras tenho pendentes?", "me manda as minhas amostras", "amostras do Sandro em aberto" (e não "a amostra foi aprovada"). */
export function pedeAmostras(texto: string) {
  const t = normalizar(texto);
  if (!/\bamostras?\b/.test(t) || /\d/.test(t)) return false;
  if (/aprov|reprov|testand|em teste|gost|funcion|sem retorno|respond|\b(cri[ae]|criar|nova|levar|leva|entregar|cadastr\w*|anot\w*)\b/.test(t)) return false;
  return /^amostras\b/.test(t) || /\b(pendentes?|pendencias?|abert[ao]s?|minhas amostras|atualizar)\b/.test(t)
    || /\b(quais|lista|listar|liste|mostra|mostrar|mostre|manda|mande|mandar|ver)\b.*\bamostras\b/.test(t)
    || /\bamostras\b.*\b(tenho|temos|tem|faltam?|cobrar)\b/.test(t);
}
export const pedeMais = (texto: string) => /^(ver |quero |manda |mostra )?(mais|as proximas|proximas|proxima|o resto|resto)[.!]?$/.test(normalizar(texto));

// ---------- Filtro ----------

/** minhas = da pessoa; todas = tudo que ela enxerga; v = de um vendedor; c = de um cliente (texto da busca) */
export interface Filtro { tipo: "minhas" | "todas" | "v" | "c"; valor?: string }

export const refLista = (inicio: number, f: Filtro, ids: string[]) =>
  `${PREFIXO}${inicio}:${f.tipo}${f.valor ? `=${encodeURIComponent(f.valor)}` : ""}:${ids.join(",")}`;
export function lerRefLista(ref: string | null | undefined): { inicio: number; filtro: Filtro; ids: string[] } | null {
  const m = /^amostras:(\d+):(minhas|todas|v|c)(?:=([^:]*))?:(.*)$/.exec(ref ?? "");
  if (!m) return null;
  return { inicio: +m[1], filtro: { tipo: m[2] as Filtro["tipo"], valor: m[3] ? decodeURIComponent(m[3]) : undefined }, ids: m[4].split(",").filter(Boolean) };
}

const doCliente = (a: Amostra, busca: string) => notaBusca(busca, a.cliente.razaoSocial, a.cliente.nomeCurto) >= 40;

async function filtrar(ctx: Contexto, f: Filtro): Promise<Amostra[]> {
  const where = { status: { in: ABERTAS }, ...(f.tipo === "minhas" ? { vendedorId: ctx.usuario.vendedorId } : f.tipo === "v" ? { vendedorId: f.valor } : {}) };
  const lista = await comEscopo(ctx.escopo, (tx) => buscar(tx, where));
  return f.tipo === "c" ? lista.filter((a) => doCliente(a, f.valor!)) : lista;
}

// ---------- Lista ----------

export function linhaPendente(a: Amostra, n: number, hoje: Date, comVendedor: boolean) {
  const envio = `${dataBR(a.dataEnvio)}${a.dataEnvio.getUTCFullYear() !== hoje.getUTCFullYear() ? `/${String(a.dataEnvio.getUTCFullYear()).slice(2)}` : ""}`;
  const vencida = a.cobrarEm && a.cobrarEm <= hoje;
  return `<b>${n}.</b> ${vencida ? "⚠️ " : ""}<b>${esc(nomeCliente(a.cliente))}</b> · ${esc(a.produto)} · ${a.status === "EM_TESTE" ? "em teste, " : ""}enviada ${envio}` +
    (comVendedor && a.vendedor ? ` · ${esc(a.vendedor.nome)}` : "");
}

export const COMO_RESPONDER = "↩️ <i>Para atualizar (texto ou áudio): 1 aprovada, 2 em teste até 10/01, 3 reprovada cor fraca</i>";

/** Mensagem numerada com as amostras (a numeração começa em `inicio` + 1). */
export function montarLista(titulo: string, lista: Amostra[], inicio: number, restam: number, f: Filtro, hoje: Date, comVendedor: boolean): RespostaComRef {
  return {
    tipo: TIPO_LISTA, referencia: refLista(inicio, f, lista.map((a) => a.id)),
    html: [titulo, "", ...lista.map((a, i) => linhaPendente(a, inicio + i + 1, hoje, comVendedor)),
      ...(restam > 0 ? [`… faltam ${restam}. Mande <b>mais</b> para ver.`] : []), "", COMO_RESPONDER].join("\n"),
  };
}

/**
 * Responde ao pedido da lista. Devolve null quando o texto livre cita algo que não é vendedor nem cliente
 * com amostra em aberto (a pergunta segue para a IA).
 */
export async function listarPendentes(ctx: Contexto, texto: string, hoje: Date, comando = false): Promise<RespostaComRef | string | null> {
  const alvo = alvoDoPedido(texto);
  let f: Filtro = { tipo: "minhas" };
  let nome = "";
  if (alvo) {
    const equipe = ctx.escopo.tudo ? await prisma.vendedor.findMany({ where: { ativo: true }, select: { id: true, nome: true } }) : [];
    const partes = alvo.split(" ").map(fonetico);
    const achados = equipe.filter((v) => partes.every((p) => normalizar(v.nome).split(/\s+/).map(fonetico).includes(p)));
    if (achados.length === 1) { f = { tipo: "v", valor: achados[0].id }; nome = achados[0].nome; }
    else {
      f = { tipo: "c", valor: alvo };
      const l = await filtrar(ctx, f);
      if (!l.length) return comando ? `🧪 Nenhuma amostra pendente para "${esc(alvo)}".` : null;
      nome = nomeCliente(l[0].cliente);
      if (l.some((a) => nomeCliente(a.cliente) !== nome)) nome = alvo;
    }
  } else if (!ctx.usuario.vendedorId || (ctx.escopo.tudo && /\b(todos|todas|equipe|geral)\b/.test(normalizar(texto)) && !/\bminhas\b/.test(normalizar(texto)))) f = { tipo: "todas" };

  let lista = await filtrar(ctx, f);
  // Quem vê a empresa toda e não tem amostra própria (ex.: diretor) recebe as de todos
  if (!lista.length && f.tipo === "minhas" && ctx.escopo.tudo) { f = { tipo: "todas" }; lista = await filtrar(ctx, f); }
  if (!lista.length) return `✅ Nenhuma amostra pendente${nome ? ` (${esc(nome)})` : ""}.`;
  return montarLista(`🧪 <b>Amostras pendentes: ${lista.length}</b>${nome ? ` (${esc(nome)})` : ""}`,
    lista.slice(0, POR_PAGINA), 0, lista.length - POR_PAGINA, f, hoje, ctx.escopo.tudo && f.tipo !== "minhas" && f.tipo !== "v");
}

// ---------- Última lista enviada ----------

const envioDaLista = (usuarioId: string, hoje: Date) => prisma.telegramEnvio.findMany({
  where: { usuarioId, tipo: TIPO_LISTA, ok: true, criadoEm: { gte: somarDias(hoje, -DIAS_LISTA) } },
  orderBy: { criadoEm: "desc" }, take: 20, select: { referencia: true },
});

/** Junta as páginas da última lista (da mais nova até a que começa em 1): número → id. */
export function numeracao(refs: (string | null)[]) {
  const mapa = new Map<number, string>();
  let filtro: Filtro | null = null;
  for (const ref of refs) {
    const r = lerRefLista(ref);
    if (!r) continue;
    filtro ??= r.filtro;
    r.ids.forEach((id, i) => { if (!mapa.has(r.inicio + i + 1)) mapa.set(r.inicio + i + 1, id); });
    if (r.inicio === 0) break;
  }
  return { mapa, filtro };
}

export async function ultimaLista(ctx: Contexto, hoje: Date) {
  return numeracao((await envioDaLista(ctx.usuario.id, hoje)).map((e) => e.referencia));
}

/** "mais": próxima página da última lista, seguindo a numeração. Null se não havia lista. */
export async function proximaPagina(ctx: Contexto, hoje: Date): Promise<RespostaComRef | string | null> {
  const { mapa, filtro } = await ultimaLista(ctx, hoje);
  if (!mapa.size || !filtro) return null;
  const vistos = new Set(mapa.values());
  const resto = (await filtrar(ctx, filtro)).filter((a) => !vistos.has(a.id));
  if (!resto.length) return "✅ Não há mais amostras nessa lista.";
  const inicio = Math.max(...mapa.keys());
  return montarLista("🧪 <b>Amostras pendentes</b> (continuação)", resto.slice(0, POR_PAGINA), inicio, resto.length - POR_PAGINA, filtro, hoje,
    ctx.escopo.tudo && filtro.tipo !== "minhas" && filtro.tipo !== "v");
}

/** A mensagem respondida (botão Responder) era uma lista de amostras? Devolve número → id. */
export async function listaDaMensagem(usuarioId: string, mensagemId: number | undefined) {
  if (!mensagemId) return null;
  const e = await prisma.telegramEnvio.findFirst({ where: { usuarioId, mensagemId: BigInt(mensagemId), tipo: TIPO_LISTA }, select: { referencia: true } });
  const { mapa } = numeracao([e?.referencia ?? null]);
  return mapa.size ? mapa : null;
}

/** Amostras por id, só as que a pessoa enxerga. */
export async function amostrasPorId(ctx: Contexto, ids: string[]) {
  return ids.length ? comEscopo(ctx.escopo, (tx) => buscar(tx, { id: { in: ids } })) : [];
}

/** Amostras em aberto cujo cliente é citado no texto ("a amostra da Karsten foi aprovada"). */
export async function amostrasCitadas(ctx: Contexto, texto: string) {
  const palavras = new Set(normalizar(texto).split(/[^a-z0-9]+/).map(fonetico));
  const citado = (nome: string | null) => {
    const p = normalizar(nome ?? "").split(/[^a-z0-9]+/).filter((x) => x.length >= 3 && !GENERICAS.has(x))[0];
    return Boolean(p && palavras.has(fonetico(p)));
  };
  const abertas = await comEscopo(ctx.escopo, (tx) => buscar(tx, { status: { in: ABERTAS } }));
  return abertas.filter((a) => citado(a.cliente.nomeCurto) || citado(a.cliente.razaoSocial)).slice(0, 30);
}
const GENERICAS = new Set("textil industria industrial comercio malharia tinturaria lavanderia companhia cia tecelagem fiacao confeccoes confeccao beneficiamento grupo ind com dos das para cor teste amostra".split(" "));
