import type { Prisma } from "@prisma/client";
import { comEscopo, type Escopo } from "./db";
import { rotuloMes } from "./vendas";
import { nomeCliente } from "@/lib/nome-curto";
import { lerLinha, whereLinha } from "./linha-produto";

type Tx = Prisma.TransactionClient;

/** Mês como número sequencial (ano*12 + mês-1) para filtrar períodos. */
export const idxMes = (ano: number, mes: number) => ano * 12 + mes - 1;
export const deIdx = (i: number) => ({ ano: Math.floor(i / 12), mes: (i % 12) + 1 });
export const chaveMes = (i: number) => { const m = deIdx(i); return `${m.ano}-${String(m.mes).padStart(2, "0")}`; };
export const lerChaveMes = (s?: string) => {
  const m = /^(\d{4})-(\d{1,2})$/.exec(s ?? "");
  return m ? idxMes(Number(m[1]), Number(m[2])) : null;
};

/** linha: "corantes" | "auxiliares" (vazio = todos os produtos). */
export interface FiltroProdutos { de?: string; ate?: string; clienteId?: string; vendedorId?: string; q?: string; linha?: string }

export interface Periodo { de: number; ate: number; meses: number[]; anteriores: number[]; disponiveis: number[] }

/** Período escolhido (padrão: últimos 3 meses com dados) e o período anterior de mesmo tamanho. */
export async function periodo(tx: Tx, f: FiltroProdutos): Promise<Periodo | null> {
  const disp = (await tx.vendaMensal.groupBy({ by: ["ano", "mes"], orderBy: [{ ano: "asc" }, { mes: "asc" }] }))
    .map((m) => idxMes(m.ano, m.mes));
  if (!disp.length) return null;
  const ultimo = disp.at(-1)!;
  let ate = lerChaveMes(f.ate) ?? ultimo;
  let de = lerChaveMes(f.de) ?? Math.max(disp[0], ate - 2);
  if (de > ate) [de, ate] = [ate, de];
  const meses: number[] = []; for (let i = de; i <= ate; i++) meses.push(i);
  const anteriores = meses.map((i) => i - meses.length);
  return { de, ate, meses, anteriores, disponiveis: disp };
}

const whereMeses = (meses: number[]) => ({ OR: meses.map((i) => deIdx(i)) });

function whereBase(f: FiltroProdutos) {
  const w: Prisma.VendaMensalWhereInput = {};
  if (f.clienteId) w.clienteId = f.clienteId;
  if (f.vendedorId) w.vendedorId = f.vendedorId === "sem" ? null : f.vendedorId;
  Object.assign(w, whereLinha(lerLinha(f.linha)));
  return w;
}

/** MLR da última data base por (cliente|produto) e preço atual. */
async function ultimosPrecos(tx: Tx, where: Prisma.PrecoClienteWhereInput = {}) {
  const ult = await tx.precoCliente.aggregate({ _max: { data: true } });
  if (!ult._max.data) return { base: null, mapa: new Map<string, { mlr: number | null; preco: number | null; minimo: number | null; ideal: number | null; frete: number | null; dataRef: Date | null; inativo: boolean }>() };
  const precos = await tx.precoCliente.findMany({
    where: { ...where, data: ult._max.data },
    select: { clienteId: true, produtoId: true, mlr: true, precoAtual: true, precoMinimo: true, precoIdeal: true, frete: true, dataRef: true, inativo: true },
  });
  const n = (v: Prisma.Decimal | null) => (v === null ? null : Number(v));
  return {
    base: ult._max.data,
    mapa: new Map(precos.map((p) => [`${p.clienteId}|${p.produtoId}`, {
      mlr: n(p.mlr), preco: n(p.precoAtual), minimo: n(p.precoMinimo), ideal: n(p.precoIdeal), frete: n(p.frete), dataRef: p.dataRef, inativo: p.inativo,
    }])),
  };
}

export interface LinhaProduto {
  id: string; codigo: string; nome: string; ativo: boolean;
  valor: number; quantidade: number; anterior: number; clientes: number;
  porMes: number[]; mlr: number | null; participacao: number;
}

