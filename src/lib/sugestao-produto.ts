/**
 * Regras da sugestão de nome de produto ao digitar (componente SugestaoProduto, montado no layout).
 * Funções puras para dar para testar sem navegador.
 */

/** Minúsculas e sem acento. */
export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export interface IndiceProdutos { nomes: string[]; norm: string[]; palavras: string[][] }

export function indexar(nomes: string[]): IndiceProdutos {
  const norm = nomes.map((n) => semAcento(n).replace(/\s+/g, " ").trim());
  return { nomes, norm, palavras: norm.map((n) => n.split(" ")) };
}

export interface Trecho { inicio: number; fim: number; texto: string }

/** Mínimo de letras digitadas antes de sugerir (evita "de", "com"…). */
export const MIN_LETRAS = 3;

/**
 * Pega as últimas palavras antes do cursor (até `max`), da mais longa para a mais curta.
 * Ex.: "pedido de hanierc|" → ["pedido de hanierc", "de hanierc", "hanierc"].
 * Só vale se o cursor está no fim de uma palavra (não no meio dela).
 */
export function trechosAntesDoCursor(valor: string, cursor: number, max = 4): Trecho[] {
  const depois = valor.slice(cursor, cursor + 1);
  if (depois && /[\p{L}\p{N}]/u.test(depois)) return [];
  const antes = valor.slice(0, cursor);
  // Palavras: letras, números e os sinais que aparecem em nome de produto (HANIERCRON RED 3BS, ECO-150, 2.0)
  const re = /[\p{L}\p{N}][\p{L}\p{N}.\-/%+]*/gu;
  const pos: { i: number; f: number }[] = [];
  for (const m of antes.matchAll(re)) pos.push({ i: m.index!, f: m.index! + m[0].length });
  if (!pos.length || pos[pos.length - 1].f !== cursor) return [];
  const saida: Trecho[] = [];
  for (let k = Math.min(max, pos.length); k >= 1; k--) {
    const ini = pos[pos.length - k].i;
    const trecho = antes.slice(ini, cursor);
    // Não junta palavras através de quebra de linha ou pontuação de frase
    if (/[\n,;:!?()]/.test(trecho)) continue;
    saida.push({ inicio: ini, fim: cursor, texto: trecho });
  }
  return saida;
}

export interface Sugestao { trecho: Trecho; nomes: string[] }

/**
 * Procura produtos que combinam com o que está sendo digitado.
 * Tenta primeiro o trecho mais longo (várias palavras), depois só a última palavra.
 * - nome do produto começa com o trecho → primeiro;
 * - uma palavra do meio do nome começa com o trecho (só para trecho de 4+ letras) → depois.
 * Nada é sugerido se o trecho já é o nome completo de um produto.
 */
export function sugerir(indice: IndiceProdutos, valor: string, cursor: number, max = 6): Sugestao | null {
  for (const t of trechosAntesDoCursor(valor, cursor)) {
    const q = semAcento(t.texto).replace(/\s+/g, " ").trim();
    const letras = q.replace(/[^\p{L}\p{N}]/gu, "").length;
    if (letras < MIN_LETRAS) continue;
    if (indice.norm.includes(q)) return null;
    const qPal = q.split(" ");
    const inicio: number[] = [];
    const meio: number[] = [];
    for (let i = 0; i < indice.norm.length; i++) {
      if (indice.norm[i].startsWith(q)) { inicio.push(i); continue; }
      if (letras < 4) continue;
      const p = indice.palavras[i];
      for (let j = 1; j + qPal.length <= p.length; j++) {
        if (p.slice(j, j + qPal.length).join(" ").startsWith(q)) { meio.push(i); break; }
      }
    }
    if (!inicio.length && !meio.length) continue;
    const ordem = (a: number, b: number) => indice.norm[a].length - indice.norm[b].length || indice.norm[a].localeCompare(indice.norm[b]);
    const nomes = [...inicio.sort(ordem), ...meio.sort(ordem)].slice(0, max).map((i) => indice.nomes[i]);
    return { trecho: t, nomes };
  }
  return null;
}

/** Texto final depois de escolher a sugestão: troca o trecho pelo nome e deixa um espaço depois. */
export function aplicar(valor: string, t: Trecho, nome: string): { valor: string; cursor: number } {
  const resto = valor.slice(t.fim);
  const espaco = resto.startsWith(" ") ? "" : " ";
  const novo = valor.slice(0, t.inicio) + nome + espaco + resto;
  return { valor: novo, cursor: t.inicio + nome.length + 1 };
}
