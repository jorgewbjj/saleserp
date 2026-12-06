import { comEscopo, ESCOPO_SISTEMA, prisma } from "./db";
import { chave, ehDiaUtil } from "./dias-uteis";

/**
 * Forecast automático do mês (mesmo método da análise das fotos diárias):
 * 1. Curva intra-mês: que fração do fechamento costuma estar faturada com X% dos dias úteis.
 *    É recalculada a partir do histórico de fotos/fechamentos sempre que há dado novo.
 *    Projeção pela curva = faturado ÷ fração esperada.
 * 2. Ritmo esperado (para o começo do mês, quando a curva ainda oscila muito):
 *    faturado por dia útil dos últimos 12 meses fechados, ajustado pela sazonalidade do mês.
 * 3. Mistura: peso da curva = % dos dias úteis passados (no começo vale mais o ritmo esperado).
 * 4. Se houver forecast manual, a melhor estimativa é a média dos dois.
 * Teste com as fotos de 2022–2026 (erro médio vs. fechamento): 1ª metade do mês ~7,8% auto, ~4,9% média com o manual;
 * 2ª metade ~4,5% → 3,5% auto e ~3,9% → 3,1% com a média. A projeção linear simples errava 24% no começo do mês.
 */

export type PontoCurva = [p: number, fracao: number];

/** Curva mediana da análise de 2022–2026 (usada quando o histórico é pequeno). */
export const CURVA_PADRAO: PontoCurva[] = [[0, 0], [0.25, 0.21], [0.5, 0.45], [0.75, 0.7], [0.9, 0.86], [1, 1]];

/** Índice sazonal (faturado por dia útil ÷ média do ano). Dezembro: ~12 dias de faturamento, ritmo ~75% da média. */
export const SAZONAL = [0.84, 1.08, 1, 1, 1, 1, 0.95, 0.96, 1, 1, 1.08, 0.75];

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Curva mediana a partir de amostras (p = % dos dias úteis passados, f = % do fechamento já faturado). */
export function montarCurva(amostras: { p: number; f: number }[], minimo = 8): PontoCurva[] {
  const pts: PontoCurva[] = [[0, 0]];
  for (let c = 0.1; c < 0.96; c += 0.05) {
    const janela = amostras.filter((a) => Math.abs(a.p - c) <= 0.05).map((a) => a.f);
    if (janela.length < minimo) continue;
    // A curva nunca desce
    pts.push([Math.round(c * 100) / 100, Math.max(mediana(janela), pts.at(-1)![1])]);
  }
  pts.push([1, 1]);
  return pts.length >= 6 ? pts : CURVA_PADRAO;
}

export function fracaoEsperada(curva: PontoCurva[], p: number) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  for (let i = 1; i < curva.length; i++) {
    const [p1, f1] = curva[i];
    if (p <= p1) {
      const [p0, f0] = curva[i - 1];
      return f0 + ((p - p0) / (p1 - p0)) * (f1 - f0);
    }
  }
  return 1;
}

export interface EntradaForecast {
  faturado: number; decorridos: number; total: number; mes: number;
  curva: PontoCurva[];
  /** Faturado por dia útil dessazonalizado (últimos 12 meses); null se não houver histórico. */
  basePorDU: number | null;
  manual?: number | null;
}

export interface Forecast {
  valor: number | null;
  pelaCurva: number | null;
  ritmoEsperado: number | null;
  manual: number | null;
  /** Média com o manual (quando há) ou só o automático. */
  melhor: number | null;
  fracao: number;
}

