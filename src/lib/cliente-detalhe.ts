import type { Prisma } from "@prisma/client";
import { comEscopo, type Escopo } from "./db";
import { idxMes } from "./produtos";

/**
 * Página do cliente: produtos que ele compra, preço e evolução do preço.
 * Fonte: Relatório 12 (venda_mensal, valores sem IPI; inclui a Filial 2/Elian, que fica gravada
 * com chave própria e é somada aqui) e a tabela de preços do mesmo relatório (preco_cliente).
 * Preço médio do mês = valor / quantidade daquele mês.
 */

export interface VendaEntrada { ano: number; mes: number; produtoId: string; valor: number; quantidade: number }
export interface PrecoEntrada {
  data: Date; produtoId: string; preco: number | null; mlr: number | null;
  minimo: number | null; ideal: number | null; dataRef: Date | null; inativo: boolean;
}
export interface MesProduto { idx: number; valor: number; quantidade: number; preco: number | null }
export interface AnoProduto { ano: number; valor: number; quantidade: number; preco: number | null; meses: (MesProduto | null)[] }
export interface ProdutoCliente {
  id: string; codigo: string; descricao: string; ativo: boolean;
  meses: MesProduto[];
  anos: AnoProduto[];
  valor12: number; qtd12: number; valorAnt12: number; valorTotal: number;
  primeira: number | null; ultima: number | null;
  /** Preço médio do último mês com compra */
  ultimoPreco: number | null;
  /** Preço médio do mês com compra mais recente que tenha ao menos 12 meses antes do último */
  precoAnoAntes: number | null;
  primeiroPreco: number | null;
  atual: Omit<PrecoEntrada, "data" | "produtoId"> & { data: Date } | null;
  /** Mudanças da tabela de preço (só quando o valor muda entre relatórios) */
  mudancas: { data: Date; preco: number }[];
}

const precoMedio = (valor: number, qtd: number) => (qtd > 0 && valor > 0 ? valor / qtd : null);

export function montarProdutosCliente(
  vendas: VendaEntrada[],
  precos: PrecoEntrada[],
  produtos: { id: string; codigo: string; descricao: string; ativo: boolean }[],
  ultimoIdx: number,
): ProdutoCliente[] {
  const porProd = new Map<string, Map<number, { valor: number; quantidade: number }>>();
  for (const v of vendas) {
    const m = porProd.get(v.produtoId) ?? new Map();
    const i = idxMes(v.ano, v.mes);
    const a = m.get(i) ?? { valor: 0, quantidade: 0 };
    a.valor += v.valor; a.quantidade += v.quantidade;
    m.set(i, a); porProd.set(v.produtoId, m);
  }
  const precosProd = new Map<string, PrecoEntrada[]>();
  for (const p of [...precos].sort((a, b) => a.data.getTime() - b.data.getTime())) {
    const l = precosProd.get(p.produtoId) ?? []; l.push(p); precosProd.set(p.produtoId, l);
  }
  const info = new Map(produtos.map((p) => [p.id, p]));
  const ids = new Set([...porProd.keys(), ...precosProd.keys()]);

  const lista: ProdutoCliente[] = [];
  for (const id of ids) {
    const p = info.get(id);
    if (!p) continue;
    const mapa = porProd.get(id) ?? new Map();
    const meses: MesProduto[] = [...mapa.entries()]
      .map(([idx, a]) => ({ idx, valor: a.valor, quantidade: a.quantidade, preco: precoMedio(a.valor, a.quantidade) }))
      .sort((a, b) => a.idx - b.idx);
    const comCompra = meses.filter((m) => m.preco !== null);
    const soma = (de: number, ate: number) => meses.filter((m) => m.idx >= de && m.idx <= ate);
    const u12 = soma(ultimoIdx - 11, ultimoIdx), a12 = soma(ultimoIdx - 23, ultimoIdx - 12);
    const ult = comCompra.at(-1) ?? null;
    const anoAntes = ult ? comCompra.filter((m) => m.idx <= ult.idx - 12).at(-1) ?? null : null;

    const anosMap = new Map<number, AnoProduto>();
    for (const m of meses) {
      const ano = Math.floor(m.idx / 12);
      const a = anosMap.get(ano) ?? { ano, valor: 0, quantidade: 0, preco: null, meses: Array(12).fill(null) };
      a.valor += m.valor; a.quantidade += m.quantidade; a.meses[m.idx % 12] = m;
      anosMap.set(ano, a);
    }
    const anos = [...anosMap.values()].map((a) => ({ ...a, preco: precoMedio(a.valor, a.quantidade) })).sort((a, b) => b.ano - a.ano);

    const hist = precosProd.get(id) ?? [];
    const ultimoP = hist.at(-1) ?? null;
    const mudancas: { data: Date; preco: number }[] = [];
    for (const h of hist) {
      if (h.preco === null) continue;
      const ant = mudancas.at(-1);
      if (!ant || Math.abs(ant.preco - h.preco) > 0.00005) mudancas.push({ data: h.dataRef ?? h.data, preco: h.preco });
    }

    lista.push({
      ...p, meses, anos,
      valor12: u12.reduce((s, m) => s + m.valor, 0), qtd12: u12.reduce((s, m) => s + m.quantidade, 0),
      valorAnt12: a12.reduce((s, m) => s + m.valor, 0), valorTotal: meses.reduce((s, m) => s + m.valor, 0),
      primeira: comCompra[0]?.idx ?? null, ultima: ult?.idx ?? null,
      ultimoPreco: ult?.preco ?? null, precoAnoAntes: anoAntes?.preco ?? null, primeiroPreco: comCompra[0]?.preco ?? null,
      atual: ultimoP ? { data: ultimoP.data, preco: ultimoP.preco, mlr: ultimoP.mlr, minimo: ultimoP.minimo, ideal: ultimoP.ideal, dataRef: ultimoP.dataRef, inativo: ultimoP.inativo } : null,
      mudancas,
    });
  }
  return lista.sort((a, b) => b.valor12 - a.valor12 || (b.ultima ?? -1) - (a.ultima ?? -1) || b.valorTotal - a.valorTotal);
}

