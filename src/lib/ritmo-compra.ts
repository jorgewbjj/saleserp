/**
 * Ritmo de compra de cada par cliente × produto (pedido do Jorge 2026-12-17).
 * Nem todo produto é comprado todo mês: há quem compre de 2 em 2, de 3 em 3 meses ou só numa época do ano.
 * O ritmo sai do próprio histórico do par (meses com compra, até 36 meses para trás):
 *  - ciclo: intervalo típico entre compras (mediana dos últimos intervalos), de 1 a 6 meses, se for regular;
 *  - sazonal: compra só numa janela de até 4 meses do ano, em pelo menos 2 anos diferentes;
 *  - sem ritmo (null): menos de 3 compras, intervalos sem padrão ou compras em rajadas. Não gera alerta.
 * Os meses são índices (ano * 12 + mês - 1), como em produtos.ts.
 */

export const JANELA_RITMO = 36;
/** Mínimo de compras para dizer que há um ritmo. */
const MIN_COMPRAS = 3;
/** Quantos intervalos recentes entram na mediana (o comportamento de agora pesa mais que o de 3 anos atrás). */
const ULTIMOS_INTERVALOS = 8;
const MAX_CICLO = 6;
const MAX_JANELA_SAZONAL = 4;

export type Ritmo =
  | { tipo: "ciclo"; ciclo: number }
  /** `meses`: meses do ano (1–12) da janela, em ordem a partir do primeiro (ex.: [11, 12, 1]). */
  | { tipo: "sazonal"; meses: number[] };

export type EstadoRitmo =
  /** Dentro do ritmo. */
  | "em_dia"
  /** Passou do mês esperado sem comprar. */
  | "atrasado"
  /** Sazonal: a época começa no mês que vem (ou começou agora) e ainda não comprou. */
  | "epoca_chegando"
  /** Parado há muito tempo (mais de 12 meses e mais de 4 ciclos): cliente provavelmente perdido para o item. */
  | "perdido"
  /** O vendedor pediu para não avisar mais (ex.: cliente deixou de usar). */
  | "sem_aviso";

export interface SituacaoRitmo {
  ritmo: Ritmo;
  estado: EstadoRitmo;
  ultimaCompra: number;
  /** Mês em que a próxima compra era esperada (sazonal: início da época atual ou da próxima). */
  esperado: number;
  /** Meses completos sem compra depois da última (só meses com dados importados). */
  semCompra: number;
  /** Compras (meses com compra) dentro da janela. */
  compras: number;
}

const mesDoAno = (i: number) => (i % 12) + 1;

function mediana(v: number[]) {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}

/** Janela sazonal: menor sequência de até 4 meses do ano (pode virar o ano) que contém todas as compras. */
function janelaSazonal(compras: number[]): number[] | null {
  const doAno = new Set(compras.map(mesDoAno));
  if (doAno.size > MAX_JANELA_SAZONAL) return null;
  for (let tam = doAno.size; tam <= MAX_JANELA_SAZONAL; tam++) {
    for (let ini = 1; ini <= 12; ini++) {
      const meses = Array.from({ length: tam }, (_, k) => ((ini - 1 + k) % 12) + 1);
      if ([...doAno].every((m) => meses.includes(m))) return meses;
    }
  }
  return null;
}

/**
 * Descobre o ritmo a partir dos meses com compra (em ordem crescente).
 * Sazonal só quando as compras caem numa janela de até 4 meses e aparecem em pelo menos 2 épocas distintas
 * (separadas por 9 meses ou mais).
 */
export function detectarRitmo(compras: number[]): Ritmo | null {
  if (compras.length < MIN_COMPRAS) return null;
  const meses = janelaSazonal(compras);
  if (meses) {
    let epocas = 1;
    for (let k = 1; k < compras.length; k++) if (compras[k] - compras[k - 1] >= 9) epocas++;
    if (epocas >= 2) return { tipo: "sazonal", meses };
  }
  const intervalos = compras.slice(1).map((m, k) => m - compras[k]).slice(-ULTIMOS_INTERVALOS);
  const ciclo = mediana(intervalos);
  if (ciclo > MAX_CICLO) return null;
  // Regular: pelo menos 60% dos intervalos perto do ciclo (±1 mês)
  const perto = intervalos.filter((g) => Math.abs(g - ciclo) <= 1).length;
  if (perto / intervalos.length < 0.6) return null;
  // E comprou em pelo menos metade das vezes que o ciclo previa (evita quem compra em rajadas e some meses)
  const recentes = compras.slice(-(ULTIMOS_INTERVALOS + 1));
  const previstas = (recentes.at(-1)! - recentes[0]) / ciclo + 1;
  if (recentes.length / previstas < 0.5) return null;
  return { tipo: "ciclo", ciclo };
}

/**
 * Situação do par no mês de referência `ref`.
 * `refCompleto` = false quando `ref` é o mês em andamento: ele não conta como mês sem compra
 * (uma compra nele conta, claro). `disponiveis`: meses com dados importados (os outros são pulados).
 */
