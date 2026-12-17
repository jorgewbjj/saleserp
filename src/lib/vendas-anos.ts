/**
 * Vendas > Comparar anos: um ano contra outro (valor e kg), mês a mês, por cliente, produto e vendedor.
 * Fonte: venda_mensal (Relatório 12, sem IPI, matriz + Filial 2). Tudo filtrado pela carteira via RLS.
 * As contas puras ficam aqui em cima (testadas em tests/vendas-anos.test.ts); a leitura do banco no fim.
 */
import type { Prisma } from "@prisma/client";
import type { Escopo } from "./db";
import { comEscopo } from "./db";
import { nomeCliente } from "./nome-curto";
import { chaveCliente } from "./grupos-cliente";
import { whereLinha, type Linha } from "./linha-produto";

export interface Soma { valor: number; kg: number }
export interface LinhaComparada { chave: string; nome: string; extra?: string | null; a: Soma; b: Soma; dif: number; difKg: number }

const zero = (): Soma => ({ valor: 0, kg: 0 });
const somar = (s: Soma, valor: number, kg: number) => { s.valor += valor; s.kg += kg; };

/**
 * Até que mês comparar. "mesmo" (padrão): se o ano A ainda não fechou (último ano com dados e sem dezembro),
 * os dois anos vão até o último mês que A tem; senão, ano inteiro. "ano" = sempre jan–dez. 1–12 = até esse mês.
 */
export function mesLimite(pedido: string | undefined, ultimoMesDoA: number, aEhUltimoAno: boolean): number {
  const n = Number(pedido);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  if (pedido === "ano") return 12;
  return aEhUltimoAno && ultimoMesDoA < 12 ? Math.max(1, ultimoMesDoA) : 12;
}

/** Variação em %: null quando não há base (ex.: cliente novo). */
export const variacao = (atual: number, anterior: number) => (anterior ? (atual / anterior - 1) * 100 : null);

/** Junta as somas por chave dos dois anos numa lista só, com a diferença A − B. */
export function compararChaves(
  linhas: { chave: string; ano: number; valor: number; kg: number }[], anoA: number, anoB: number,
): Map<string, { a: Soma; b: Soma }> {
  const m = new Map<string, { a: Soma; b: Soma }>();
  for (const l of linhas) {
    if (l.ano !== anoA && l.ano !== anoB) continue;
    const s = m.get(l.chave) ?? { a: zero(), b: zero() };
    somar(l.ano === anoA ? s.a : s.b, l.valor, l.kg);
    m.set(l.chave, s);
  }
  return m;
}

/** Separa a comparação nas listas que a tela mostra. Valores perto de zero (< R$ 1) contam como "não comprou". */
export function separarComparacao<T extends LinhaComparada>(lista: T[]) {
  const comprou = (s: Soma) => s.valor >= 1;
  return {
    cresceram: lista.filter((l) => comprou(l.a) && comprou(l.b) && l.dif > 0).sort((x, y) => y.dif - x.dif),
    cairam: lista.filter((l) => comprou(l.a) && comprou(l.b) && l.dif < 0).sort((x, y) => x.dif - y.dif),
    novos: lista.filter((l) => comprou(l.a) && !comprou(l.b)).sort((x, y) => y.a.valor - x.a.valor),
    perdidos: lista.filter((l) => !comprou(l.a) && comprou(l.b)).sort((x, y) => y.b.valor - x.b.valor),
  };
}

/** Tabela mês a mês (1..limite) dos anos pedidos, com acumulado. */
export function mesAMes(porMes: { ano: number; mes: number; valor: number; kg: number }[], anoA: number, anoB: number, limite: number) {
  const pega = (ano: number, mes: number) => porMes.find((m) => m.ano === ano && m.mes === mes) ?? { valor: 0, kg: 0 };
  const acA = zero(), acB = zero();
  return Array.from({ length: limite }, (_, i) => {
    const mes = i + 1;
    const a = pega(anoA, mes), b = pega(anoB, mes);
    somar(acA, a.valor, a.kg); somar(acB, b.valor, b.kg);
    return { mes, a: { valor: a.valor, kg: a.kg }, b: { valor: b.valor, kg: b.kg }, acA: { ...acA }, acB: { ...acB } };
  });
}

