import { diaMesDeSerial, lerXlsx, type Aba, type ValorCelula } from "../xlsx-ler";
import { normalizarNome } from "./texto";

/** Lista de aniversários em Excel: colunas Empresa/Cliente, Contato/Colaborador e Data/Aniversário. */

export interface PessoaPlanilha { nome: string; dia: number; mes: number }
/** Uma empresa da planilha com as pessoas dela. */
export interface GrupoPlanilha {
  chave: string; empresa: string; pessoas: PessoaPlanilha[];
  /** normal | ex (ex-funcionário, aposentado...) | sem (sem empresa) | interna (a própria empresa) */
  tipo: "normal" | "ex" | "sem" | "interna";
}
export interface PlanilhaAniversarios { aba: string; grupos: GrupoPlanilha[]; semData: number }

export class ErroAniversarios extends Error {}

const CAB_EMPRESA = new Set(["EMPRESA", "CLIENTE"]);
const CAB_NOME = new Set(["CONTATO", "COLABORADOR", "NOME"]);
const CAB_DATA = new Set(["DATA", "ANIVERSARIO", "DATA DE ANIVERSARIO", "NASCIMENTO", "DATA DE NASCIMENTO"]);
const SEM_EMPRESA = new Set(["APOSENTADO", "APOSENTADA", "DESEMPREGADO", "DESEMPREGADA", "CONSULTOR TEXTIL"]);
/** Nome da própria empresa (equipe interna) na planilha. */
const INTERNA = /^HANIER\b/;

const texto = (v: ValorCelula) => (v === null ? "" : String(v)).replace(/ /g, " ").replace(/\s+/g, " ").trim();

function diaMes(v: ValorCelula): { dia: number; mes: number } | null {
  if (typeof v === "number") return diaMesDeSerial(v);
  const m = texto(v).match(/^(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?$/);
  if (!m) return null;
  const dia = Number(m[1]), mes = Number(m[2]);
  const d = new Date(Date.UTC(2000, mes - 1, dia));
  return mes >= 1 && mes <= 12 && d.getUTCDate() === dia ? { dia, mes } : null;
}

const MINUSC = new Set(["de", "da", "do", "das", "dos", "e"]);
/** "TITO HOBOLT" → "Tito Hobolt"; nomes já com minúsculas ficam como estão. */
export function nomeProprio(s: string) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/[\p{L}\d]+/gu, (w, i: number) => (i > 0 && MINUSC.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
}

export function tipoEmpresa(empresa: string): GrupoPlanilha["tipo"] {
  const n = normalizarNome(empresa);
  if (!n) return "sem";
  if (/^EX\b/.test(n) || /\bEX$/.test(n) || SEM_EMPRESA.has(n)) return "ex";
  if (INTERNA.test(n)) return "interna";
  return "normal";
}

function lerAba(aba: Aba) {
  for (let h = 0; h < Math.min(6, aba.linhas.length); h++) {
    const cab = aba.linhas[h].map((c) => normalizarNome(texto(c)));
    const ie = cab.findIndex((c) => CAB_EMPRESA.has(c)), inome = cab.findIndex((c) => CAB_NOME.has(c)), id = cab.findIndex((c) => CAB_DATA.has(c));
    if (ie < 0 || inome < 0 || id < 0) continue;
    const linhas = aba.linhas.slice(h + 1).map((l) => ({ empresa: texto(l[ie] ?? null), nome: texto(l[inome] ?? null), data: diaMes(l[id] ?? null) }));
    return linhas.filter((l) => l.nome);
  }
  return null;
}

export function lerPlanilhaAniversarios(buf: Buffer): PlanilhaAniversarios {
  const abas = lerXlsx(buf).filter((a) => !a.oculta).map((a) => ({ aba: a.nome, linhas: lerAba(a) }))
    .filter((a): a is { aba: string; linhas: NonNullable<ReturnType<typeof lerAba>> } => !!a.linhas);
  if (!abas.length) throw new ErroAniversarios("Não achei as colunas Empresa, Contato e Data na planilha.");
  // Várias abas: usa a que tem mais pessoas com data
  const comData = (a: (typeof abas)[number]) => a.linhas.filter((l) => l.data).length;
  const melhor = abas.reduce((a, b) => (comData(b) > comData(a) ? b : a));
  const grupos = new Map<string, GrupoPlanilha>();
  const vistos = new Set<string>();
  for (const l of melhor.linhas) {
    if (!l.data) continue;
    const chave = normalizarNome(l.empresa);
    const ehEmpresa = /^ANIVERSARIO DA EMPRESA/.test(normalizarNome(l.nome));
    const tipo = tipoEmpresa(l.empresa);
    // Ex-funcionário entra sem empresa: a informação vai no nome, ex.: "Fulano (EX-MALWEE)"
    const nome = ehEmpresa ? "Aniversário da empresa" : nomeProprio(l.nome) + (tipo === "ex" ? ` (${l.empresa.toUpperCase()})` : "");
    const k = `${chave}|${normalizarNome(nome)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    let g = grupos.get(chave);
    if (!g) grupos.set(chave, (g = { chave, empresa: l.empresa, pessoas: [], tipo }));
    g.pessoas.push({ nome, ...l.data });
  }
  return { aba: melhor.aba, grupos: [...grupos.values()], semData: melhor.linhas.filter((l) => !l.data).length };
}

// Palavras que não ajudam a identificar a empresa
const GENERICAS = new Set(["LTDA", "S", "A", "SA", "ME", "EPP", "EIRELI", "CIA", "IND", "INDUSTRIA", "COM", "COMERCIO", "TEXTIL", "TEXTEIS",
  "MALHAS", "MALHARIA", "CONFECCOES", "BENEFICIAMENTO", "DE", "DO", "DA", "DOS", "DAS", "E", "IMPORT", "EXP", "IMPORTACAO", "EXPORTACAO"]);
const nucleo = (s: string) => normalizarNome(s).split(" ").filter((w) => w && !GENERICAS.has(w)).join(" ");

export interface ClienteBusca { id: string; razaoSocial: string; nomeFantasia: string | null; nomeCurto?: string | null }
export type Sugestao =
  | { tipo: "exato" | "provavel"; cliente: ClienteBusca }
  | { tipo: "duvida"; opcoes: ClienteBusca[] }
  | { tipo: "nenhum" };

/** Acha a empresa cadastrada que corresponde ao nome da planilha. */
export function sugerirCliente(empresa: string, clientes: ClienteBusca[]): Sugestao {
  const alvo = normalizarNome(empresa);
  if (!alvo) return { tipo: "nenhum" };
  const nomes = (c: ClienteBusca) => [c.razaoSocial, c.nomeFantasia, c.nomeCurto].filter((x): x is string => !!x);
  const exatos = clientes.filter((c) => nomes(c).some((n) => normalizarNome(n) === alvo));
  if (exatos.length) return { tipo: "exato", cliente: exatos[0] };
  const nAlvo = nucleo(empresa) || alvo;
  const parecidos = clientes.filter((c) => nomes(c).some((n) => {
    const nn = normalizarNome(n), nc = nucleo(n);
    return nc === nAlvo || nn.startsWith(`${alvo} `) || (nc && nc.startsWith(`${nAlvo} `));
  }));
  if (parecidos.length === 1) return { tipo: "provavel", cliente: parecidos[0] };
  if (parecidos.length > 1) return { tipo: "duvida", opcoes: parecidos.slice(0, 8) };
  return { tipo: "nenhum" };
}
