/**
 * Curva ABC de clientes e crescimento por cliente (Relatório 12 = venda_mensal, matriz + Filial 2).
 * Funções puras (períodos, classes, crescimento) + leitura no banco já com o escopo do usuário.
 */
import type { Prisma } from "@prisma/client";
import { chaveCliente } from "./grupos-cliente";
import { whereLinha, type Linha } from "./linha-produto";

const NOME_MES = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (ano: number, mes: number) => `${NOME_MES[mes]}/${String(ano).slice(2)}`;
/** Mês como número sequencial (ano*12 + mês-1), igual ao de produtos.ts. */
const idxMes = (ano: number, mes: number) => ano * 12 + mes - 1;
const deIdx = (i: number) => ({ ano: Math.floor(i / 12), mes: (i % 12) + 1 });

type Tx = Prisma.TransactionClient;

/** Período de comparação: meses de..ate (índices idxMes) contra antDe..antAte. */
export interface Periodo {
  chave: string;
  nome: string;
  de: number;
  ate: number;
  antDe: number;
  antAte: number;
}

const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
export const textoMeses = (de: number, ate: number) => (de === ate ? rot(de) : `${rot(de)} a ${rot(ate)}`);
export const textoPeriodo = (p: Periodo) => textoMeses(p.de, p.ate);
export const textoAnterior = (p: Periodo) => textoMeses(p.antDe, p.antAte);

/** Últimos 12 meses completos (sem o mês atual) contra os 12 meses imediatamente antes. */
export function doze(hoje: Date): Periodo {
  const ate = idxMes(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1) - 1;
  return { chave: "12m", nome: "12 meses completos", de: ate - 11, ate, antDe: ate - 23, antAte: ate - 12 };
}

/**
 * Opções de período da curva ABC: 12 meses completos (padrão), o ano atual até o último mês completo
 * (contra os mesmos meses do ano anterior) e os anos fechados que têm venda.
 */
export function periodosABC(hoje: Date, anosComVenda: number[]): Periodo[] {
  const ano = hoje.getUTCFullYear();
  const mes = hoje.getUTCMonth() + 1;
  const ps: Periodo[] = [doze(hoje)];
  if (mes > 1) {
    const de = idxMes(ano, 1), ate = idxMes(ano, mes - 1);
    ps.push({ chave: String(ano), nome: `${ano} até ${rot(ate)}`, de, ate, antDe: de - 12, antAte: ate - 12 });
  }
  for (const a of [...new Set(anosComVenda)].filter((a) => a < ano).sort((x, y) => y - x)) {
    const de = idxMes(a, 1), ate = idxMes(a, 12);
    ps.push({ chave: String(a), nome: String(a), de, ate, antDe: de - 12, antAte: ate - 12 });
  }
  return ps;
}

/** Crescimento = atual ÷ anterior − 1. "novo" = não comprou no período anterior; null = não comprou em nenhum. */
export type Crescimento = { tipo: "pct"; v: number } | { tipo: "novo" } | null;
export function crescimento(atual: number, anterior: number): Crescimento {
  if (anterior > 0) return { tipo: "pct", v: atual / anterior - 1 };
  if (atual > 0) return { tipo: "novo" };
  return null;
}

export type Classe = "A" | "B" | "C";
/** Corte clássico: A até 80% do faturamento acumulado (quem cruza os 80% entra na A), B até 95%, C o resto. */
export const LIMITE_ABC: Record<Classe, number> = { A: 0.8, B: 0.95, C: 1 };

/** Ordena por valor (maior primeiro) e marca a classe, a participação e o acumulado de cada linha. */
export function classificarABC<T extends { valor: number }>(linhas: T[]) {
  const lista = linhas.filter((l) => l.valor > 0).sort((a, b) => b.valor - a.valor);
  const total = lista.reduce((s, l) => s + l.valor, 0);
  let acum = 0;
  return {
    total,
    linhas: lista.map((l, i) => {
      const antes = acum;
      acum += l.valor;
      const classe: Classe = antes / total < LIMITE_ABC.A ? "A" : antes / total < LIMITE_ABC.B ? "B" : "C";
      return { ...l, pos: i + 1, part: l.valor / total, acum: acum / total, classe };
    }),
  };
}

const whereMeses = (de: number, ate: number) => ({ OR: Array.from({ length: ate - de + 1 }, (_, k) => deIdx(de + k)) });

/** Soma do Relatório 12 (matriz + Filial 2) por cliente nos meses de..ate; `linha` = só corantes ou só auxiliares. */
export async function somaPorCliente(tx: Tx, de: number, ate: number, linha?: Linha | null): Promise<Map<string, number>> {
  const g = await tx.vendaMensal.groupBy({ by: ["clienteId"], _sum: { valor: true }, where: { ...whereMeses(de, ate), ...whereLinha(linha) } });
  return new Map(g.map((r) => [r.clienteId, Number(r._sum.valor ?? 0)]));
}

/**
 * Crescimento do período por cliente. Cliente de um grupo (Clientes > Grupos) recebe o crescimento do grupo
 * inteiro (as compras podem trocar de razão social dentro do grupo).
 */
export async function crescimentoPorCliente(tx: Tx, p: Periodo) {
  const [atual, ant, clientes] = await Promise.all([
    somaPorCliente(tx, p.de, p.ate),
    somaPorCliente(tx, p.antDe, p.antAte),
    tx.cliente.findMany({ select: { id: true, grupo: true } }),
  ]);
  return calcularCrescimentos(clientes, atual, ant);
}

/** Parte pura de crescimentoPorCliente (testável). */
export function calcularCrescimentos(clientes: { id: string; grupo: string | null }[], atual: Map<string, number>, ant: Map<string, number>) {
  const porChave = new Map<string, { atual: number; ant: number }>();
  for (const c of clientes) {
    const k = chaveCliente(c);
    const s = porChave.get(k) ?? { atual: 0, ant: 0 };
    s.atual += atual.get(c.id) ?? 0;
    s.ant += ant.get(c.id) ?? 0;
    porChave.set(k, s);
  }
  const r = new Map<string, { atual: number; ant: number; cresc: Crescimento; grupo: boolean }>();
  for (const c of clientes) {
    const s = porChave.get(chaveCliente(c))!;
    r.set(c.id, { ...s, cresc: crescimento(s.atual, s.ant), grupo: chaveCliente(c) !== c.id });
  }
  return r;
}