/** Todos os anos lado a lado, somando só os meses 1..limite de cada um (mesmo período). */
export function resumoAnos(porMes: { ano: number; mes: number; valor: number; kg: number }[], limite: number) {
  const m = new Map<number, Soma & { meses: number }>();
  for (const r of porMes) {
    if (r.mes > limite) continue;
    const s = m.get(r.ano) ?? { valor: 0, kg: 0, meses: 0 };
    s.valor += r.valor; s.kg += r.kg; s.meses += 1;
    m.set(r.ano, s);
  }
  return [...m.entries()].sort((x, y) => x[0] - y[0]).map(([ano, s]) => ({ ano, ...s }));
}

// ---------------------------------------------------------------------------------------------------------------

export interface FiltroAnos { a?: number; b?: number; ate?: string; linha?: Linha | null; vendedorId?: string }

/** Dados da aba Vendas > Comparar anos. */
export async function dadosAnos(escopo: Escopo, f: FiltroAnos) {
  const wl = whereLinha(f.linha);
  const base: Prisma.VendaMensalWhereInput = { ...wl };
  if (f.vendedorId) base.vendedorId = f.vendedorId === "sem" ? null : f.vendedorId;

  return comEscopo(escopo, async (tx) => {
    const [porMesBruto, vendedores] = await Promise.all([
      tx.vendaMensal.groupBy({ where: base, by: ["ano", "mes"], _sum: { valor: true, quantidade: true }, orderBy: [{ ano: "asc" }, { mes: "asc" }] }),
      escopo.tudo ? tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }) : [],
    ]);
    const porMes = porMesBruto.map((m) => ({ ano: m.ano, mes: m.mes, valor: Number(m._sum.valor ?? 0), kg: Number(m._sum.quantidade ?? 0) }));
    const anos = [...new Set(porMes.map((m) => m.ano))].sort((x, y) => y - x);
    if (!anos.length) return null;

    const anoA = f.a && anos.includes(f.a) ? f.a : anos[0];
    const anoB = f.b && anos.includes(f.b) && f.b !== anoA ? f.b : (anos.find((x) => x < anoA) ?? anos.find((x) => x !== anoA) ?? anoA);
    const ultimoMesA = Math.max(...porMes.filter((m) => m.ano === anoA).map((m) => m.mes));
    const limite = mesLimite(f.ate, ultimoMesA, anoA === anos[0]);
    const periodo: Prisma.VendaMensalWhereInput = { ...base, ano: { in: [anoA, anoB] }, mes: { lte: limite } };

    const [porCli, porProd, porVend] = await Promise.all([
      tx.vendaMensal.groupBy({ by: ["clienteId", "ano"], where: periodo, _sum: { valor: true, quantidade: true } }),
      tx.vendaMensal.groupBy({ by: ["produtoId", "ano"], where: periodo, _sum: { valor: true, quantidade: true } }),
      escopo.tudo && !f.vendedorId ? tx.vendaMensal.groupBy({ by: ["vendedorId", "ano"], where: periodo, _sum: { valor: true, quantidade: true } }) : [],
    ]);
    const [clientes, produtos, nomesVend] = await Promise.all([
      tx.cliente.findMany({ where: { id: { in: [...new Set(porCli.map((c) => c.clienteId))] } }, select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, grupo: true, vendedor: { select: { nome: true } } } }),
      tx.produto.findMany({ where: { id: { in: [...new Set(porProd.map((p) => p.produtoId))] } }, select: { id: true, descricao: true } }),
      tx.vendedor.findMany({ where: { id: { in: [...new Set(porVend.map((v) => v.vendedorId).filter((x): x is string => !!x))] } }, select: { id: true, nome: true } }),
    ]);

    // Clientes: os do mesmo grupo (Clientes > Grupos) viram uma linha, aberta no cliente de maior valor
    const cli = new Map(clientes.map((c) => [c.id, c]));
    const chaveDe = (id: string) => { const c = cli.get(id); return c ? chaveCliente(c) : id; };
    const membros = new Map<string, Map<string, number>>();
    for (const c of porCli) {
      const k = chaveDe(c.clienteId);
      const mm = membros.get(k) ?? new Map<string, number>();
      mm.set(c.clienteId, (mm.get(c.clienteId) ?? 0) + Number(c._sum.valor ?? 0));
      membros.set(k, mm);
    }
    const compCli = compararChaves(porCli.map((c) => ({ chave: chaveDe(c.clienteId), ano: c.ano, valor: Number(c._sum.valor ?? 0), kg: Number(c._sum.quantidade ?? 0) })), anoA, anoB);
    const listaCli: (LinhaComparada & { id: string })[] = [...compCli].map(([chave, s]) => {
      const mm = [...(membros.get(chave) ?? new Map<string, number>())].sort((x, y) => y[1] - x[1]);
      const principal = mm[0]?.[0] ?? chave;
      const c = cli.get(principal);
      const nome = !c ? "?" : mm.length > 1 && c.grupo ? `${c.grupo} (${mm.length} razões)` : nomeCliente(c);
      return { chave, id: principal, nome, extra: c?.vendedor?.nome ?? null, ...s, dif: s.a.valor - s.b.valor, difKg: s.a.kg - s.b.kg };
    });

    const nomeProd = new Map(produtos.map((p) => [p.id, p.descricao]));
    const listaProd: LinhaComparada[] = [...compararChaves(porProd.map((p) => ({ chave: p.produtoId, ano: p.ano, valor: Number(p._sum.valor ?? 0), kg: Number(p._sum.quantidade ?? 0) })), anoA, anoB)]
      .map(([chave, s]) => ({ chave, nome: nomeProd.get(chave) ?? "?", ...s, dif: s.a.valor - s.b.valor, difKg: s.a.kg - s.b.kg }));

    const nomeVend = new Map(nomesVend.map((v) => [v.id, v.nome]));
    const listaVend: LinhaComparada[] = [...compararChaves(porVend.map((v) => ({ chave: v.vendedorId ?? "sem", ano: v.ano, valor: Number(v._sum.valor ?? 0), kg: Number(v._sum.quantidade ?? 0) })), anoA, anoB)]
      .map(([chave, s]) => ({ chave, nome: chave === "sem" ? "Sem vendedor" : nomeVend.get(chave) ?? "?", ...s, dif: s.a.valor - s.b.valor, difKg: s.a.kg - s.b.kg }))
      .sort((x, y) => y.a.valor - x.a.valor);

    const total = (ano: number) => {
      const s = zero();
      for (const m of porMes) if (m.ano === ano && m.mes <= limite) somar(s, m.valor, m.kg);
      return s;
    };
    const conta = (l: LinhaComparada[], lado: "a" | "b") => l.filter((x) => x[lado].valor >= 1).length;

    return {
      anos, anoA, anoB, limite, ultimoMesA, vendedores,
      totalA: total(anoA), totalB: total(anoB),
      clientesA: conta(listaCli, "a"), clientesB: conta(listaCli, "b"),
      produtosA: conta(listaProd, "a"), produtosB: conta(listaProd, "b"),
      meses: mesAMes(porMes, anoA, anoB, limite),
      resumo: resumoAnos(porMes, limite),
      clientes: separarComparacao(listaCli),
      produtos: separarComparacao(listaProd),
      vendedoresComp: listaVend,
    };
  });
}
