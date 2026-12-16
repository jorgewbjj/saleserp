import type { Prisma, StatusAmostra } from "@prisma/client";
import { comEscopo, ESCOPO_SISTEMA } from "./db";
import { hojeBR, somarDias } from "./datas";
import { normalizarNome } from "./importacao/texto";
import { sugerirCliente, type ClienteBusca } from "./importacao/aniversarios";
import { situacaoDoResultado, textoResultado, type RelatorioSolicitacoes, type SolicitacaoAmostra } from "./importacao/solicitacoes-amostra";

export const PRAZO_COBRAR = 15;
const ABERTAS: StatusAmostra[] = ["ENVIADA", "EM_TESTE"];
const ORDEM: Record<StatusAmostra, number> = { ENVIADA: 0, EM_TESTE: 1, APROVADA: 2, REPROVADA: 2, SEM_RETORNO: 2 };

type Cli = ClienteBusca & { apelidos: string[]; vendedorId: string | null };
export type ClienteDoRelatorio =
  | { nome: string; cliente: { id: string; nome: string }; como: "apelido" | "exato" | "provavel" }
  | { nome: string; cliente: null; opcoes: { id: string; nome: string }[] };

const mostrar = (c: ClienteBusca) => c.nomeCurto || c.razaoSocial;

/** Acha o cliente cadastrado pelo nome curto do relatório (apelido salvo antes, nome curto, razão social ou fantasia). */
export function acharCliente(nome: string, clientes: Cli[]): ClienteDoRelatorio {
  const alvo = normalizarNome(nome);
  const ap = clientes.find((c) => c.apelidos.some((a) => normalizarNome(a) === alvo));
  if (ap) return { nome, cliente: { id: ap.id, nome: mostrar(ap) }, como: "apelido" };
  const s = sugerirCliente(nome, clientes);
  if (s.tipo === "exato" || s.tipo === "provavel") return { nome, cliente: { id: s.cliente.id, nome: mostrar(s.cliente) }, como: s.tipo };
  return { nome, cliente: null, opcoes: s.tipo === "duvida" ? s.opcoes.map((o) => ({ id: o.id, nome: mostrar(o) })) : [] };
}

export type AcaoLinha = "nova" | "atualiza" | "igual" | "sem_cliente";
export interface LinhaSolicitacao {
  item: SolicitacaoAmostra;
  clienteId: string | null;
  status: StatusAmostra;
  reconhecido: boolean;
  acao: AcaoLinha;
  /** O que muda numa amostra que já existe */
  mudancas: string[];
}

interface Existente { id: string; clienteId: string; produto: string; dataEnvio: Date; numero: string | null; status: StatusAmostra; resultado: string | null; quantidade: string | null; importacaoId: string | null; cobrarEm: Date | null }

const qtdTexto = (q: number) => q.toLocaleString("pt-BR");
const dia = (s: string) => new Date(`${s}T00:00:00Z`);

/** Amostra já gravada que corresponde à linha: mesmo nº + produto; ou (sem nº) mesmo cliente + produto + mês. */
function acharExistente(it: SolicitacaoAmostra, clienteId: string, lista: Existente[], usadas: Set<string>) {
  const prod = normalizarNome(it.produto);
  return lista.find((a) => !usadas.has(a.id) && a.numero === it.numero && normalizarNome(a.produto) === prod)
    ?? lista.find((a) => !usadas.has(a.id) && !a.numero && a.clienteId === clienteId && normalizarNome(a.produto) === prod
      && a.dataEnvio.toISOString().slice(0, 7) === it.data.slice(0, 7));
}

/** O que o relatório muda numa amostra existente. Amostra já fechada no ERP (aprovada/reprovada/sem retorno) não reabre. */
function planejar(it: SolicitacaoAmostra, a: Existente | undefined, status: StatusAmostra) {
  if (!a) return { acao: "nova" as const, mudancas: [] as string[], dados: null };
  const mudancas: string[] = [];
  const dados: Prisma.AmostraUncheckedUpdateInput = { numero: it.numero, solicitante: it.solicitante, validade: it.validade ? dia(it.validade) : null };
  if (!a.numero) {
    mudancas.push("vincula ao nº da solicitação");
    dados.dataEnvio = dia(it.data);
    // Amostra que veio do relatório antigo (só o mês): agora tem a data certa, então a cobrança acompanha
    if (a.importacaoId) dados.cobrarEm = somarDias(dia(it.data), PRAZO_COBRAR);
  }
  if (a.quantidade !== qtdTexto(it.quantidade)) { mudancas.push(`quantidade ${qtdTexto(it.quantidade)}`); dados.quantidade = qtdTexto(it.quantidade); }
  const res = textoResultado(it.resultado);
  if (ABERTAS.includes(a.status) && ORDEM[status] > ORDEM[a.status]) {
    mudancas.push(`situação → ${status === "EM_TESTE" ? "em teste" : status.toLowerCase().replace("_", " ")}`);
    dados.status = status;
    if (!ABERTAS.includes(status)) dados.retornoEm = it.dataResultado ? dia(it.dataResultado) : hojeBR();
  }
  if (res && ABERTAS.includes(a.status) && !a.resultado) { mudancas.push("resultado"); dados.resultado = res; }
  return { acao: mudancas.length ? ("atualiza" as const) : ("igual" as const), mudancas, dados };
}