/** Ranking de produtos no período, com evolução mês a mês e margem ponderada. */
export async function listaProdutos(escopo: Escopo, f: FiltroProdutos, verMargem: boolean) {
  return comEscopo(escopo, async (tx) => {
    const per = await periodo(tx, f);
    if (!per) return null;
    const base = whereBase(f);
    const [linhas, ant, cliente, vendedores, clientes] = await Promise.all([
      tx.vendaMensal.findMany({ where: { ...base, ...whereMeses(per.meses) }, select: { ano: true, mes: true, produtoId: true, clienteId: true, valor: true, quantidade: true } }),
      tx.vendaMensal.groupBy({ by: ["produtoId"], where: { ...base, ...whereMeses(per.anteriores) }, _sum: { valor: true } }),
      f.clienteId ? tx.cliente.findUnique({ where: { id: f.clienteId }, select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true } }) : null,
      escopo.tudo ? tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }) : [],
      tx.cliente.findMany({ where: { vendas: { some: {} } }, orderBy: { razaoSocial: "asc" }, select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true } }),
    ]);
    const prods = await tx.produto.findMany({ where: { id: { in: [...new Set(linhas.map((l) => l.produtoId))] } }, select: { id: true, codigo: true, descricao: true, ativo: true } });
    const precos = verMargem ? await ultimosPrecos(tx, f.clienteId ? { clienteId: f.clienteId } : {}) : null;
    const antMap = new Map(ant.map((a) => [a.produtoId, Number(a._sum.valor ?? 0)]));

    const acc = new Map<string, { valor: number; quantidade: number; clientes: Set<string>; porMes: number[]; mlrP: number; mlrW: number }>();
    for (const l of linhas) {
      const a = acc.get(l.produtoId) ?? { valor: 0, quantidade: 0, clientes: new Set<string>(), porMes: per.meses.map(() => 0), mlrP: 0, mlrW: 0 };
      const v = Number(l.valor);
      a.valor += v; a.quantidade += Number(l.quantidade); a.clientes.add(l.clienteId);
      a.porMes[idxMes(l.ano, l.mes) - per.de] += v;
      const pr = precos?.mapa.get(`${l.clienteId}|${l.produtoId}`);
      if (pr?.mlr != null && v > 0) { a.mlrP += pr.mlr * v; a.mlrW += v; }
      acc.set(l.produtoId, a);
    }
    const total = [...acc.values()].reduce((s, a) => s + a.valor, 0) || 1;
    const q = f.q?.trim().toUpperCase();
    const lista: LinhaProduto[] = prods
      .filter((p) => !q || p.descricao.toUpperCase().includes(q))
      .map((p) => {
        const a = acc.get(p.id)!;
        return {
          id: p.id, codigo: p.codigo, nome: p.descricao, ativo: p.ativo, valor: a.valor, quantidade: a.quantidade,
          anterior: antMap.get(p.id) ?? 0, clientes: a.clientes.size, porMes: a.porMes,
          mlr: a.mlrW > 0 ? a.mlrP / a.mlrW : null, participacao: a.valor / total,
        };
      })
      .sort((a, b) => b.valor - a.valor);
    const porMes = per.meses.map((_, i) => lista.reduce((s, p) => s + p.porMes[i], 0));
    return { per, lista, porMes, cliente, vendedores, clientes, base: precos?.base ?? null };
  });
}

