/** Datas "só dia" em UTC, com o "hoje" calculado no fuso de São Paulo. */

export function hojeBR(agora = new Date()) {
  const [a, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

export function somarDias(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}

/** Segunda-feira da semana da data (fim de semana conta como a semana seguinte). */
export function segundaDaSemana(d: Date) {
  const dow = d.getUTCDay(); // 0 dom ... 6 sáb
  if (dow === 6) return somarDias(d, 2);
  if (dow === 0) return somarDias(d, 1);
  return somarDias(d, 1 - dow);
}

export function lerDataISO(s: string | undefined | null): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const ddmm = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
export const DIAS_SEMANA = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"];
