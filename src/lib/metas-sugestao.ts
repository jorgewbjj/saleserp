import { ehDiaUtil } from "./dias-uteis";

/**
 * Sugestão de metas do ano pelo ritmo do ano anterior (método pedido pelo Jorge):
 *   meta do mês = faturado do mês no ano anterior ÷ dias úteis desse mês no ano anterior
 *                 × dias úteis do mesmo mês no ano da meta × (1 + crescimento).
 * Mantém o faturado por dia útil de cada mês; só o calendário muda, mais o crescimento.
 */

export type FonteBase = "relatorio" | "fotos" | "forecast" | null;

export interface MesBase { faturado: number | null; fonte: FonteBase }

export interface LinhaSugestao {
  mes: number;
  faturadoBase: number | null;
  fonte: FonteBase;
  duBase: number;
  duAlvo: number;
  /** Faturado por dia útil no ano base. */
  porDU: number | null;
  /** Sem crescimento: porDU × dias úteis do ano da meta. */
  semCrescimento: number | null;
}

/** Arredonda a meta para o milhar mais próximo (como as metas das fotos). */
export const arredondarMeta = (v: number) => Math.round(v / 1000) * 1000;

export function aplicarCrescimento(semCrescimento: number | null, crescimentoPct: number) {
  return semCrescimento === null ? null : arredondarMeta(semCrescimento * (1 + crescimentoPct / 100));
}

export function linhasSugestao(base: MesBase[], duBase: number[], duAlvo: number[]): LinhaSugestao[] {
  return base.map((b, i) => {
    const porDU = b.faturado !== null && b.faturado > 0 && duBase[i] > 0 ? b.faturado / duBase[i] : null;
    return {
      mes: i + 1, faturadoBase: b.faturado, fonte: b.fonte, duBase: duBase[i], duAlvo: duAlvo[i], porDU,
      semCrescimento: porDU === null ? null : porDU * duAlvo[i],
    };
  });
}

/**
 * Dias úteis de cada mês do ano. Dias não úteis cadastrados (férias coletivas etc.) valem para o ano deles;
 * num mês do ano sem nenhum cadastrado, repete os do mesmo mês do ano anterior que caírem em dia útil
 * (ex.: férias coletivas de dezembro a partir do dia 17 ainda não lançadas para o ano que vem).
 */
export function diasUteisPorMes(ano: number, extras: Set<string>): number[] {
  const r: number[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const pref = `${ano}-${String(mes).padStart(2, "0")}-`;
    const prefAnt = `${ano - 1}-${String(mes).padStart(2, "0")}-`;
    let doMes = [...extras].filter((k) => k.startsWith(pref));
    if (!doMes.length) doMes = [...extras].filter((k) => k.startsWith(prefAnt)).map((k) => pref + k.slice(8));
    const ext = new Set(doMes);
    const fim = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    let n = 0;
    for (let d = 1; d <= fim; d++) {
      const dt = new Date(Date.UTC(ano, mes - 1, d));
      if (ehDiaUtil(dt, ext)) n++;
    }
    r.push(n);
  }
  return r;
}


