import { inflateRawSync } from "node:zlib";

/**
 * Leitor mínimo de planilha Excel (.xlsx) sem dependências: devolve as abas com os valores das células
 * (texto ou número; datas vêm como número de série do Excel).
 */

export type ValorCelula = string | number | null;
export interface Aba { nome: string; oculta: boolean; linhas: ValorCelula[][] }

export class ErroXlsx extends Error {}

/** Lê os arquivos do ZIP pelo diretório central (aceita "stored" e "deflate"). */
function lerZip(buf: Buffer): Map<string, Buffer> {
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new ErroXlsx("O arquivo não é uma planilha Excel (.xlsx).");
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const arquivos = new Map<string, Buffer>();
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new ErroXlsx("Planilha corrompida.");
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const lNome = buf.readUInt16LE(p + 28), lExtra = buf.readUInt16LE(p + 30), lCom = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString("utf8", p + 46, p + 46 + lNome);
    p += 46 + lNome + lExtra + lCom;
    if (buf.readUInt32LE(local) !== 0x04034b50) continue;
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(ini, ini + tam);
    if (metodo === 0) arquivos.set(nome, dados);
    else if (metodo === 8) arquivos.set(nome, inflateRawSync(dados));
  }
  return arquivos;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const desc = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()]);
/** Junta o texto de todos os <t> (texto com formatação vem em vários pedaços). */
const textos = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => desc(m[1])).join("");
const attr = (tag: string, nome: string) => tag.match(new RegExp(`\\s${nome}="([^"]*)"`))?.[1];

/** Coluna "AB12" → índice 27. */
const coluna = (ref: string) => {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

export function lerXlsx(buf: Buffer): Aba[] {
  const z = lerZip(buf);
  const txt = (n: string) => z.get(n)?.toString("utf8");
  const wb = txt("xl/workbook.xml");
  if (!wb) throw new ErroXlsx("O arquivo não é uma planilha Excel (.xlsx).");
  const rels = new Map([...(txt("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)]
    .map((m) => [attr(m[0], "Id")!, attr(m[0], "Target")!]));
  const compartilhadas = [...(txt("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]));

  return [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const alvo = rels.get(attr(m[0], "r:id") ?? "") ?? "";
    const caminho = alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo}`;
    const xml = txt(caminho) ?? "";
    const linhas: ValorCelula[][] = [];
    for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const linha: ValorCelula[] = [];
      for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1], "r"), tipo = attr(c[1], "t"), corpo = c[2] ?? "";
        const v = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let valor: ValorCelula = null;
        if (tipo === "s") valor = v === undefined ? null : compartilhadas[Number(v)] ?? null;
        else if (tipo === "inlineStr") valor = textos(corpo);
        else if (tipo === "str" || tipo === "e") valor = v === undefined ? null : desc(v);
        else if (tipo === "b") valor = v === "1" ? "VERDADEIRO" : "FALSO";
        else if (v !== undefined && v !== "") valor = Number(v);
        linha[ref ? coluna(ref) : linha.length] = valor;
      }
      const num = Number(attr(r[1], "r"));
      linhas[Number.isFinite(num) && num > 0 ? num - 1 : linhas.length] = Array.from(linha, (x) => x ?? null);
    }
    return { nome: desc(attr(m[0], "name") ?? ""), oculta: (attr(m[0], "state") ?? "visible") !== "visible", linhas: Array.from(linhas, (x) => x ?? []) };
  });
}

/** Número de série do Excel → dia e mês (o ano é ignorado). */
export function diaMesDeSerial(n: number): { dia: number; mes: number } | null {
  if (!Number.isFinite(n) || n < 1 || n > 2_958_465) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000);
  return { dia: d.getUTCDate(), mes: d.getUTCMonth() + 1 };
}
