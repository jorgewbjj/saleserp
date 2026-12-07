/**
 * Busca aproximada de clientes e produtos pelo que a pessoa escreveu ou falou
 * ("ts 1079 lf conc", "karsten"): ignora acentos, maiúsculas, espaços e pontuação.
 */
import { normalizar } from "./formato";

const compacto = (s: string) => normalizar(s).replace(/[^a-z0-9]/g, "");
// "S/A" e "S.A." viram "sa"; letras soltas são descartadas
const tokens = (s: string) => normalizar(s).replace(/\bs\s*[/.]\s*a\b\.?/g, " sa ").split(/[^a-z0-9]+/).filter((t) => t.length > 1 || /\d/.test(t));
const IGNORAR = new Set(["o", "a", "os", "as", "de", "da", "do", "das", "dos", "produto", "cliente", "empresa", "e", "sa", "ltda"]);

/** Nota de 0 a 100: 100 = texto igual; 90 = contém tudo junto; 80 = tem todas as palavras; menos = parte das palavras. */
export function notaBusca(consulta: string, ...campos: (string | null | undefined)[]): number {
  const alvo = campos.filter(Boolean).join(" ");
  if (!alvo) return 0;
  const q = compacto(consulta.replace(/\b(s\s*[/.]\s*a\.?|ltda\.?|me|eireli)\s*$/i, ""));
  if (!q) return 0;
  const a = compacto(alvo);
  for (const c of campos) if (c && compacto(c) === q) return 100;
  if (a.includes(q)) return 90;
  const ts = tokens(consulta).filter((t) => !IGNORAR.has(t));
  if (!ts.length) return 0;
  const achou = ts.filter((t) => a.includes(t)).length;
  if (achou === ts.length) return 80;
  const fracao = achou / ts.length;
  return fracao >= 0.6 ? Math.round(70 * fracao) : 0;
}

/** Melhores itens: só os da nota mais alta (até `max`). */
export function melhores<T>(itens: T[], nota: (x: T) => number, max = 10): { item: T; nota: number }[] {
  const comNota = itens.map((item) => ({ item, nota: nota(item) })).filter((x) => x.nota > 0).sort((x, y) => y.nota - x.nota);
  if (!comNota.length) return [];
  const topo = comNota[0].nota;
  return comNota.filter((x) => x.nota === topo).slice(0, max);
}
