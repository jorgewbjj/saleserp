import { ESCOPO_SISTEMA, comEscopo, type Escopo } from "./db";
import { idxMes, lerChaveMes, periodo, type FiltroProdutos, type Periodo } from "./produtos";
import { nomeCliente } from "@/lib/nome-curto";
import { lerLinha, whereLinha } from "./linha-produto";
import { hojeBR } from "./datas";
import { JANELA_RITMO, situacaoRitmo, type Ritmo, type SituacaoRitmo } from "./ritmo-compra";
import type { RitmoManual } from "@prisma/client";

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

// ---------- Ritmo de compra (mensal, bimestral, trimestral, sazonal) ----------

export interface LinhaRitmo extends SituacaoRitmo {
  clienteId: string; cliente: string; codigoCliente: string | null; vendedor: string | null; vendedorId: string | null;
  produtoId: string; produto: string; codigoProduto: string;
  /** Média por compra (últimas até 6 compras). */
  mediaValor: number; mediaQtd: number;
  /** Equivalente por mês (média por compra ÷ ciclo; sazonal = média por compra). */
  valorMes: number;
  faixa: { mes: number; valor: number | null; disponivel: boolean }[];
  /** O cliente comprou outros produtos depois da última compra deste? */
  compraOutros: boolean;
  /** O cliente tem programado (pedido em aberto) previsto. O pedido não diz o produto. */
  temProgramado: boolean;
  /** Ritmo informado/confirmado pelo vendedor (null = detectado pelo histórico). */
  manual: { origem: string; quem: string | null; quando: Date } | null;
}

/** Ritmo gravado pelo vendedor → Ritmo usado no cálculo (SEM_AVISO = não entra). */
export function ritmoDoManual(r: Pick<RitmoManual, "tipo" | "ciclo" | "meses">): Ritmo | "sem_aviso" | null {
  if (r.tipo === "SEM_AVISO") return "sem_aviso";
  if (r.tipo === "CICLO" && r.ciclo && r.ciclo >= 1) return { tipo: "ciclo", ciclo: r.ciclo };
  if (r.tipo === "SAZONAL" && r.meses.length) return { tipo: "sazonal", meses: r.meses };
  return null;
}

/**
 * Situação de ritmo de todos os pares cliente × produto com ritmo detectado, no último mês do período.
 * O mês de referência é `ate` do período; se for o mês corrente, ele está em andamento e não conta como falta.
 */
