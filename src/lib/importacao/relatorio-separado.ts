import type { Prisma } from "@prisma/client";
import { normalizarNome } from "./texto";
import type { RelatorioVendas } from "./vendas-produto";

type Tx = Prisma.TransactionClient;

/**
 * Relatório 12 "à parte" (campo próprio na tela Importar): mesmo layout do Relatório de vendas por produto,
 * mas de outra unidade (ex.: FILIAL 2) e de um cliente tratado de forma diferente.
 *
 * - Entra no faturado, curva ABC e rankings junto com o resto (soma).
 * - Fica gravado com uma chave própria (venda_mensal.representante = "NUCLEO SUL · FILIAL 2"), para que
 *   importar um relatório não apague os meses do outro (os dois dizem o mesmo representante).
 * - O código do cliente ganha o prefixo da unidade ("F2-00001"), porque a numeração de cada unidade é própria
 *   e poderia bater com o código de outro cliente da matriz.
 */

/** Chave das vendas no banco: a do relatório à parte ou o representante. */
export function chaveRelatorio(rel: Pick<RelatorioVendas, "chave" | "representante">): string {
  return rel.chave ?? rel.representante ?? "GERAL";
}

/** Separador entre representante e unidade na chave; nunca aparece no relatório normal. */
export const SEPARADOR = " · ";

export const ehChaveSeparada = (chave: string) => chave.includes(SEPARADOR);

/** "FILIAL 2" -> "F2"; sem unidade no cabeçalho -> "AP" (à parte). */
export function prefixoUnidade(filial: string | null | undefined): string {
  const m = /^FILIAL\s*(\d+)$/.exec(filial ?? "");
  return m ? `F${m[1]}` : "AP";
}

/** Marca o relatório como "à parte": chave própria e códigos de cliente com o prefixo da unidade. */
export function prepararSeparado(rel: RelatorioVendas): RelatorioVendas {
  const unidade = rel.filial && rel.filial !== "MATRIZ" ? rel.filial : "À PARTE";
  const pref = prefixoUnidade(rel.filial);
  rel.chave = `${rel.representante ?? "GERAL"}${SEPARADOR}${unidade}`;
  for (const c of rel.clientes) if (!c.codigo.startsWith(`${pref}-`)) c.codigo = `${pref}-${c.codigo}`;
  return rel;
}

/**
 * Confere se algum cliente do relatório já tem venda nos mesmos meses vinda do OUTRO relatório
 * (normal x à parte). Se tiver, o mês seria contado duas vezes: vira aviso na prévia.
 */
export async function avisosDuplicidade(tx: Tx, rel: RelatorioVendas): Promise<string[]> {
  if (!rel.meses.length || !rel.clientes.length) return [];
  const chave = chaveRelatorio(rel);
  const separado = ehChaveSeparada(chave);
  const nomes = new Set(rel.clientes.map((c) => normalizarNome(c.nome)));
  const outras = await tx.vendaMensal.groupBy({
    by: ["clienteId", "representante"], _sum: { valor: true },
    where: {
      representante: separado ? { not: chave } : { contains: SEPARADOR },
      OR: rel.meses.map((m) => ({ ano: m.ano, mes: m.mes })),
    },
  });
  // No normal, só importa quem veio de um relatório à parte (e vice-versa)
  const candidatas = outras.filter((o) => separado ? !ehChaveSeparada(o.representante) : true);
  if (!candidatas.length) return [];
  const clientes = await tx.cliente.findMany({
    where: { id: { in: [...new Set(candidatas.map((o) => o.clienteId))] } }, select: { id: true, razaoSocial: true },
  });
  const nome = new Map(clientes.map((c) => [c.id, c.razaoSocial]));
  const repetidos = [...new Set(candidatas.map((o) => nome.get(o.clienteId)).filter((n): n is string => !!n && nomes.has(normalizarNome(n))))];
  if (!repetidos.length) return [];
  const outro = separado ? "no Relatório 12 normal" : "no Relatório 12 à parte (filial)";
  return [`${repetidos.join(", ")} já tem venda ${outro} nestes meses. Se confirmar, esses meses contam duas vezes no faturado: confira antes.`];
}
