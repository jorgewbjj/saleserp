/**
 * Regras do painel de meta (iguais à foto diária do faturamento):
 * - ATINGIDO = FATURADO / META. Programado NUNCA conta como atingido.
 * - TOTAL = FATURADO + PROGRAMADO, mostrado separado, só como visão.
 * - FORECAST = faturado até hoje projetado pelos dias úteis do mês.
 */
export interface EntradaPainel {
  meta: number;
  faturado: number;
  programado: number;
  diasUteisTotal: number;
  diasUteisDecorridos: number;
}

export interface Painel extends EntradaPainel {
  atingidoPct: number | null;
  total: number;
  totalPct: number | null;
  forecast: number | null;
  forecastPct: number | null;
  faltaParaMeta: number;
  necessarioPorDiaUtil: number | null;
}

const pct = (v: number, base: number) => (base > 0 ? v / base : null);

export function calcularPainel(e: EntradaPainel): Painel {
  const total = e.faturado + e.programado;
  const forecast =
    e.diasUteisDecorridos > 0 ? (e.faturado / e.diasUteisDecorridos) * e.diasUteisTotal : null;
  const falta = Math.max(0, e.meta - e.faturado);
  const restantes = e.diasUteisTotal - e.diasUteisDecorridos;
  return {
    ...e,
    atingidoPct: pct(e.faturado, e.meta),
    total,
    totalPct: pct(total, e.meta),
    forecast,
    forecastPct: forecast === null ? null : pct(forecast, e.meta),
    faltaParaMeta: falta,
    necessarioPorDiaUtil: restantes > 0 ? falta / restantes : null,
  };
}

export const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pctFmt = (v: number | null) =>
  v === null ? "—" : (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
