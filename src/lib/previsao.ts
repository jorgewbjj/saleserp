import { comEscopo, type Escopo } from "./db";
import { nomeCliente } from "./nome-curto";

/**
 * Previsão de vendas por cliente × produto (Relatório 12 = faturado sem IPI).
 * Base: média mensal dos últimos N meses completos (padrão 3) antes do mês atual.
 * Meses sem nenhum dado importado não entram na média.
 * O programado (pedidos em aberto) não é histórico de compra e não entra aqui.
 */

export const MESES_BASE = 3;
export const MESES_REALIZADO = 6;
export const MESES_PREVISAO = 6;

/** Índice de mês contínuo: ano * 12 + (mes - 1). */
export const idx = (ano: number, mes: number) => ano * 12 + mes - 1;
export const deIdx = (i: number) => ({ ano: Math.floor(i / 12), mes: (i % 12) + 1 });

export interface VendaLinha { clienteId: string; produtoId: string; ano: number; mes: number; valor: number; quantidade: number }
export interface Par { valor: number; quantidade: number }

export interface ProdutoPrevisao {
  produtoId: string;
  /** Realizado nos meses completos mostrados (mesmo tamanho de `meses.realizado`). */
  realizado: Par[];
  /** Comprado no mês atual até a última data base. */
  atual: Par;
  /** Média mensal da base = previsão de cada mês futuro. */
  media: Par;
  /** Em quantos meses da base o cliente comprou o produto. */
  mesesComCompra: number;
}

export interface ClientePrevisao { clienteId: string; produtos: ProdutoPrevisao[]; realizado: Par[]; atual: Par; media: Par }

const zero = (): Par => ({ valor: 0, quantidade: 0 });
const somar = (a: Par, b: Par) => { a.valor += b.valor; a.quantidade += b.quantidade; };

/**
 * Cálculo puro. `mesAtual` é o mês em andamento (idx); `comDados` são os meses com algum dado importado.
 * Entram os pares cliente × produto com compra em algum mês realizado mostrado ou no mês atual.
 */
export function calcularPrevisao(vendas: VendaLinha[], mesAtual: number, comDados: Set<number>, base = MESES_BASE, nReal = MESES_REALIZADO) {
  const mesesReal = Array.from({ length: nReal }, (_, i) => mesAtual - nReal + i);
  const mesesBase = Array.from({ length: base }, (_, i) => mesAtual - base + i).filter((m) => comDados.has(m));
  const divisor = mesesBase.length || 1;

  const pares = new Map<string, Map<string, Map<number, Par>>>();
  for (const v of vendas) {
    const m = idx(v.ano, v.mes);
    if (m < mesesReal[0] || m > mesAtual) continue;
    let cli = pares.get(v.clienteId);
    if (!cli) pares.set(v.clienteId, (cli = new Map()));
    let prod = cli.get(v.produtoId);
    if (!prod) cli.set(v.produtoId, (prod = new Map()));
    const p = prod.get(m) ?? zero();
    somar(p, { valor: v.valor, quantidade: v.quantidade });
    prod.set(m, p);
  }

  const clientes: ClientePrevisao[] = [];
  for (const [clienteId, prods] of pares) {
    const c: ClientePrevisao = { clienteId, produtos: [], realizado: mesesReal.map(zero), atual: zero(), media: zero() };
    for (const [produtoId, porMes] of prods) {
      const soma = zero();
      let mesesComCompra = 0;
      for (const m of mesesBase) {
        const p = porMes.get(m);
        if (p && (p.valor || p.quantidade)) { somar(soma, p); mesesComCompra++; }
      }
      const linha: ProdutoPrevisao = {
        produtoId,
        realizado: mesesReal.map((m) => ({ ...(porMes.get(m) ?? zero()) })),
        atual: { ...(porMes.get(mesAtual) ?? zero()) },
        media: { valor: soma.valor / divisor, quantidade: soma.quantidade / divisor },
        mesesComCompra,
      };
      c.produtos.push(linha);
      linha.realizado.forEach((p, i) => somar(c.realizado[i], p));
      somar(c.atual, linha.atual);
      somar(c.media, linha.media);
    }
    clientes.push(c);
  }
  return { mesesReal, mesesBase, clientes };
}

export interface FiltroPrevisao { vendedorId?: string; q?: string; base?: number }