async function carregar(tx: Prisma.TransactionClient, r: RelatorioSolicitacoes) {
  const clientes = await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, apelidos: true, vendedorId: true } });
  const nomes = [...new Set(r.itens.map((i) => i.cliente))];
  const mapa = new Map(nomes.map((n) => [n, acharCliente(n, clientes)]));
  const existentes: Existente[] = await tx.amostra.findMany({
    where: { OR: [{ numero: { in: [...new Set(r.itens.map((i) => i.numero))] } }, { numero: null }] },
    select: { id: true, clienteId: true, produto: true, dataEnvio: true, numero: true, status: true, resultado: true, quantidade: true, importacaoId: true, cobrarEm: true },
  });
  return { clientes, mapa, existentes };
}

/** Prévia: cliente de cada nome e o que acontece com cada linha. escolhas = nome do relatório → id do cliente escolhido na tela. */
export async function compararSolicitacoes(r: RelatorioSolicitacoes, escolhas: Record<string, string> = {}) {
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const { mapa, existentes } = await carregar(tx, r);
    const usadas = new Set<string>();
    const linhas: LinhaSolicitacao[] = r.itens.map((item) => {
      const m = mapa.get(item.cliente)!;
      const clienteId = escolhas[item.cliente] || m.cliente?.id || null;
      const { status, reconhecido } = situacaoDoResultado(item.resultado);
      if (!clienteId) return { item, clienteId, status, reconhecido, acao: "sem_cliente", mudancas: [] };
      const a = acharExistente(item, clienteId, existentes, usadas);
      if (a) usadas.add(a.id);
      const p = planejar(item, a, status);
      return { item, clienteId, status, reconhecido, acao: p.acao, mudancas: p.mudancas };
    });
    return { linhas, clientes: [...mapa.values()] };
  });
}

/**
 * Grava: cria as novas, atualiza as existentes (sem reabrir as fechadas) e guarda o nome do relatório como apelido
 * do cliente escolhido na tela, para a próxima importação achar sozinha.
 */
export async function gravarSolicitacoes(r: RelatorioSolicitacoes, escolhas: Record<string, string>, usuarioId: string, importacaoId: string) {
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const { clientes, mapa, existentes } = await carregar(tx, r);
    const porId = new Map(clientes.map((c) => [c.id, c]));
    // Apelidos novos (só o que a pessoa escolheu e não foi achado sozinho)
    for (const [nome, id] of Object.entries(escolhas)) {
      const c = porId.get(id);
      if (!c || mapa.get(nome)?.cliente?.id === id) continue;
      if (!c.apelidos.some((a) => normalizarNome(a) === normalizarNome(nome))) {
        c.apelidos.push(nome);
        await tx.cliente.update({ where: { id }, data: { apelidos: c.apelidos } });
      }
    }
    const usadas = new Set<string>();
    let novas = 0, atualizadas = 0, semCliente = 0;
    for (const it of r.itens) {
      const clienteId = escolhas[it.cliente] || mapa.get(it.cliente)?.cliente?.id || null;
      const cli = clienteId ? porId.get(clienteId) : null;
      if (!cli) { semCliente++; continue; }
      const { status } = situacaoDoResultado(it.resultado);
      const a = acharExistente(it, cli.id, existentes, usadas);
      if (a) usadas.add(a.id);
      const p = planejar(it, a, status);
      if (p.acao === "nova") {
        const envio = dia(it.data);
        await tx.amostra.create({
          data: {
            clienteId: cli.id, vendedorId: cli.vendedorId, produto: it.produto, quantidade: qtdTexto(it.quantidade),
            numero: it.numero, solicitante: it.solicitante, validade: it.validade ? dia(it.validade) : null,
            // Cobra 15 dias depois do envio ou da última situação lançada no relatório (o que for mais tarde)
            dataEnvio: envio, cobrarEm: somarDias(it.dataResultado && it.dataResultado > it.data ? dia(it.dataResultado) : envio, PRAZO_COBRAR), status, resultado: textoResultado(it.resultado),
            retornoEm: ABERTAS.includes(status) ? null : it.dataResultado ? dia(it.dataResultado) : hojeBR(),
            criadoPorId: usuarioId, importacaoId,
          },
        });
        novas++;
      } else if (p.acao === "atualiza" && a && p.dados) {
        await tx.amostra.update({ where: { id: a.id }, data: p.dados });
        atualizadas++;
      } else if (a && p.dados) {
        // Igual no que se vê, mas guarda nº/solicitante/validade se faltavam
        await tx.amostra.update({ where: { id: a.id }, data: { numero: it.numero, solicitante: it.solicitante, validade: p.dados.validade } });
      }
    }
    await tx.importacao.update({ where: { id: importacaoId }, data: { status: "CONFIRMADA" } });
    await tx.auditoria.create({ data: { usuarioId, acao: "amostra.importar", entidade: "importacao", entidadeId: importacaoId, dados: { novas, atualizadas, semCliente } } });
    return { novas, atualizadas, semCliente };
  });
}
