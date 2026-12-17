import { comEscopo, prisma, type Escopo } from "./db";
import { chave, ehDiaUtil } from "./dias-uteis";
import { acumuladoRelatorio, faturadoMesRelatorio } from "./relatorio-faturado";

/**
 * Séries para os gráficos de meta.
 * Fonte do faturado: notas importadas; se a empresa ainda não tem notas no mês,
 * usa o histórico das fotos diárias (só para quem vê a empresa toda).
 */

export type Fonte = "relatorio" | "notas" | "fotos" | "nenhuma";

export interface SerieMes {
  ano: number;
  mes: number;
  dias: string[];                 // dias úteis do mês (AAAA-MM-DD)
  acumulado: (number | null)[];   // faturado acumulado em cada dia útil (null = ainda sem dado)
  estimado?: boolean[];           // true = dia útil sem foto/relatório próprio (valor entre os vizinhos)
  meta: number;
  fonte: Fonte;
}

async function extrasDoMes(inicio: Date, fim: Date) {
  return new Set((await prisma.diaNaoUtil.findMany({ where: { data: { gte: inicio, lt: fim } } })).map((d) => chave(d.data)));
}

export function diasUteisLista(ano: number, mes: number, extras: Set<string>) {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const r: string[] = [];
  for (let d = 1; d <= ultimo; d++) {
    const dt = new Date(Date.UTC(ano, mes - 1, d));
    if (ehDiaUtil(dt, extras)) r.push(chave(dt));
  }
  return r;
}

/** Acumula valores diários (data -> valor) ao longo dos dias úteis, até `ate`. */
export function acumularPorDiaUtil(dias: string[], porData: Map<string, number>, ate: string): (number | null)[] {
  const datas = [...porData.keys()].sort();
  let i = 0, soma = 0;
  const r = dias.map((d) => {
    while (i < datas.length && datas[i] <= d) soma += porData.get(datas[i++])!;
    return d <= ate ? soma : null;
  });
  // Notas em sábado/domingo/feriado depois do último dia útil entram no último ponto
  const ult = r.findLastIndex((v) => v !== null);
  if (ult >= 0) r[ult] = datas.filter((x) => x <= ate).reduce((s2, x) => s2 + porData.get(x)!, 0);
  return r;
}

/**
 * Acumulado em cada dia útil a partir dos acumulados conhecidos (fotos / relatórios), até o último deles.
 * Dia útil sem dado próprio entre dois dados conhecidos é estimado em linha reta entre eles (pelos dias
 * corridos), em vez de repetir o anterior: repetir fazia um dia sem foto parecer sem faturamento nenhum.
 */
export function carregarAcumulado(dias: string[], acumuladoPorData: Map<string, number>): (number | null)[] {
  const datas = [...acumuladoPorData.keys()].sort();
  const ultima = datas[datas.length - 1];
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
  let i = 0;
  return dias.map((d) => {
    while (i < datas.length && datas[i] <= d) i++;
    if (!ultima || d > ultima || i === 0) return null;
    const antes = datas[i - 1];
    const vAntes = acumuladoPorData.get(antes)!;
    if (antes === d || i >= datas.length) return vAntes;
    const depois = datas[i], vDepois = acumuladoPorData.get(depois)!;
    return vAntes + (vDepois - vAntes) * (t(d) - t(antes)) / (t(depois) - t(antes));
  });
}

/** Dias úteis cujo valor foi estimado (sem foto/relatório naquele dia). */
export function diasEstimados(dias: string[], acumulado: (number | null)[], acumuladoPorData: Map<string, number>): boolean[] {
  return dias.map((d, i) => acumulado[i] !== null && !acumuladoPorData.has(d));
}

async function metaDoMes(escopo: Escopo, ano: number, mes: number) {
  return comEscopo(escopo, async (tx) => {
    const metas = await tx.meta.findMany({ where: { ano, mes } });
    const empresa = metas.find((m) => m.vendedorId === null);
    if (escopo.tudo && empresa) return Number(empresa.valor);
    return metas.filter((m) => m.vendedorId).reduce((s, m) => s + Number(m.valor), 0);
  });
}

