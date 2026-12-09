import type { Prisma } from "@prisma/client";
import { chave } from "./dias-uteis";

type Tx = Prisma.TransactionClient;

/**
 * Faturado vindo do Relatório de vendas por produto.
 * - total do mês: soma de venda_mensal (respeita a carteira via RLS)
 * - curva diária: cada importação grava o acumulado do mês na data base (total_relatorio, só empresa)
 */

export async function faturadoMesRelatorio(tx: Tx, ano: number, mes: number) {
  const soma = await tx.vendaMensal.aggregate({ _sum: { valor: true }, _count: true, where: { ano, mes } });
  if (!soma._count) return null;
  // Data base mais recente que cobre o mês
  const fimMes = new Date(Date.UTC(ano, mes, 0));
  const ult = await tx.precoCliente.aggregate({ _max: { data: true } });
  const base = ult._max.data && ult._max.data > fimMes ? fimMes : ult._max.data;
  return { valor: Number(soma._sum.valor ?? 0), base };
}

/**
 * Soma os acumulados de vários relatórios (Relatório 12 normal + o à parte da filial) por data base.
 * Cada relatório pode ser importado num dia diferente: numa data em que só um deles veio, o outro entra
 * com o último acumulado que tinha até ali (senão o faturado do dia daria um salto falso).
 */
export function somarPorData(linhas: { data: Date; representante: string; valor: number }[]): { data: Date; valor: number }[] {
  const ordenadas = [...linhas].sort((a, b) => a.data.getTime() - b.data.getTime());
  const ultimo = new Map<string, number>();
  const r: { data: Date; valor: number }[] = [];
  for (let i = 0; i < ordenadas.length; i++) {
    const l = ordenadas[i];
    ultimo.set(l.representante, l.valor);
    const proxima = ordenadas[i + 1];
    if (proxima && proxima.data.getTime() === l.data.getTime()) continue;
    r.push({ data: l.data, valor: [...ultimo.values()].reduce((s, v) => s + v, 0) });
  }
  return r;
}

const linhasTotal = (ls: { data: Date; representante: string; valor: Prisma.Decimal | number }[]) =>
  ls.map((l) => ({ data: l.data, representante: l.representante, valor: Number(l.valor) }));

/** Acumulado do mês em cada data base (AAAA-MM-DD -> valor). Bases depois do mês contam no último dia do mês. */
export async function acumuladoRelatorio(tx: Tx, ano: number, mes: number): Promise<Map<string, number>> {
  const linhas = await tx.totalRelatorio.findMany({ where: { ano, mes }, select: { data: true, representante: true, valor: true } });
  const ultimoDia = chave(new Date(Date.UTC(ano, mes, 0)));
  const r = new Map<string, number>();
  for (const l of somarPorData(linhasTotal(linhas))) {
    const k = chave(l.data) > ultimoDia ? ultimoDia : chave(l.data);
    r.set(k, l.valor);
  }
  return r;
}

/** Faturado de cada dia entre `inicio` e `fim` = diferença do acumulado entre duas datas base do mesmo mês. */
export async function faturadoPorDiaRelatorio(tx: Tx, inicio: Date, fim: Date): Promise<Map<string, number>> {
  const desde = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1) - 7 * 86_400_000);
  const todas = await tx.totalRelatorio.findMany({
    where: { data: { gte: desde, lt: fim } }, select: { data: true, ano: true, mes: true, representante: true, valor: true },
  });
  const datas = [...new Set(todas.map((l) => l.data.getTime()))].sort((a, b) => a - b);
  // Só o mês da própria data base, somando os relatórios por data
  const porMes = new Map<string, typeof todas>();
  for (const l of todas) {
    if (l.data.getUTCFullYear() !== l.ano || l.data.getUTCMonth() + 1 !== l.mes) continue;
    const k = `${l.ano}-${l.mes}`;
    porMes.set(k, [...(porMes.get(k) ?? []), l]);
  }
  const pontos = [...porMes.entries()]
    .flatMap(([k, ls]) => somarPorData(linhasTotal(ls)).map((p) => ({ ...p, k })))
    .sort((a, b) => a.data.getTime() - b.data.getTime());
  const r = new Map<string, number>();
  const anterior = new Map<string, number>(); // "ano-mes" -> último acumulado visto
  for (const { data: d, valor, k } of pontos) {
    // Primeira base do mês só vira "faturado do dia" se houve relatório poucos dias antes (virada de mês)
    const prev = anterior.get(k);
    const i = datas.indexOf(d.getTime());
    const perto = i > 0 && d.getTime() - datas[i - 1] <= 5 * 86_400_000;
    if (d >= inicio && (prev !== undefined || perto)) r.set(chave(d), valor - (prev ?? 0));
    anterior.set(k, valor);
  }
  return r;
}

/**
 * Parte do faturado do mês que veio de relatórios à parte (filial), por cliente, para a linha pequena
 * abaixo do Faturado. Sempre devolve ao menos uma linha: mês sem venda do cliente à parte = R$ 0
 * (com o nome do cliente dos meses anteriores); nenhum relatório à parte importado ainda = "Filial 2".
 */
export async function faturadoSeparadoMes(tx: Tx, ano: number, mes: number): Promise<{ nome: string; valor: number }[]> {
  const separada = { representante: { contains: " · " } };
  const linhas = await tx.vendaMensal.groupBy({ by: ["clienteId"], _sum: { valor: true }, where: { ano, mes, ...separada } });
  const ids = linhas.length
    ? linhas.map((l) => l.clienteId)
    : (await tx.vendaMensal.findMany({ where: separada, distinct: ["clienteId"], select: { clienteId: true }, take: 5 })).map((l) => l.clienteId);
  if (!ids.length) return [{ nome: "Filial 2", valor: 0 }];
  const clientes = await tx.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, razaoSocial: true, nomeCurto: true } });
  const nome = new Map(clientes.map((c) => [c.id, c.nomeCurto ?? c.razaoSocial]));
  const valor = new Map(linhas.map((l) => [l.clienteId, Number(l._sum.valor ?? 0)]));
  return ids.map((id) => ({ nome: nome.get(id) ?? "?", valor: valor.get(id) ?? 0 })).sort((a, b) => b.valor - a.valor);
}
