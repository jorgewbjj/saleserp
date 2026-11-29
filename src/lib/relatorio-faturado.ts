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

/** Acumulado do mês em cada data base (AAAA-MM-DD -> valor). Bases depois do mês contam no último dia do mês. */
export async function acumuladoRelatorio(tx: Tx, ano: number, mes: number): Promise<Map<string, number>> {
  const linhas = await tx.totalRelatorio.groupBy({ by: ["data"], _sum: { valor: true }, where: { ano, mes }, orderBy: { data: "asc" } });
  const ultimoDia = chave(new Date(Date.UTC(ano, mes, 0)));
  const r = new Map<string, number>();
  for (const l of linhas) {
    const k = chave(l.data) > ultimoDia ? ultimoDia : chave(l.data);
    r.set(k, Number(l._sum.valor ?? 0));
  }
  return r;
}

/** Faturado de cada dia entre `inicio` e `fim` = diferença do acumulado entre duas datas base do mesmo mês. */
export async function faturadoPorDiaRelatorio(tx: Tx, inicio: Date, fim: Date): Promise<Map<string, number>> {
  const desde = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1) - 7 * 86_400_000);
  const linhas = await tx.totalRelatorio.groupBy({
    by: ["data", "ano", "mes"], _sum: { valor: true }, where: { data: { gte: desde, lt: fim } }, orderBy: { data: "asc" },
  });
  const r = new Map<string, number>();
  const anterior = new Map<string, number>(); // "ano-mes" -> último acumulado visto
  const datas = [...new Set(linhas.map((l) => l.data.getTime()))].sort((a, b) => a - b);
  for (const l of linhas) {
    const d = l.data;
    if (d.getUTCFullYear() !== l.ano || d.getUTCMonth() + 1 !== l.mes) continue; // só o mês da própria data base
    const k = `${l.ano}-${l.mes}`;
    const valor = Number(l._sum.valor ?? 0);
    // Primeira base do mês só vira "faturado do dia" se houve relatório poucos dias antes (virada de mês)
    const prev = anterior.get(k);
    const i = datas.indexOf(d.getTime());
    const perto = i > 0 && d.getTime() - datas[i - 1] <= 5 * 86_400_000;
    if (d >= inicio && (prev !== undefined || perto)) r.set(chave(d), valor - (prev ?? 0));
    anterior.set(k, valor);
  }
  return r;
}
