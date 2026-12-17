/**
 * Calendário de dias úteis da empresa (regras passadas pelo Jorge):
 * - segunda a sexta, menos feriados nacionais;
 * - Carnaval (segunda e terça) e Corpus Christi também são folga;
 * - 20/11 (Consciência Negra) só é feriado a partir de 2026;
 * - férias coletivas de dezembro e outros dias ficam na tabela dia_nao_util.
 * Todas as datas são tratadas em UTC (só dia, sem hora).
 */

export function dataUTC(ano: number, mes: number, dia: number) {
  return new Date(Date.UTC(ano, mes - 1, dia));
}

export function chave(d: Date) {
  return d.toISOString().slice(0, 10);
}

function somarDias(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return dataUTC(ano, mes, dia);
}

export function feriadosNacionais(ano: number): Map<string, string> {
  const p = pascoa(ano);
  const lista: [Date, string][] = [
    [dataUTC(ano, 1, 1), "Confraternização Universal"],
    [somarDias(p, -48), "Carnaval (segunda)"],
    [somarDias(p, -47), "Carnaval (terça)"],
    [somarDias(p, -2), "Sexta-feira Santa"],
    [dataUTC(ano, 4, 21), "Tiradentes"],
    [dataUTC(ano, 5, 1), "Dia do Trabalho"],
    [somarDias(p, 60), "Corpus Christi"],
    [dataUTC(ano, 9, 7), "Independência"],
    [dataUTC(ano, 10, 12), "Nossa Senhora Aparecida"],
    [dataUTC(ano, 11, 2), "Finados"],
    [dataUTC(ano, 11, 15), "Proclamação da República"],
    [dataUTC(ano, 12, 25), "Natal"],
  ];
  if (ano >= 2026) lista.push([dataUTC(ano, 11, 20), "Consciência Negra"]);
  return new Map(lista.map(([d, n]) => [chave(d), n]));
}

export function ehDiaUtil(d: Date, extras: Set<string> = new Set()): boolean {
  const dow = d.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  const k = chave(d);
  if (extras.has(k)) return false;
  return !feriadosNacionais(d.getUTCFullYear()).has(k);
}

/** Dias úteis do mês inteiro e quantos já passaram até `ate` (inclusive). */
export function diasUteisDoMes(ano: number, mes: number, ate: Date, extras: Set<string> = new Set()) {
  let total = 0, decorridos = 0;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  for (let dia = 1; dia <= ultimo; dia++) {
    const d = dataUTC(ano, mes, dia);
    if (!ehDiaUtil(d, extras)) continue;
    total++;
    if (d.getTime() <= ate.getTime()) decorridos++;
  }
  return { total, decorridos };
}

/**
 * Dia útil que marca 3/4 dos dias úteis do mês (arredonda para cima). Ex.: 20 dias úteis → 15º dia útil.
 * Usado no aviso mensal de ritmo de compra (pedido do Jorge 2026-12-17).
 */
export function diaTresQuartos(ano: number, mes: number, extras: Set<string> = new Set()): Date | null {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const uteis: Date[] = [];
  for (let dia = 1; dia <= ultimo; dia++) { const d = dataUTC(ano, mes, dia); if (ehDiaUtil(d, extras)) uteis.push(d); }
  if (!uteis.length) return null;
  return uteis[Math.ceil(uteis.length * 3 / 4) - 1];
}