export function situacaoRitmo(
  todasCompras: number[], disponiveis: Set<number>, ref: number, refCompleto: boolean,
  /** Ritmo informado pelo vendedor: vale no lugar do detectado. */
  fixo?: Ritmo | null,
): SituacaoRitmo | null {
  const compras = todasCompras.filter((m) => m <= ref && m > ref - JANELA_RITMO).sort((a, b) => a - b);
  if (!compras.length) return null;
  const ritmo = fixo ?? detectarRitmo(compras);
  if (!ritmo) return null;
  const ultimaCompra = compras.at(-1)!;
  const fim = refCompleto ? ref : ref - 1;
  let semCompra = 0;
  for (let m = ultimaCompra + 1; m <= fim; m++) if (disponiveis.has(m)) semCompra++;
  const base = { ritmo, ultimaCompra, semCompra, compras: compras.length };

  if (ritmo.tipo === "ciclo") {
    const esperado = ultimaCompra + ritmo.ciclo;
    const estado: EstadoRitmo =
      semCompra > Math.max(12, 4 * ritmo.ciclo) ? "perdido" : semCompra >= ritmo.ciclo ? "atrasado" : "em_dia";
    return { ...base, esperado, estado };
  }

  // Sazonal: onde o mês de referência está em relação à época
  const ini = ritmo.meses[0];
  const pos = ritmo.meses.indexOf(mesDoAno(ref));
  const proximoAno = (mesDoAno(ref) % 12) + 1 === ini;
  if (pos >= 0) {
    const inicioEpoca = ref - pos;
    const comprouNaEpoca = ultimaCompra >= inicioEpoca;
    if (comprouNaEpoca) return { ...base, esperado: inicioEpoca, estado: "em_dia" };
    // Já passou pelo menos um mês inteiro da época sem compra
    const mesesPassados = refCompleto ? pos + 1 : pos;
    return { ...base, esperado: inicioEpoca, estado: mesesPassados >= 1 ? "atrasado" : "epoca_chegando" };
  }
  if (proximoAno) return { ...base, esperado: ref + 1, estado: "epoca_chegando" };
  // Fora da época: próxima época começa no próximo mês `ini`
  const esperado = ref + (((ini - mesDoAno(ref)) % 12) + 12) % 12;
  return { ...base, esperado, estado: "em_dia" };
}

const NOMES = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Texto curto do ritmo: "todo mês", "a cada 2 meses", "sazonal: mar–mai". */
export function textoRitmo(r: Ritmo) {
  if (r.tipo === "sazonal") {
    return `sazonal: ${r.meses.length === 1 ? NOMES[r.meses[0]] : `${NOMES[r.meses[0]]}–${NOMES[r.meses.at(-1)!]}`}`;
  }
  return r.ciclo === 1 ? "todo mês" : `a cada ${r.ciclo} meses`;
}

// ---------- Ritmo informado pelo vendedor ----------

/** O que o vendedor disse sobre um item: confirmar o sugerido, um ritmo novo, ou parar de avisar. */
export type RespostaRitmo = { tipo: "confirma" } | { tipo: "ritmo"; ritmo: Ritmo } | { tipo: "sem_aviso" };

const MES_NOME: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};
const NUM_PALAVRA: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };

const normalizar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Meses do ano a partir de "mar a mai", "março–maio", "nov-jan", "dezembro". */
export function lerMesesSazonal(t: string): number[] | null {
  const achados = [...normalizar(t).matchAll(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*/g)].map((m) => MES_NOME[m[1]]);
  if (!achados.length) return null;
  const ini = achados[0], fim = achados.length > 1 ? achados.at(-1)! : ini;
  const tam = ((fim - ini + 12) % 12) + 1;
  if (tam > 6) return null;
  return Array.from({ length: tam }, (_, k) => ((ini - 1 + k) % 12) + 1);
}

/** Lê a resposta de um item, sem IA: "ok", "a cada 3 meses", "bimestral", "sazonal mar a mai", "parou de usar". */
export function lerRespostaRitmo(texto: string): RespostaRitmo | null {
  const t = normalizar(texto).trim();
  if (!t) return null;
  if (/nao (avis|compra mais|usa mais)|parou de (usar|comprar)|perdemos|perdeu|trocou de fornecedor|nao vai (mais )?comprar|descontinu/.test(t)) return { tipo: "sem_aviso" };
  if (/sazonal|epoca|safra|so (compra )?(em|no|de)/.test(t)) {
    const meses = lerMesesSazonal(t);
    if (meses) return { tipo: "ritmo", ritmo: { tipo: "sazonal", meses } };
  }
  if (/todo mes|mensal|todos os meses|1 em 1/.test(t)) return { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 1 } };
  if (/bimestral/.test(t)) return { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 2 } };
  if (/trimestral/.test(t)) return { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 3 } };
  if (/semestral/.test(t)) return { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: 6 } };
  const m = /(?:cada|de)\s+(\d+|um|uma|dois|duas|tres|quatro|cinco|seis)\s+(?:em\s+\S+|mes|meses)|(\d+)\s*(?:em|x)\s*\d+\s*mes|(\d+)\s+meses/.exec(t);
  if (m) {
    const v = m[1] ?? m[2] ?? m[3];
    const n = NUM_PALAVRA[v] ?? Number(v);
    if (n >= 1 && n <= 12) return { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: n } };
  }
  if (/^(ok|sim|certo|isso|correto|confirmo|concordo|esta certo|ta certo|exato|isso mesmo|beleza|blz|👍)\b/.test(t)) return { tipo: "confirma" };
  return null;
}
