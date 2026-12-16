import { comEscopo, type Escopo } from "./db";
import { idxMes, periodo, type FiltroProdutos, type Periodo } from "./produtos";
import { nomeCliente } from "@/lib/nome-curto";
import { lerLinha, whereLinha } from "./linha-produto";

/**
 * Acompanhamento de compras recorrentes: cliente que comprava um produto mês a mês
 * (N meses seguidos) e num mês do período não comprou.
 * Meses sem nenhum dado importado são pulados: não contam como compra nem como falta.
 */

export interface Quebra {
  /** Primeiro mês sem compra (idx). */
  mes: number;
  /** Último mês com compra antes da falta. */
  ultimaCompra: number;
  /** Meses seguidos comprando antes da falta. */
  sequencia: number;
  /** Meses sem compra a partir de `mes` (até voltar ou até o fim do período). */
  semCompra: number;
  /** Mês em que voltou a comprar (null = ainda parado). */
  voltou: number | null;
  /** Média mensal na sequência (até 12 últimos meses). */
  mediaValor: number;
  mediaQtd: number;
}

/**
 * Última quebra do par cliente × produto que começa dentro de [de, ate].
 * `compras`: idx do mês -> {valor, qtd}. `disponiveis`: meses com dados importados.
 */
export function ultimaQuebra(
  compras: Map<number, { valor: number; qtd: number }>, disponiveis: Set<number>, de: number, ate: number, minSeq: number,
): Quebra | null {
  const meses = [...disponiveis].filter((m) => m <= ate).sort((a, b) => a - b);
  for (let j = meses.length - 1; j >= 0 && meses[j] >= de; j--) {
    const m = meses[j];
    if (compras.has(m)) continue;
    // Sequência: meses com dados imediatamente antes, todos com compra
    const seqMeses: number[] = [];
    for (let k = j - 1; k >= 0 && compras.has(meses[k]); k--) seqMeses.push(meses[k]);
    if (seqMeses.length < minSeq) continue;
    let semCompra = 0, voltou: number | null = null;
    for (let k = j; k < meses.length; k++) {
      if (compras.has(meses[k])) { voltou = meses[k]; break; }
      semCompra++;
    }
    const ultimos = seqMeses.slice(0, 12).map((x) => compras.get(x)!);
    return {
      mes: m, ultimaCompra: seqMeses[0], sequencia: seqMeses.length, semCompra, voltou,
      mediaValor: ultimos.reduce((s, x) => s + x.valor, 0) / ultimos.length,
      mediaQtd: ultimos.reduce((s, x) => s + x.qtd, 0) / ultimos.length,
    };
  }
  return null;
}

export interface LinhaAcompanhamento extends Quebra {
  clienteId: string; cliente: string; codigoCliente: string | null; vendedor: string | null;
  produtoId: string; produto: string; codigoProduto: string;
  /** Compras do par nos meses da faixa mostrada (idx -> valor). */
  faixa: { mes: number; valor: number | null; disponivel: boolean }[];
  /** O cliente comprou outros produtos no mês da falta? */
  compraOutros: boolean;
}

/** Quantos meses de histórico antes do período olhar para achar a sequência. */
const HISTORICO = 24;
/** Meses (com dados) mostrados na faixinha de cada linha. */
const FAIXA = 12;

export async function acompanhamento(escopo: Escopo, f: FiltroProdutos, minSeq: number) {
  return comEscopo(escopo, async (tx) => {
    const per: Periodo | null = await periodo(tx, f);
    if (!per) return null;
    const desde = per.de - HISTORICO;
    const ini = { ano: Math.floor(desde / 12), mes: (desde % 12) + 1 };
    const where = {
      ...(f.clienteId ? { clienteId: f.clienteId } : {}),
      ...(f.vendedorId ? { vendedorId: f.vendedorId === "sem" ? null : f.vendedorId } : {}),
      ...whereLinha(lerLinha(f.linha)),
      OR: [{ ano: { gt: ini.ano } }, { ano: ini.ano, mes: { gte: ini.mes } }],
    };
    const [linhas, vendedores, clientes] = await Promise.all([
      tx.vendaMensal.groupBy({ by: ["clienteId", "produtoId", "ano", "mes"], where, _sum: { valor: true, quantidade: true } }),
      escopo.tudo ? tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }) : [],
      tx.cliente.findMany({ where: { vendas: { some: {} } }, orderBy: { razaoSocial: "asc" }, select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true } }),
    ]);
    const disponiveis = new Set(per.disponiveis);
    const pares = new Map<string, Map<number, { valor: number; qtd: number }>>();
    const clienteMes = new Set<string>(); // "cliente|mês" com qualquer compra
    for (const l of linhas) {
      const i = idxMes(l.ano, l.mes);
      if (i > per.ate) continue;
      const valor = Number(l._sum.valor ?? 0), qtd = Number(l._sum.quantidade ?? 0);
      if (valor <= 0 && qtd <= 0) continue; // devolução/estorno não é compra
      const k = `${l.clienteId}|${l.produtoId}`;
      const m = pares.get(k) ?? new Map();
      const a = m.get(i) ?? { valor: 0, qtd: 0 };
      a.valor += valor; a.qtd += qtd; m.set(i, a); pares.set(k, m);
      clienteMes.add(`${l.clienteId}|${i}`);
    }
    const achados: { cli: string; prod: string; q: Quebra; compras: Map<number, { valor: number; qtd: number }> }[] = [];
    for (const [k, compras] of pares) {
      const q = ultimaQuebra(compras, disponiveis, per.de, per.ate, minSeq);
      if (q) { const [cli, prod] = k.split("|"); achados.push({ cli, prod, q, compras }); }
    }
    const [cads, prods] = await Promise.all([
      tx.cliente.findMany({ where: { id: { in: [...new Set(achados.map((a) => a.cli))] } }, select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, vendedor: { select: { nome: true } } } }),
      tx.produto.findMany({ where: { id: { in: [...new Set(achados.map((a) => a.prod))] } }, select: { id: true, codigo: true, descricao: true } }),
    ]);
    const cMap = new Map(cads.map((c) => [c.id, c])), pMap = new Map(prods.map((p) => [p.id, p]));
    // Últimos meses com dados (meses sem relatório ficam de fora da faixa)
    const mesesFaixa = per.disponiveis.filter((m) => m <= per.ate).slice(-FAIXA);
    const lista: LinhaAcompanhamento[] = achados.map(({ cli, prod, q, compras }) => {
      const c = cMap.get(cli), p = pMap.get(prod);
      return {
        ...q, clienteId: cli, cliente: c ? nomeCliente(c) : "?", codigoCliente: c?.codigo ?? null, vendedor: c?.vendedor?.nome ?? null,
        produtoId: prod, produto: p?.descricao ?? "?", codigoProduto: p?.codigo ?? "",
        faixa: mesesFaixa.map((m) => ({ mes: m, valor: compras.get(m)?.valor ?? null, disponivel: true })),
        compraOutros: clienteMes.has(`${cli}|${q.mes}`),
      };
    });
    // Parados primeiro, pelo valor mensal que deixou de entrar
    lista.sort((a, b) => Number(a.voltou !== null) - Number(b.voltou !== null) || b.mediaValor - a.mediaValor);
    const cliente = f.clienteId ? clientes.find((c) => c.id === f.clienteId) ?? null : null;
    return { per, lista, vendedores, clientes, cliente };
  });
}
