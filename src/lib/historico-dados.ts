import { comEscopo, type Escopo } from "./db";

/** O que existe no sistema em cada dia e mês: fotos diárias, relatórios de vendas, notas, fechamentos e metas. */
export interface DiaDados { foto: boolean; relatorio: boolean; notas: boolean }
export interface MesDados {
  ano: number; mes: number;
  dias: Record<number, DiaDados>;
  meta: number | null;
  fechamento: number | null;    // faturado do mês fechado (fotos)
  vendasRelatorio: number | null; // soma do relatório de vendas por produto no mês
}

const k = (ano: number, mes: number) => `${ano}-${mes}`;

export async function historicoDados(escopo: Escopo): Promise<MesDados[]> {
  const r = await comEscopo(escopo, async (tx) => Promise.all([
    tx.$queryRaw<{ d: Date }[]>`SELECT data AS d FROM historico_diario`,
    tx.$queryRaw<{ d: Date }[]>`SELECT DISTINCT data AS d FROM total_relatorio`,
    tx.$queryRaw<{ d: Date }[]>`SELECT DISTINCT data_emissao AS d FROM nota_fiscal`,
    tx.$queryRaw<{ ano: number; mes: number; v: number }[]>`SELECT ano, mes, SUM(valor)::float8 AS v FROM venda_mensal GROUP BY ano, mes`,
    tx.$queryRaw<{ ano: number; mes: number; v: number | null }[]>`SELECT ano, mes, faturado::float8 AS v FROM historico_mensal`,
    tx.$queryRaw<{ ano: number; mes: number; v: number }[]>`SELECT ano, mes, SUM(valor)::float8 AS v FROM meta WHERE vendedor_id IS NULL GROUP BY ano, mes`,
  ]));
  const [fotos, rels, notas, vendas, fech, metas] = r;
  const meses = new Map<string, MesDados>();
  const mes = (ano: number, m: number) => {
    let x = meses.get(k(ano, m));
    if (!x) meses.set(k(ano, m), x = { ano, mes: m, dias: {}, meta: null, fechamento: null, vendasRelatorio: null });
    return x;
  };
  const marcar = (lista: { d: Date }[], campo: keyof DiaDados) => {
    for (const { d } of lista) {
      const x = mes(d.getUTCFullYear(), d.getUTCMonth() + 1);
      const dia = (x.dias[d.getUTCDate()] ??= { foto: false, relatorio: false, notas: false });
      dia[campo] = true;
    }
  };
  marcar(fotos, "foto"); marcar(rels, "relatorio"); marcar(notas, "notas");
  for (const v of vendas) mes(v.ano, v.mes).vendasRelatorio = v.v;
  for (const v of fech) if (v.v !== null) mes(v.ano, v.mes).fechamento = v.v;
  for (const v of metas) mes(v.ano, v.mes).meta = v.v;
  return [...meses.values()].sort((a, b) => b.ano - a.ano || b.mes - a.mes);
}