export async function acompanhamentoRitmo(escopo: Escopo, f: FiltroProdutos, hoje = hojeBR()) {
  // Meses com relatório importado da empresa toda: a carteira de um vendedor pode não ter venda num mês,
  // e esse mês tem que contar como falta (e como mês de referência).
  const globais = (await comEscopo(ESCOPO_SISTEMA, (tx) => tx.vendaMensal.groupBy({ by: ["ano", "mes"] })))
    .map((m) => idxMes(m.ano, m.mes)).sort((a, b) => a - b);
  return comEscopo(escopo, async (tx) => {
    const per: Periodo | null = await periodo(tx, f);
    if (!per || !globais.length) return null;
    const ref = Math.min(lerChaveMes(f.ate) ?? globais.at(-1)!, globais.at(-1)!);
    const mesAtual = idxMes(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1);
    const desde = ref - JANELA_RITMO + 1;
    const ini = { ano: Math.floor(desde / 12), mes: (desde % 12) + 1 };
    const where = {
      ...(f.clienteId ? { clienteId: f.clienteId } : {}),
      ...(f.vendedorId ? { vendedorId: f.vendedorId === "sem" ? null : f.vendedorId } : {}),
      ...whereLinha(lerLinha(f.linha)),
      OR: [{ ano: { gt: ini.ano } }, { ano: ini.ano, mes: { gte: ini.mes } }],
    };
    const [linhas, vendedores, clientes, programados] = await Promise.all([
      tx.vendaMensal.groupBy({ by: ["clienteId", "produtoId", "ano", "mes"], where, _sum: { valor: true, quantidade: true } }),
      escopo.tudo ? tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }) : [],
      tx.cliente.findMany({ where: { vendas: { some: {} } }, orderBy: { razaoSocial: "asc" }, select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true } }),
      tx.programacao.findMany({ where: { status: "PREVISTO" }, select: { clienteId: true }, distinct: ["clienteId"] }),
    ]);
    const disponiveis = new Set(globais);
    const pares = new Map<string, Map<number, { valor: number; qtd: number }>>();
    const ultimaDoCliente = new Map<string, number>();
    for (const l of linhas) {
      const i = idxMes(l.ano, l.mes);
      if (i > ref) continue;
      const valor = Number(l._sum.valor ?? 0), qtd = Number(l._sum.quantidade ?? 0);
      if (valor <= 0 && qtd <= 0) continue;
      const k = `${l.clienteId}|${l.produtoId}`;
      const m = pares.get(k) ?? new Map();
      const a = m.get(i) ?? { valor: 0, qtd: 0 };
      a.valor += valor; a.qtd += qtd; m.set(i, a); pares.set(k, m);
      ultimaDoCliente.set(l.clienteId, Math.max(ultimaDoCliente.get(l.clienteId) ?? -1, i));
    }
    const manuais = new Map((await tx.ritmoManual.findMany({
      where: f.clienteId ? { clienteId: f.clienteId } : {},
      select: { clienteId: true, produtoId: true, tipo: true, ciclo: true, meses: true, origem: true, atualizadoEm: true, usuario: { select: { nome: true } } },
    })).map((r) => [`${r.clienteId}|${r.produtoId}`, r]));
    const achados: { cli: string; prod: string; s: SituacaoRitmo; compras: Map<number, { valor: number; qtd: number }> }[] = [];
    for (const [k, compras] of pares) {
      const man = manuais.get(k);
      const fixo = man ? ritmoDoManual(man) : null;
      const meses = [...compras.keys()], completo = ref < mesAtual;
      const s = fixo === "sem_aviso"
        ? situacaoRitmo(meses, disponiveis, ref, completo) ?? situacaoRitmo(meses, disponiveis, ref, completo, { tipo: "ciclo", ciclo: 1 })
        : situacaoRitmo(meses, disponiveis, ref, completo, fixo);
      if (s && fixo === "sem_aviso") s.estado = "sem_aviso";
      if (s) { const [cli, prod] = k.split("|"); achados.push({ cli, prod, s, compras }); }
    }
    const [cads, prods] = await Promise.all([
      tx.cliente.findMany({ where: { id: { in: [...new Set(achados.map((a) => a.cli))] } }, select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, vendedorId: true, vendedor: { select: { nome: true } } } }),
      tx.produto.findMany({ where: { id: { in: [...new Set(achados.map((a) => a.prod))] } }, select: { id: true, codigo: true, descricao: true } }),
    ]);
    const cMap = new Map(cads.map((c) => [c.id, c])), pMap = new Map(prods.map((p) => [p.id, p]));
    const comProgramado = new Set(programados.map((p) => p.clienteId));
    const mesesFaixa = globais.filter((m) => m <= ref).slice(-FAIXA);
    const lista: LinhaRitmo[] = achados.map(({ cli, prod, s, compras }) => {
      const c = cMap.get(cli), p = pMap.get(prod);
      const ultimas = [...compras.entries()].sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, v]) => v);
      const mediaValor = ultimas.reduce((t, x) => t + x.valor, 0) / ultimas.length;
      const mediaQtd = ultimas.reduce((t, x) => t + x.qtd, 0) / ultimas.length;
      return {
        ...s, clienteId: cli, cliente: c ? nomeCliente(c) : "?", codigoCliente: c?.codigo ?? null,
        vendedor: c?.vendedor?.nome ?? null, vendedorId: c?.vendedorId ?? null,
        produtoId: prod, produto: p?.descricao ?? "?", codigoProduto: p?.codigo ?? "",
        mediaValor, mediaQtd, valorMes: s.ritmo.tipo === "ciclo" ? mediaValor / s.ritmo.ciclo : mediaValor,
        faixa: mesesFaixa.map((m) => ({ mes: m, valor: compras.get(m)?.valor ?? null, disponivel: true })),
        compraOutros: (ultimaDoCliente.get(cli) ?? -1) > s.ultimaCompra,
        temProgramado: comProgramado.has(cli),
        manual: (() => { const m = manuais.get(`${cli}|${prod}`); return m ? { origem: m.origem, quem: m.usuario?.nome ?? null, quando: m.atualizadoEm } : null; })(),
      };
    });
    lista.sort((a, b) => b.valorMes - a.valorMes);
    const cliente = f.clienteId ? clientes.find((c) => c.id === f.clienteId) ?? null : null;
    return { per, ref, refEmAndamento: ref >= mesAtual, lista, vendedores, clientes, cliente };
  });
}
