import type { Escopo } from "./db";
import { comEscopo } from "./db";
import { nomeCliente } from "./nome-curto";
import { somarPorData } from "./relatorio-faturado";
import { chaveCliente, somarPorGrupo } from "./grupos-cliente";
import { whereLinha, type Linha } from "./linha-produto";

export const NOME_MES = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (ano: number, mes: number) => `${NOME_MES[mes]}/${String(ano).slice(2)}`;

export interface LinhaRanking {
  id: string; nome: string; valor: number; quantidade: number; anterior: number;
  clientes?: number; mlr?: number | null;
}

/** Dados da tela de vendas por produto (relatório diário). Tudo filtrado pela carteira via RLS. */
export async function dadosVendas(escopo: Escopo, filtro: { ano?: number; mes?: number; linha?: Linha | null }, verMargem: boolean) {
  // Linha (corantes/auxiliares): filtra pelo nome do produto; sem linha = tudo
  const wl = whereLinha(filtro.linha);
  return comEscopo(escopo, async (tx) => {
    const porMes = await tx.vendaMensal.groupBy({
      where: wl, by: ["ano", "mes"], _sum: { valor: true, quantidade: true }, orderBy: [{ ano: "asc" }, { mes: "asc" }],
    });
    const meses = porMes.map((m) => ({
      ano: m.ano, mes: m.mes, valor: Number(m._sum.valor ?? 0), quantidade: Number(m._sum.quantidade ?? 0),
    }));
    if (!meses.length) return null;
    const sel = meses.find((m) => m.ano === filtro.ano && m.mes === filtro.mes) ?? meses.at(-1)!;
    const ant = sel.mes === 1 ? { ano: sel.ano - 1, mes: 12 } : { ano: sel.ano, mes: sel.mes - 1 };

    const [cliAtual, cliAnt, prodAtual, prodAnt, ultimaBase] = await Promise.all([
      tx.vendaMensal.groupBy({ by: ["clienteId"], where: { ano: sel.ano, mes: sel.mes, ...wl }, _sum: { valor: true, quantidade: true } }),
      tx.vendaMensal.groupBy({ by: ["clienteId"], where: { ...ant, ...wl }, _sum: { valor: true } }),
      tx.vendaMensal.groupBy({ by: ["produtoId"], where: { ano: sel.ano, mes: sel.mes, ...wl }, _sum: { valor: true, quantidade: true }, _count: { clienteId: true } }),
      tx.vendaMensal.groupBy({ by: ["produtoId"], where: { ...ant, ...wl }, _sum: { valor: true } }),
      tx.precoCliente.aggregate({ _max: { data: true } }),
    ]);

    const idsCli = [...new Set([...cliAtual, ...cliAnt].map((c) => c.clienteId))];
    const idsProd = [...new Set([...prodAtual, ...prodAnt].map((p) => p.produtoId))];
    const [clientes, produtos] = await Promise.all([
      tx.cliente.findMany({ where: { id: { in: idsCli } }, select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, grupo: true, vendedor: { select: { nome: true } } } }),
      tx.produto.findMany({ where: { id: { in: idsProd } }, select: { id: true, descricao: true } }),
    ]);
    const nomeCli = new Map(clientes.map((c) => [c.id, c]));
    const nomeDe = (id: string) => { const c = nomeCli.get(id); return c ? nomeCliente(c) : "?"; };
    // Clientes do mesmo grupo (Clientes > Grupos) somam juntos no ranking
    const chaveDe = (id: string) => { const c = nomeCli.get(id); return c ? chaveCliente(c) : id; };
    const nomeProd = new Map(produtos.map((p) => [p.id, p.descricao]));
    const antProd = new Map(prodAnt.map((p) => [p.produtoId, Number(p._sum.valor ?? 0)]));

    // Margem (MLR) da última data base, ponderada pelo valor vendido no mês escolhido
    const base = ultimaBase._max.data;
    const mlrCli = new Map<string, number | null>(), mlrProd = new Map<string, number | null>();
    let mlrGeral: number | null = null;
    let negativos: { cliente: string; produto: string; mlr: number; preco: number | null; minimo: number | null; valor: number }[] = [];
    if (verMargem && base) {
      const [precos, vendasSel] = await Promise.all([
        tx.precoCliente.findMany({ where: { data: base, ...wl }, select: { clienteId: true, produtoId: true, mlr: true, precoAtual: true, precoMinimo: true } }),
        tx.vendaMensal.findMany({ where: { ano: sel.ano, mes: sel.mes, ...wl }, select: { clienteId: true, produtoId: true, valor: true } }),
      ]);
      const vend = new Map(vendasSel.map((v) => [`${v.clienteId}|${v.produtoId}`, Number(v.valor)]));
      const acc = (m: Map<string, [number, number]>, k: string, mlr: number, peso: number) => {
        const a = m.get(k) ?? [0, 0]; a[0] += mlr * peso; a[1] += peso; m.set(k, a);
      };
      const ac = new Map<string, [number, number]>(), ap = new Map<string, [number, number]>(), ag = new Map<string, [number, number]>();
      for (const p of precos) {
        if (p.mlr === null) continue;
        const peso = vend.get(`${p.clienteId}|${p.produtoId}`) ?? 0;
        const mlr = Number(p.mlr);
        if (peso > 0) { acc(ac, chaveDe(p.clienteId), mlr, peso); acc(ap, p.produtoId, mlr, peso); acc(ag, "g", mlr, peso); }
        if (mlr < 0 && peso > 0) negativos.push({
          cliente: nomeDe(p.clienteId), produto: nomeProd.get(p.produtoId) ?? "?", mlr,
          preco: p.precoAtual === null ? null : Number(p.precoAtual), minimo: p.precoMinimo === null ? null : Number(p.precoMinimo), valor: peso,
        });
      }
      const media = (a?: [number, number]) => (a && a[1] > 0 ? a[0] / a[1] : null);
      for (const [k, a] of ac) mlrCli.set(k, media(a));
      for (const [k, a] of ap) mlrProd.set(k, media(a));
      mlrGeral = media(ag.get("g"));
      negativos = negativos.sort((a, b) => b.valor - a.valor).slice(0, 15);
    }

    const gAtual = somarPorGrupo(cliAtual.map((c) => ({ clienteId: c.clienteId, valor: Number(c._sum.valor ?? 0) })), nomeCli);
    const gAnt = somarPorGrupo(cliAnt.map((c) => ({ clienteId: c.clienteId, valor: Number(c._sum.valor ?? 0) })), nomeCli);
    const qtd = new Map<string, number>();
    for (const c of cliAtual) qtd.set(chaveDe(c.clienteId), (qtd.get(chaveDe(c.clienteId)) ?? 0) + Number(c._sum.quantidade ?? 0));
    const nomeGrupo = (g: { principal: string; membros: string[] }) =>
      g.membros.length > 1 ? `${nomeCli.get(g.principal)?.grupo ?? nomeDe(g.principal)} (${g.membros.length} razões)` : nomeDe(g.principal);
    const rankingClientes: (LinhaRanking & { codigo: string | null; vendedor: string | null })[] = [...gAtual.values()].map((g) => ({
      id: g.principal, nome: nomeGrupo(g), codigo: g.membros.length > 1 ? null : nomeCli.get(g.principal)?.codigo ?? null,
      vendedor: nomeCli.get(g.principal)?.vendedor?.nome ?? null,
      valor: g.valor, quantidade: qtd.get(g.chave) ?? 0, anterior: gAnt.get(g.chave)?.valor ?? 0,
      mlr: mlrCli.get(g.chave) ?? null,
    })).sort((a, b) => b.valor - a.valor);
    // Clientes (ou grupos) que compraram no mês anterior e não compraram neste
    const pararam = [...gAnt.values()].filter((g) => !gAtual.has(g.chave)).map((g) => ({
      nome: nomeGrupo(g), anterior: g.valor,
    })).sort((a, b) => b.anterior - a.anterior);

    const rankingProdutos: LinhaRanking[] = prodAtual.map((p) => ({
      id: p.produtoId, nome: nomeProd.get(p.produtoId) ?? "?", valor: Number(p._sum.valor ?? 0),
      quantidade: Number(p._sum.quantidade ?? 0), anterior: antProd.get(p.produtoId) ?? 0,
      clientes: p._count.clienteId, mlr: mlrProd.get(p.produtoId) ?? null,
    })).sort((a, b) => b.valor - a.valor);

    // Total do relatório não separa por produto: sem "por dia" quando filtra a linha
    const totais = escopo.tudo && !filtro.linha
      ? somarPorData((await tx.totalRelatorio.findMany({ where: { ano: sel.ano, mes: sel.mes } }))
          .map((t) => ({ data: t.data, representante: t.representante, valor: Number(t.valor) })))
      : [];
    // Vendido por dia = diferença do acumulado do mês entre duas datas base consecutivas
    const porDia = totais.map((t, i) => ({
      data: t.data, acumulado: Number(t.valor), dia: i === 0 ? null : Number(t.valor) - Number(totais[i - 1].valor),
    }));

    return { meses, sel, ant, base, rankingClientes, rankingProdutos, pararam, negativos, mlrGeral, porDia };
  });
}