/** Dados da tela Previsão de vendas, com o escopo de carteira aplicado no banco (RLS). */
export async function dadosPrevisao(escopo: Escopo, f: FiltroPrevisao, hoje: Date, meuVendedorId: string | null) {
  const base = f.base && f.base >= 1 && f.base <= 12 ? Math.floor(f.base) : MESES_BASE;
  return comEscopo(escopo, async (tx) => {
    const ultimo = await tx.vendaMensal.findFirst({ orderBy: [{ ano: "desc" }, { mes: "desc" }], select: { ano: true, mes: true } });
    if (!ultimo) return null;
    // Mês atual = mês de hoje (em andamento); a base são os meses completos antes dele
    const mesAtual = idx(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1);
    const inicio = mesAtual - Math.max(MESES_REALIZADO, base);
    const ini = deIdx(inicio);
    const where = { OR: [{ ano: { gt: ini.ano } }, { ano: ini.ano, mes: { gte: ini.mes } }] };

    const [grupos, meses, dataBase] = await Promise.all([
      tx.vendaMensal.groupBy({ by: ["clienteId", "produtoId", "ano", "mes"], where, _sum: { valor: true, quantidade: true } }),
      tx.vendaMensal.groupBy({ by: ["ano", "mes"], where }),
      tx.precoCliente.aggregate({ _max: { data: true } }),
    ]);
    const comDados = new Set(meses.map((m) => idx(m.ano, m.mes)));
    const vendas: VendaLinha[] = grupos.map((g) => ({
      clienteId: g.clienteId, produtoId: g.produtoId, ano: g.ano, mes: g.mes,
      valor: Number(g._sum.valor ?? 0), quantidade: Number(g._sum.quantidade ?? 0),
    }));
    const calc = calcularPrevisao(vendas, mesAtual, comDados, base);

    const idsCli = calc.clientes.map((c) => c.clienteId);
    const idsProd = [...new Set(calc.clientes.flatMap((c) => c.produtos.map((p) => p.produtoId)))];
    const [clientes, produtos, vendedores] = await Promise.all([
      tx.cliente.findMany({ where: { id: { in: idsCli } }, select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, vendedorId: true } }),
      tx.produto.findMany({ where: { id: { in: idsProd } }, select: { id: true, codigo: true, descricao: true, unidade: true } }),
      tx.vendedor.findMany({ orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }),
    ]);
    const cli = new Map(clientes.map((c) => [c.id, c]));
    const prod = new Map(produtos.map((p) => [p.id, p]));

    // Abas: um vendedor por aba (dono atual da carteira do cliente)
    const chaveVend = (clienteId: string) => cli.get(clienteId)?.vendedorId ?? "sem";
    const contagem = new Map<string, number>();
    for (const c of calc.clientes) contagem.set(chaveVend(c.clienteId), (contagem.get(chaveVend(c.clienteId)) ?? 0) + 1);
    const abas = vendedores.filter((v) => contagem.has(v.id)).map((v) => ({ id: v.id, nome: v.nome, clientes: contagem.get(v.id)! }));
    if (contagem.has("sem")) abas.push({ id: "sem", nome: "Sem vendedor", clientes: contagem.get("sem")! });
    const aba = abas.find((a) => a.id === f.vendedorId) ?? abas.find((a) => a.id === meuVendedorId) ?? abas[0] ?? null;

    const q = (f.q ?? "").trim().toLowerCase();
    const lista = calc.clientes
      .filter((c) => aba && chaveVend(c.clienteId) === aba.id)
      .map((c) => {
        const k = cli.get(c.clienteId);
        return {
          ...c,
          nome: k ? nomeCliente(k) : "?",
          codigo: k?.codigo ?? null,
          produtos: c.produtos
            .map((p) => ({ ...p, descricao: prod.get(p.produtoId)?.descricao ?? "?", codigo: prod.get(p.produtoId)?.codigo ?? "", unidade: prod.get(p.produtoId)?.unidade ?? null }))
            .sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR")),
        };
      })
      .filter((c) => !q || c.nome.toLowerCase().includes(q) || c.produtos.some((p) => p.descricao.toLowerCase().includes(q)))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    const total = { realizado: calc.mesesReal.map(zero), atual: zero(), media: zero() };
    for (const c of lista) { c.realizado.forEach((p, i) => somar(total.realizado[i], p)); somar(total.atual, c.atual); somar(total.media, c.media); }

    return {
      mesAtual, mesesReal: calc.mesesReal, mesesBase: calc.mesesBase, base,
      mesesPrevisao: Array.from({ length: MESES_PREVISAO }, (_, i) => mesAtual + i),
      dataBase: dataBase._max.data, abas, aba, lista, total,
    };
  });
}
