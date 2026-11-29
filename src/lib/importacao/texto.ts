/** Utilitários para ler números e datas no formato brasileiro em texto extraído de PDF. */

const MESES: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};

/** "1.234.567,89" -> 1234567.89 ; "14.780" (sem centavos, milhar) -> 14780 */
export function lerValorBR(s: string): number | null {
  const t = s.replace(/R\$\s*/i, "").trim();
  if (/^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(t) || /^-?\d+(,\d{1,2})?$/.test(t)) {
    return Number(t.replace(/\./g, "").replace(",", "."));
  }
  return null;
}

/** Valores monetários: exige centavos (",dd") para não confundir com códigos e números de nota. */
export const RE_VALOR = /(?:R\$\s*)?-?\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/g;
/** Data: 15/09/2022, 15/09/22, 15/set, 15/set/2022 */
export const RE_DATA = /\b(\d{1,2})\/(\d{1,2}|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?:\/(\d{2,4}))?\b/gi;
export const RE_CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/;

/** Converte a data encontrada; sem ano usa `anoPadrao`. Retorna ISO "AAAA-MM-DD" ou null. */
export function lerDataBR(dia: string, mesTxt: string, anoTxt: string | undefined, anoPadrao: number): string | null {
  const d = Number(dia);
  const m = /^\d+$/.test(mesTxt) ? Number(mesTxt) : MESES[mesTxt.toLowerCase()];
  let a = anoTxt ? Number(anoTxt) : anoPadrao;
  if (anoTxt && anoTxt.length === 2) a += 2000;
  if (!m || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}

export function normalizarNome(s: string) {
  return s
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

export function somenteDigitos(s: string) {
  return s.replace(/\D/g, "");
}