/** Desempenho de um produto: evolução, clientes, matriz cliente x mês, preço e margem. */
export async function detalheProduto(escopo: Escopo, produtoId: string, f: FiltroProdutos, verMargem: boolean) {
  return comEscopo(escopo, async (tx) => {
    const produto = await tx.produto.findUnique({ where: { id: produtoId }, select: { id: true, codigo: true, descricao: true, ativo: true } });
    if (!produto) return null;
    const per = await periodo(tx, f);
    if (!per) return { produto, per: null };
    const base = { ...whereBase(f), produtoId };
    const [todos, noPeriodo, anterior] = await Promise.all([
      tx.vendaMensal.groupBy({ by: ["ano", "mes"], where: base, _sum: { valor: true, quantidade: true }, orderBy: [{ ano: "asc" }, { mes: "asc" }] }),
      tx.vendaMensal.findMany({ where: { ...base, ...whereMeses(per.meses) }, select: { ano: true, mes: true, clienteId: true, valor: true, quantidade: true } }),
      tx.vendaMensal.groupBy({ by: ["clienteId"], where: { ...base, ...whereMeses(per.anteriores) }, _sum: { valor: true } }),
    ]);
    // Última compra de cada cliente (em toda a história)
    const ultimas = await tx.vendaMensal.groupBy({ by: ["clienteId", "ano", "mes"], where: base, orderBy: [{ ano: "desc" }, { mes: "desc" }] });
    const ultimaCompra = new Map<string, number>();
    for (const u of ultimas) if (!ultimaCompra.has(u.clienteId)) ultimaCompra.set(u.clienteId, idxMes(u.ano, u.mes));
    const ids = [...new Set([...noPeriodo.map((l) => l.clienteId), ...anterior.map((a) => a.clienteId)])];
    const clientes = await tx.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, vendedor: { select: { nome: true } } } });
    const nome = new Map(clientes.map((c) => [c.id, c]));
    const precos = verMargem ? await ultimosPrecos(tx, { produtoId }) : null;
    // Histórico de preço médio (todas as datas base), para o gráfico de preço
    const histPreco = verMargem
      ? await tx.precoCliente.groupBy({ by: ["data"], where: { produtoId }, _avg: { precoAtual: true, mlr: true }, orderBy: { data: "asc" } })
      : [];
    const antMap = new Map(anterior.map((a) => [a.clienteId, Number(a._sum.valor ?? 0)]));

    const acc = new Map<string, { valor: number; quantidade: number; porMes: number[]; qtdMes: number[] }>();
    for (const l of noPeriodo) {
      const a = acc.get(l.clienteId) ?? { valor: 0, quantidade: 0, porMes: per.meses.map(() => 0), qtdMes: per.meses.map(() => 0) };
      const i = idxMes(l.ano, l.mes) - per.de;
      a.valor += Number(l.valor); a.quantidade += Number(l.quantidade);
      a.porMes[i] += Number(l.valor); a.qtdMes[i] += Number(l.quantidade);
      acc.set(l.clienteId, a);
    }
    const linhas = ids.map((id) => {
      const a = acc.get(id) ?? { valor: 0, quantidade: 0, porMes: per.meses.map(() => 0), qtdMes: per.meses.map(() => 0) };
      const c = nome.get(id);
      return {
        id, codigo: c?.codigo ?? null, nome: c ? nomeCliente(c) : "?", vendedor: c?.vendedor?.nome ?? null,
        ...a, anterior: antMap.get(id) ?? 0, ultima: ultimaCompra.get(id) ?? null,
        preco: precos?.mapa.get(`${id}|${produtoId}`) ?? null,
      };
    }).sort((a, b) => b.valor - a.valor || b.anterior - a.anterior);

    const serie = todos.map((t) => ({ idx: idxMes(t.ano, t.mes), rotulo: rotuloMes(t.ano, t.mes), valor: Number(t._sum.valor ?? 0), quantidade: Number(t._sum.quantidade ?? 0) }));
    const tot = linhas.reduce((s, l) => ({ valor: s.valor + l.valor, quantidade: s.quantidade + l.quantidade, anterior: s.anterior + l.anterior }), { valor: 0, quantidade: 0, anterior: 0 });
    let mlrP = 0, mlrW = 0;
    for (const l of linhas) if (l.preco?.mlr != null && l.valor > 0) { mlrP += l.preco.mlr * l.valor; mlrW += l.valor; }
    return {
      produto, per, serie, linhas, tot, mlr: mlrW ? mlrP / mlrW : null, base: precos?.base ?? null,
      histPreco: histPreco.map((h) => ({ data: h.data, preco: h._avg.precoAtual === null ? null : Number(h._avg.precoAtual), mlr: h._avg.mlr === null ? null : Number(h._avg.mlr) })),
      perdidos: linhas.filter((l) => l.valor === 0 && l.anterior > 0),
    };
  });
}