export function projetar(e: EntradaForecast): Forecast {
  const p = e.total > 0 ? e.decorridos / e.total : 0;
  const fracao = fracaoEsperada(e.curva, p);
  const ritmoEsperado = e.basePorDU ? e.basePorDU * SAZONAL[e.mes - 1] * e.total : null;
  // Projeção pela curva; nunca abaixo do que já foi faturado
  // Faturado zero = mês ainda sem dado lançado: vale só o ritmo esperado
  const pelaCurva = e.faturado <= 0 ? null : p >= 1 ? e.faturado : fracao > 0.02 ? e.faturado / fracao : null;
  let valor: number | null;
  if (pelaCurva === null) valor = ritmoEsperado;
  else if (ritmoEsperado === null) valor = pelaCurva;
  else {
    const w = Math.min(1, p);
    valor = w * pelaCurva + (1 - w) * Math.max(ritmoEsperado, e.faturado);
  }
  if (valor !== null) valor = Math.max(valor, e.faturado);
  const manual = e.manual ?? null;
  const melhor = valor !== null && manual && p < 1 ? (valor + manual) / 2 : valor;
  return { valor, pelaCurva, ritmoEsperado, manual, melhor, fracao };
}

/** Dias úteis de cada mês (lista de chaves AAAA-MM-DD). */
function diasUteis(ano: number, mes: number, extras: Set<string>) {
  const fim = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const r: string[] = [];
  for (let d = 1; d <= fim; d++) {
    const dt = new Date(Date.UTC(ano, mes - 1, d));
    if (ehDiaUtil(dt, extras)) r.push(chave(dt));
  }
  return r;
}

/** Curva e base de ritmo calculadas do histórico (fotos diárias + fechamentos mensais). */
export async function historicoForecast(ano: number, mes: number) {
  // Histórico da empresa (tabelas com RLS): só formato da curva e ritmo geral
  const [fotos, meses, extrasDb] = await Promise.all([
    comEscopo(ESCOPO_SISTEMA, (tx) => tx.historicoDiario.findMany({ select: { data: true, faturado: true, forecast: true }, orderBy: { data: "asc" } })),
    comEscopo(ESCOPO_SISTEMA, (tx) => tx.historicoMensal.findMany({ where: { faturado: { not: null } } })),
    prisma.diaNaoUtil.findMany({ select: { data: true } }),
  ]);
  const extras = new Set(extrasDb.map((d) => chave(d.data)));
  const fech = new Map(meses.map((m) => [`${m.ano}-${m.mes}`, Number(m.faturado)]));
  const cacheDU = new Map<string, string[]>();
  const du = (a: number, m: number) => {
    const k = `${a}-${m}`;
    if (!cacheDU.has(k)) cacheDU.set(k, diasUteis(a, m, extras));
    return cacheDU.get(k)!;
  };

  const amostras: { p: number; f: number }[] = [];
  for (const foto of fotos) {
    const a = foto.data.getUTCFullYear(), m = foto.data.getUTCMonth() + 1;
    if (m === 12 || (a === ano && m === mes)) continue; // dezembro tem férias coletivas; mês atual ainda não fechou
    const total = fech.get(`${a}-${m}`);
    if (!total) continue;
    const dias = du(a, m), k = chave(foto.data);
    const decorridos = dias.filter((d) => d <= k).length;
    if (!dias.length || !decorridos) continue;
    amostras.push({ p: decorridos / dias.length, f: Number(foto.faturado) / total });
  }

  // Base: faturado por dia útil dessazonalizado, últimos 12 meses fechados antes do mês
  const alvo = ano * 12 + mes - 1;
  const ultimos = meses
    .filter((m) => m.mes !== 12 && m.ano * 12 + m.mes - 1 < alvo && m.ano * 12 + m.mes - 1 >= alvo - 13)
    .map((m) => Number(m.faturado) / du(m.ano, m.mes).length / SAZONAL[m.mes - 1]);
  const basePorDU = ultimos.length >= 3 ? ultimos.reduce((s, x) => s + x, 0) / ultimos.length : null;

  // Forecast manual mais recente do mês (fotos)
  const doMes = fotos.filter((f) => f.data.getUTCFullYear() === ano && f.data.getUTCMonth() + 1 === mes && f.forecast !== null);
  const ultimoManual = doMes.at(-1);
  return {
    curva: montarCurva(amostras), amostras: amostras.length, basePorDU,
    manual: ultimoManual ? { valor: Number(ultimoManual.forecast), data: ultimoManual.data } : null,
  };
}