export async function serieMes(escopo: Escopo, ano: number, mes: number, hoje: Date): Promise<SerieMes> {
  const inicio = new Date(Date.UTC(ano, mes - 1, 1));
  const fim = new Date(Date.UTC(ano, mes, 1));
  const dias = diasUteisLista(ano, mes, await extrasDoMes(inicio, fim));
  const meta = await metaDoMes(escopo, ano, mes);
  const ate = chave(hoje);

  const { notas, historico, rel, relDiario } = await comEscopo(escopo, async (tx) => ({
    notas: await tx.notaFiscal.groupBy({ by: ["dataEmissao"], _sum: { valorTotal: true }, where: { dataEmissao: { gte: inicio, lt: fim } } }),
    historico: escopo.tudo ? await tx.historicoDiario.findMany({ where: { data: { gte: inicio, lt: fim } } }) : [],
    rel: await faturadoMesRelatorio(tx, ano, mes),
    relDiario: escopo.tudo ? await acumuladoRelatorio(tx, ano, mes) : new Map<string, number>(),
  }));

  // Relatório de vendas: acumulado em cada data base; dias sem relatório usam a foto diária (se houver)
  if (rel) {
    const porData = new Map<string, number>();
    for (const h of historico) if (chave(h.data) <= ate) porData.set(chave(h.data), Number(h.faturado));
    for (const [d, v] of relDiario) porData.set(d, v);
    if (rel.base) {
      // Garante que o último ponto seja o total atual visível para o usuário (carteira ou empresa)
      for (const d of [...porData.keys()]) if (d > chave(rel.base)) porData.delete(d);
      porData.set(chave(rel.base), rel.valor);
    }
    const metaHist = meta || Number(historico.at(-1)?.meta ?? 0);
    const acumulado = carregarAcumulado(dias, porData);
    return { ano, mes, dias, acumulado, estimado: diasEstimados(dias, acumulado, porData), meta: metaHist, fonte: "relatorio" };
  }

  if (notas.length > 0) {
    const porData = new Map(notas.map((n) => [chave(n.dataEmissao), Number(n._sum.valorTotal ?? 0)]));
    return { ano, mes, dias, acumulado: acumularPorDiaUtil(dias, porData, ate), meta, fonte: "notas" };
  }
  if (historico.length > 0) {
    const porData = new Map(historico.filter((h) => chave(h.data) <= ate).map((h) => [chave(h.data), Number(h.faturado)]));
    const metaHist = meta || Number(historico[historico.length - 1].meta ?? 0);
    const acumulado = carregarAcumulado(dias, porData);
    return { ano, mes, dias, acumulado, estimado: diasEstimados(dias, acumulado, porData), meta: metaHist, fonte: "fotos" };
  }
  return { ano, mes, dias, acumulado: dias.map((d) => (d <= ate ? 0 : null)), meta, fonte: "nenhuma" };
}

export interface PontoMensal { ano: number; mes: number; faturado: number | null; meta: number; parcial: boolean }

/** Faturado e meta dos últimos `n` meses (inclui o mês corrente, parcial). */
export async function ultimosMeses(escopo: Escopo, hoje: Date, n = 12): Promise<PontoMensal[]> {
  const meses: { ano: number; mes: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - i, 1));
    meses.push({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 });
  }
  const inicio = new Date(Date.UTC(meses[0].ano, meses[0].mes - 1, 1));
  const fim = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 1));

  const dados = await comEscopo(escopo, async (tx) => ({
    notas: await tx.$queryRaw<{ ano: number; mes: number; total: number }[]>`
      SELECT EXTRACT(YEAR FROM data_emissao)::int AS ano, EXTRACT(MONTH FROM data_emissao)::int AS mes, SUM(valor_total)::float AS total
      FROM nota_fiscal WHERE data_emissao >= ${inicio} AND data_emissao < ${fim} GROUP BY 1, 2`,
    metas: await tx.meta.findMany({ where: { OR: meses.map((m) => ({ ano: m.ano, mes: m.mes })) } }),
    mensal: escopo.tudo ? await tx.historicoMensal.findMany({ where: { OR: meses.map((m) => ({ ano: m.ano, mes: m.mes })) } }) : [],
    relatorio: await tx.vendaMensal.groupBy({ by: ["ano", "mes"], _sum: { valor: true }, where: { OR: meses.map((m) => ({ ano: m.ano, mes: m.mes })) } }),
    ultimoDiario: escopo.tudo ? await tx.historicoDiario.findFirst({ where: { data: { gte: new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)), lte: hoje } }, orderBy: { data: "desc" } }) : null,
  }));

  return meses.map(({ ano, mes }) => {
    const atual = ano === hoje.getUTCFullYear() && mes === hoje.getUTCMonth() + 1;
    const nota = dados.notas.find((x) => x.ano === ano && x.mes === mes)?.total ?? 0;
    const hist = dados.mensal.find((x) => x.ano === ano && x.mes === mes);
    const metasMes = dados.metas.filter((m) => m.ano === ano && m.mes === mes);
    const metaEmp = metasMes.find((m) => m.vendedorId === null);
    const meta = escopo.tudo && metaEmp ? Number(metaEmp.valor) : metasMes.filter((m) => m.vendedorId).reduce((s, m) => s + Number(m.valor), 0) || Number(hist?.meta ?? 0);
    const rel = dados.relatorio.find((x) => x.ano === ano && x.mes === mes);
    let faturado: number | null = rel ? Number(rel._sum.valor ?? 0) : nota > 0 ? nota : null;
    if (faturado === null && hist?.faturado) faturado = Number(hist.faturado);
    if (faturado === null && atual && dados.ultimoDiario) faturado = Number(dados.ultimoDiario.faturado);
    return { ano, mes, faturado, meta, parcial: atual };
  });
}