const n = (v: Prisma.Decimal | null) => (v === null ? null : Number(v));

/** Tudo da página do cliente. null = não existe ou fora da carteira de quem vê (RLS). */
export async function detalheCliente(escopo: Escopo, clienteId: string) {
  return comEscopo(escopo, async (tx) => {
    const cliente = await tx.cliente.findUnique({
      where: { id: clienteId },
      select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, cnpj: true, cidade: true, uf: true, prazo: true, prazoMedio: true, vendedor: { select: { nome: true } } },
    });
    if (!cliente) return null;
    const [vendas, precos, ultimoGeral] = await Promise.all([
      tx.vendaMensal.findMany({ where: { clienteId }, select: { ano: true, mes: true, produtoId: true, valor: true, quantidade: true } }),
      tx.precoCliente.findMany({
        where: { clienteId }, orderBy: { data: "asc" },
        select: { data: true, produtoId: true, precoAtual: true, mlr: true, precoMinimo: true, precoIdeal: true, dataRef: true, inativo: true },
      }),
      tx.vendaMensal.findFirst({ orderBy: [{ ano: "desc" }, { mes: "desc" }], select: { ano: true, mes: true } }),
    ]);
    const prodIds = [...new Set([...vendas.map((v) => v.produtoId), ...precos.map((p) => p.produtoId)])];
    const produtos = await tx.produto.findMany({ where: { id: { in: prodIds } }, select: { id: true, codigo: true, descricao: true, ativo: true } });
    const hoje = new Date();
    const ultimoIdx = ultimoGeral ? idxMes(ultimoGeral.ano, ultimoGeral.mes) : idxMes(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1);
    const vs = vendas.map((v) => ({ ano: v.ano, mes: v.mes, produtoId: v.produtoId, valor: Number(v.valor), quantidade: Number(v.quantidade) }));
    const lista = montarProdutosCliente(
      vs,
      precos.map((p) => ({ data: p.data, produtoId: p.produtoId, preco: n(p.precoAtual), mlr: n(p.mlr), minimo: n(p.precoMinimo), ideal: n(p.precoIdeal), dataRef: p.dataRef, inativo: p.inativo })),
      produtos, ultimoIdx,
    );
    // Série mensal do cliente (todos os produtos)
    const serieMap = new Map<number, { valor: number; quantidade: number }>();
    for (const v of vs) {
      const i = idxMes(v.ano, v.mes);
      const a = serieMap.get(i) ?? { valor: 0, quantidade: 0 };
      a.valor += v.valor; a.quantidade += v.quantidade; serieMap.set(i, a);
    }
    const idxs = [...serieMap.keys()].sort((a, b) => a - b);
    const serie: { idx: number; valor: number; quantidade: number }[] = [];
    if (idxs.length) for (let i = idxs[0]; i <= Math.max(idxs.at(-1)!, ultimoIdx); i++) serie.push({ idx: i, ...(serieMap.get(i) ?? { valor: 0, quantidade: 0 }) });
    const ultimaBase = precos.at(-1)?.data ?? null;
    return { cliente, produtos: lista, serie, ultimoIdx, ultimaBase };
  });
}
