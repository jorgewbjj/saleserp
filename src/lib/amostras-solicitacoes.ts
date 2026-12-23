import type { Prisma, StatusAmostra } from "@prisma/client";
import { comEscopo, ESCOPO_SISTEMA } from "./db";
import { hojeBR, somarDias } from "./datas";
import { normalizarNome } from "./importacao/texto";
import { sugerirCliente, type ClienteBusca } from "./importacao/aniversarios";
import { situacaoDoResultado, textoResultado, type RelatorioSolicitacoes, type SolicitacaoAmostra } from "./importacao/solicitacoes-amostra";

export const PRAZO_COBRAR = 15;
const ABERTAS: StatusAmostra[] = ["ENVIADA", "EM_TESTE"];
const ORDEM: Record<StatusAmostra, number> = { ENVIADA: 0, EM_TESTE: 1, APROVADA: 2, REPROVADA: 2, SEM_RETORNO: 2 };

type Cli = ClienteBusca & { apelidos: string[]; vendedorId: string | null; grupo?: string | null };
export type ClienteDoRelatorio =
  | { nome: string; cliente: { id: string; nome: string }; como: "apelido" | "exato" | "provavel" | "parecido" }
  | { nome: string; cliente: null; opcoes: { id: string; nome: string }[] };

const mostrar = (c: ClienteBusca) => c.nomeCurto || c.razaoSocial;

// Palavras que não identificam a empresa
const GENERICAS = new Set(["LTDA", "S", "A", "SA", "ME", "EPP", "EIRELI", "CIA", "IND", "INDUSTRIA", "INDUSTRIAL", "COM", "COMERCIO", "TEXTIL", "TEXTEIS",
  "MALHAS", "MALHARIA", "CONFECCOES", "CONFECCAO", "DE", "DO", "DA", "DOS", "DAS", "E", "IMPORT", "EXP", "IMPORTACAO", "EXPORTACAO", "FILIAL", "MATRIZ", "LTD"]);
const palavras = (s: string) => normalizarNome(s).split(" ").filter(Boolean);
const significativas = (s: string) => { const p = palavras(s); const f = p.filter((w) => !GENERICAS.has(w)); return f.length ? f : p; };

function distancia(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Palavra do relatório bate com a do cadastro: igual, abreviada ("BENEF." = BENEFICIAMENTO) ou com 1 letra diferente. */
function bate(r: string, c: string) {
  if (r === c) return true;
  if (r.length >= 3 && c.startsWith(r)) return true;
  if (c.length >= 4 && r.startsWith(c)) return true;
  return r.length >= 5 && c.length >= 5 && distancia(r, c) <= 1;
}
/** Quanto o nome do relatório se parece com um nome do cadastro (0 a 1). A primeira palavra do relatório precisa aparecer no cadastro. */
export function semelhanca(relatorio: string, cadastro: string): number {
  const r = significativas(relatorio), c = palavras(cadastro);
  if (!r.length || !c.length) return 0;
  // Junto sem espaços (ex.: "SUPPERTNT" x "SUPPER TNT")
  if (r.join("") === c.join("") || r.join("") === significativas(cadastro).join("")) return 1;
  const ok = r.map((w) => c.some((x) => bate(w, x)));
  if (!ok[0]) return 0;
  return ok.filter(Boolean).length / r.length;
}

/**
 * Acha o cliente cadastrado pelo nome curto do relatório: apelido salvo antes, nome igual (curto, razão, fantasia),
 * e por último o nome mais parecido (desempate: quem mais compra). Sem nenhum parecido = cliente novo.
 */
export function acharCliente(nome: string, clientes: Cli[], vendas: Map<string, number> = new Map()): ClienteDoRelatorio {
  const alvo = normalizarNome(nome);
  const ap = clientes.find((c) => c.apelidos.some((a) => normalizarNome(a) === alvo));
  if (ap) return { nome, cliente: { id: ap.id, nome: mostrar(ap) }, como: "apelido" };
  const s = sugerirCliente(nome, clientes);
  if (s.tipo === "exato") return { nome, cliente: { id: s.cliente.id, nome: mostrar(s.cliente) }, como: "exato" };
  const notas = clientes
    .map((c) => ({ c, nota: Math.max(...[c.razaoSocial, c.nomeFantasia, c.nomeCurto, c.grupo].filter((x): x is string => !!x).map((n) => semelhanca(nome, n))) }))
    .filter((x) => x.nota >= 0.5)
    .sort((a, b) => b.nota - a.nota || (vendas.get(b.c.id) ?? 0) - (vendas.get(a.c.id) ?? 0));
  if (notas.length) return { nome, cliente: { id: notas[0].c.id, nome: mostrar(notas[0].c) }, como: notas[0].nota === 1 && s.tipo === "provavel" ? "provavel" : "parecido" };
  return { nome, cliente: null, opcoes: [] };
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
  const clientes = await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, apelidos: true, vendedorId: true, grupo: true } });
  // Quanto cada cliente comprou: desempata nomes parecidos (fica o cliente ativo)
  const somas = await tx.vendaMensal.groupBy({ by: ["clienteId"], _sum: { valor: true } });
  const vendas = new Map(somas.map((v) => [v.clienteId, Number(v._sum.valor ?? 0)]));
  const nomes = [...new Set(r.itens.map((i) => i.cliente))];
  const mapa = new Map(nomes.map((n) => [n, acharCliente(n, clientes, vendas)]));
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
      // Sem cliente parecido: entra como nova e o cliente é cadastrado com o nome do relatório
      if (!clienteId) return { item, clienteId, status, reconhecido, acao: "nova", mudancas: ["cliente novo"] };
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
    // Cliente de cada nome: o escolhido na tela, o achado sozinho, ou um cliente novo com o nome do relatório.
    // O nome do relatório vira apelido (quando não era igual), para a próxima importação achar direto.
    const clienteDoNome = new Map<string, string>();
    for (const nome of mapa.keys()) {
      const m = mapa.get(nome)!;
      let id = (escolhas[nome] && porId.has(escolhas[nome]) ? escolhas[nome] : null) ?? m.cliente?.id ?? null;
      if (!id) {
        const novo = await tx.cliente.create({ data: { razaoSocial: nome, nomeCurto: nome, apelidos: [nome] }, select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, apelidos: true, vendedorId: true, grupo: true } });
        porId.set(novo.id, novo);
        id = novo.id;
      }
      const c = porId.get(id)!;
      const exato = !!m.cliente && m.cliente.id === id && "como" in m && (m.como === "exato" || m.como === "apelido");
      if (!exato && !c.apelidos.some((a) => normalizarNome(a) === normalizarNome(nome))) {
        c.apelidos.push(nome);
        await tx.cliente.update({ where: { id }, data: { apelidos: c.apelidos } });
      }
      clienteDoNome.set(nome, id);
    }
    const usadas = new Set<string>();
    let novas = 0, atualizadas = 0, semCliente = 0;
    for (const it of r.itens) {
      const clienteId = clienteDoNome.get(it.cliente);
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
