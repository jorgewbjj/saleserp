import {
  RE_CNPJ, RE_DATA, RE_VALOR, lerDataBR, lerValorBR, normalizarNome, somenteDigitos,
} from "./texto";

/**
 * Leitores de relatórios exportados em PDF pelo sistema de origem.
 * O PDF vira texto linha a linha; cada leitor reconhece as linhas que
 * parecem um registro e devolve o resto como "ignoradas" para conferência.
 * Quando tivermos PDFs reais, ajustamos as regras de cada tipo aqui.
 */

export interface LinhaFaturamento {
  data: string;          // AAAA-MM-DD
  numeroNota: string | null;
  cliente: string;
  vendedorCodigo: string | null;
  valor: number;
  original: string;
}

export interface LinhaProgramacao {
  data: string;
  cliente: string;
  vendedorCodigo: string | null;
  valor: number;
  original: string;
}

export interface LinhaCliente {
  cnpj: string | null;
  codigo: string | null;
  razaoSocial: string;
  cidade: string | null;
  uf: string | null;
  vendedorCodigo: string | null;
  original: string;
}

export interface Resultado<T> {
  linhas: T[];
  ignoradas: string[];
}

export interface Opcoes {
  /** Ano usado quando a data não traz ano (ex.: "15/set") */
  anoPadrao: number;
  /** Códigos de vendedor conhecidos (ex.: ["MAURO","GB"]) para reconhecer na linha */
  codigosVendedor: string[];
}

const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const CABECALHO = /^(total|subtotal|p[aá]gina|emiss[aã]o|relat[oó]rio|data\s+nota|cliente\s+valor)/i;

function linhasDe(texto: string) {
  return texto.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function acharVendedor(linha: string, codigos: string[]): { codigo: string | null; resto: string } {
  const norm = ` ${normalizarNome(linha)} `;
  // Prioriza códigos mais longos para "MAURO" não perder para "MA"
  for (const c of [...codigos].sort((a, b) => b.length - a.length)) {
    const nc = normalizarNome(c);
    if (norm.includes(` ${nc} `)) {
      const re = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      return { codigo: c, resto: linha.replace(re, " ") };
    }
  }
  return { codigo: null, resto: linha };
}

function limparNome(s: string) {
  return s.replace(/R\$/g, " ").replace(/[|;]/g, " ").replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();
}

/** Como limparNome, mas mantém " - " (separa cidade) */
function limparNomeCliente(s: string) {
  return s.replace(/[|;]/g, " ").replace(/\s+/g, " ").trim();
}

/** Uma linha de faturamento: tem data, valor com centavos e um nome de cliente. */
export function lerFaturamento(texto: string, op: Opcoes): Resultado<LinhaFaturamento> {
  const linhas: LinhaFaturamento[] = [];
  const ignoradas: string[] = [];
  for (const original of linhasDe(texto)) {
    const datas = [...original.matchAll(RE_DATA)];
    const valores = [...original.matchAll(RE_VALOR)];
    if (CABECALHO.test(original) || datas.length === 0 || valores.length === 0) {
      ignoradas.push(original);
      continue;
    }
    const [, d, m, a] = datas[0];
    const data = lerDataBR(d, m, a, op.anoPadrao);
    const valor = lerValorBR(valores[valores.length - 1][0]); // último valor = total da nota
    if (!data || valor === null) { ignoradas.push(original); continue; }

    let resto = original;
    for (const x of [...datas, ...valores]) resto = resto.replace(x[0], " ");
    const { codigo, resto: semVendedor } = acharVendedor(resto, op.codigosVendedor);
    // Número da nota = primeiro número inteiro isolado de 3 a 9 dígitos
    const nota = semVendedor.match(/\b\d{3,9}\b/);
    const cliente = limparNome(nota ? semVendedor.replace(nota[0], " ") : semVendedor).replace(/^\d+\s+/, "");
    if (!cliente) { ignoradas.push(original); continue; }
    linhas.push({ data, numeroNota: nota?.[0] ?? null, cliente, vendedorCodigo: codigo, valor, original });
  }
  return { linhas, ignoradas };
}

/** Programado: cliente, data prevista e valor (aceita "14.780" sem centavos, como na foto). */
export function lerProgramacao(texto: string, op: Opcoes): Resultado<LinhaProgramacao> {
  const linhas: LinhaProgramacao[] = [];
  const ignoradas: string[] = [];
  for (const original of linhasDe(texto)) {
    const datas = [...original.matchAll(RE_DATA)];
    if (CABECALHO.test(original) || datas.length === 0) { ignoradas.push(original); continue; }
    const [txtData, d, m, a] = datas[0];
    const data = lerDataBR(d, m, a, op.anoPadrao);
    const depois = original.slice(original.indexOf(txtData) + txtData.length);
    const candidato = (depois.match(RE_VALOR) ?? depois.match(/-?\d{1,3}(?:\.\d{3})+|\d+/))?.[0];
    const valor = candidato ? lerValorBR(candidato) : null;
    const antes = original.slice(0, original.indexOf(txtData));
    const { codigo, resto } = acharVendedor(antes + " " + depois.replace(candidato ?? "", " "), op.codigosVendedor);
    const cliente = limparNome(resto);
    if (!data || valor === null || !cliente) { ignoradas.push(original); continue; }
    linhas.push({ data, cliente, vendedorCodigo: codigo, valor, original });
  }
  return { linhas, ignoradas };
}

/** Clientes: linha com CNPJ (ou código no início) e razão social; cidade/UF opcionais no fim. */
export function lerClientes(texto: string, op: Opcoes): Resultado<LinhaCliente> {
  const linhas: LinhaCliente[] = [];
  const ignoradas: string[] = [];
  for (const original of linhasDe(texto)) {
    if (CABECALHO.test(original)) { ignoradas.push(original); continue; }
    const cnpjM = original.match(RE_CNPJ);
    let resto = cnpjM ? original.replace(cnpjM[0], " ") : original;
    const codM = resto.match(/^\s*(\d{1,8})\s+/);
    if (!cnpjM && !codM) { ignoradas.push(original); continue; }
    if (codM) resto = resto.slice(codM[0].length);
    const { codigo: vend, resto: r2 } = acharVendedor(resto, op.codigosVendedor);
    let nome = limparNomeCliente(r2);
    let uf: string | null = null;
    let cidade: string | null = null;
    const mUf = nome.match(/\s([A-Z]{2})$/);
    if (mUf && UFS.has(mUf[1])) {
      uf = mUf[1];
      nome = nome.slice(0, -3).trim();
      // Cidade vem depois de " - " (ex.: "MARISOL S/A - Jaraguá do Sul SC")
      const i = nome.lastIndexOf(" - ");
      if (i > 0) { cidade = nome.slice(i + 3).trim(); nome = nome.slice(0, i).trim(); }
    }
    const razaoSocial = nome;
    if (!razaoSocial) { ignoradas.push(original); continue; }
    linhas.push({
      cnpj: cnpjM ? somenteDigitos(cnpjM[0]) : null,
      codigo: codM ? codM[1] : null,
      razaoSocial, cidade, uf, vendedorCodigo: vend, original,
    });
  }
  return { linhas, ignoradas };
}
