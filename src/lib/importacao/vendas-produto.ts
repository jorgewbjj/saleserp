import type { ItemPos, LinhaPos } from "./pdf";

/**
 * Leitor do "RELATÓRIO DE VENDAS POR PRODUTO" (relatório diário do sistema de origem).
 *
 * Estrutura de cada página:
 *   cabeçalho (período, base, dólar, representante) + linha de colunas (CLIENTE, meses, TOTAL, PREÇO ATUAL, MLR...)
 *   cliente:  "00951 AJ BENEFICIAMENTO TÊXTIL LTDA   PRAZO: 45 55 65 75 (60)"
 *   produto:  nome + valor R$ por mês + total + preço atual + MLR + preço mínimo + preço ideal + frete
 *             linha seguinte: quantidade por mês + total + data + número fixo do cliente
 *   TOTAL do cliente (R$ por mês + total + MLR) e linha de quantidades
 * No fim vem um resumo só com os totais por cliente e o TOTAL geral.
 *
 * As colunas são identificadas pela posição horizontal do texto, porque meses sem venda ficam em branco.
 */

const MESES: Record<string, number> = {
  JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12,
};

export interface MesRelatorio { ano: number; mes: number; rotulo: string }

/** valor = preço total. Quando o relatório traz dois preços ("9,730 + 4,170"), valor é a soma e extra é a segunda parcela. */
export interface Preco { valor: number; extra: number | null }

export interface ProdutoRelatorio {
  produto: string;
  inativo: boolean;
  valores: (number | null)[];
  quantidades: (number | null)[];
  total: number;
  quantidadeTotal: number;
  precoAtual: Preco | null;
  mlr: number | null;
  precoMinimo: Preco | null;
  precoIdeal: Preco | null;
  frete: number | null;
  /** Data impressa abaixo do preço (AAAA-MM-DD) */
  dataRef: string | null;
}

export interface ClienteRelatorio {
  codigo: string;
  nome: string;
  prazo: string | null;
  prazoMedio: number | null;
  /** Número fixo por cliente na última coluna */
  indice: number | null;
  produtos: ProdutoRelatorio[];
  totalValores: (number | null)[];
  totalQuantidades: (number | null)[];
  total: number;
  quantidadeTotal: number;
  mlr: number | null;
}

export interface RelatorioVendas {
  titulo: string;
  periodoInicio: string | null;
  periodoFim: string | null;
  base: string | null;
  geradoEm: string | null;
  dolar: number | null;
  representante: string | null;
  /** Unidade do cabeçalho ("MATRIZ", "FILIAL 2"...). null quando o PDF não traz. */
  filial?: string | null;
  /**
   * Chave das vendas no banco (venda_mensal.representante / total_relatorio). Relatório 12 normal = representante;
   * relatório à parte (campo próprio na tela Importar) = "representante · filial", para um não apagar o outro.
   */
  chave?: string | null;
  tipoCfop: string | null;
  meses: MesRelatorio[];
  clientes: ClienteRelatorio[];
  totalGeral: { valores: (number | null)[]; quantidades: (number | null)[]; total: number; quantidadeTotal: number } | null;
  avisos: string[];
  ignoradas: string[];
  /** Meses que o período cobre só em parte (fora o mês corrente): não substituem o que já está gravado */
  mesesParciais: string[];
}

const RE_NUM = /^-?\.?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/;
const RE_DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const RE_PRECO = /^(-?[\d.,]+)\s*\+\s*(-?[\d.,]+)$/;

export function lerNumero(s: string): number | null {
  // Devoluções vêm como "-.425,25" ou "-.651"
  const t = s.trim().replace(/^-\./, "-");
  if (!RE_NUM.test(t)) return null;
  return Number(t.replace(/\./g, "").replace(",", "."));
}

function lerPreco(s: string): Preco | null {
  const m = RE_PRECO.exec(s.trim());
  if (m) {
    const a = lerNumero(m[1]), b = lerNumero(m[2]);
    if (a === null) return null;
    return { valor: Math.round((a + (b ?? 0)) * 10000) / 10000, extra: b };
  }
  const v = lerNumero(s);
  return v === null ? null : { valor: v, extra: null };
}

function dataISO(s: string): string | null {
  const m = RE_DATA.exec(s.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const ehValor = (s: string) => RE_NUM.test(s) || RE_PRECO.test(s) || RE_DATA.test(s);
const textoLinha = (l: LinhaPos) => l.map((i) => i.s).join(" ");
const centro = (i: ItemPos) => (i.x + i.xf) / 2;
const arred = (n: number) => Math.round(n * 100) / 100;

interface Colunas {
  /** borda direita de cada mês */
  meses: number[];
  total: number;
  atual: number; mlr: number; minimo: number; ideal: number; frete: number;
  /** início das colunas de valores (fim do nome do produto) */
  inicioValores: number;
}

function lerColunas(l: LinhaPos): { colunas: Colunas; meses: MesRelatorio[] } | null {
  const meses: MesRelatorio[] = [];
  const bordas: number[] = [];
  const pos: Partial<Record<string, number>> = {};
  for (const it of l) {
    const m = /^([A-Z]{3})\/(\d{2})$/.exec(it.s);
    if (m && MESES[m[1]]) {
      meses.push({ ano: 2000 + Number(m[2]), mes: MESES[m[1]], rotulo: it.s });
      bordas.push(it.xf);
    } else if (it.s === "TOTAL") pos.total = it.xf;
    else if (it.s === "ATUAL") pos.atual = centro(it);
    else if (it.s === "MLR") pos.mlr = centro(it);
    else if (it.s.startsWith("MÍNIMO") || it.s.startsWith("MINIMO")) pos.minimo = centro(it);
    else if (it.s === "IDEAL") pos.ideal = centro(it);
    else if (it.s === "FRETE") pos.frete = centro(it);
  }
  if (!meses.length || pos.total === undefined) return null;
  const primeiro = l.find((i) => /^[A-Z]{3}\/\d{2}$/.test(i.s))!;
  return {
    meses,
    colunas: {
      meses: bordas, total: pos.total,
      atual: pos.atual ?? pos.total + 25, mlr: pos.mlr ?? pos.total + 57, minimo: pos.minimo ?? pos.total + 92,
      ideal: pos.ideal ?? pos.total + 137, frete: pos.frete ?? pos.total + 171,
      inicioValores: primeiro.x - 15,
    },
  };
}

/** Coluna mais próxima (pela borda direita) entre meses e total. -1 = total */
function colunaQuantia(c: Colunas, it: ItemPos): number | null {
  let melhor: number | null = null, dist = 12;
  c.meses.forEach((b, i) => { const d = Math.abs(it.xf - b); if (d < dist) { dist = d; melhor = i; } });
  const dt = Math.abs(it.xf - c.total);
  if (dt < dist) return -1;
  return melhor;
}

type ColunaDireita = "atual" | "mlr" | "minimo" | "ideal" | "frete";
function colunaDireita(c: Colunas, it: ItemPos): ColunaDireita {
  const chaves: ColunaDireita[] = ["atual", "mlr", "minimo", "ideal", "frete"];
  let melhor: ColunaDireita = "atual", dist = Infinity;
  for (const k of chaves) { const d = Math.abs(centro(it) - c[k]); if (d < dist) { dist = d; melhor = k; } }
  return melhor;
}

interface LinhaValores {
  rotulo: string;
  meses: (number | null)[];
  total: number | null;
  direita: Partial<Record<ColunaDireita, string>>;
  data: string | null;
}

function lerLinhaValores(l: LinhaPos, c: Colunas): LinhaValores {
  const r: LinhaValores = { rotulo: "", meses: c.meses.map(() => null), total: null, direita: {}, data: null };
  const rotulo: string[] = [];
  for (const it of l) {
    if (it.x < c.inicioValores && !ehValor(it.s)) { rotulo.push(it.s); continue; }
    if (RE_DATA.test(it.s)) { r.data = dataISO(it.s); continue; }
    if (centro(it) > c.total + 4) { r.direita[colunaDireita(c, it)] = it.s; continue; }
    const v = lerNumero(it.s);
    const col = colunaQuantia(c, it);
    if (v === null && /^-?[\d.,]+$/.test(it.s)) continue; // número cortado pela largura da coluna (ex.: "11.609.14")
    if (v === null || col === null) { rotulo.push(it.s); continue; }
    if (col === -1) r.total = v; else r.meses[col] = v;
  }
  r.rotulo = rotulo.join(" ").trim();
  return r;
}

const RE_CLIENTE = /^\d{4,6}$/;

const normalizarProduto = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();

function novoProduto(nome: string, v: LinhaValores, col: Colunas): ProdutoRelatorio {
  return {
    produto: nome, inativo: false, valores: v.meses, quantidades: col.meses.map(() => null),
    total: v.total ?? 0, quantidadeTotal: 0,
    precoAtual: v.direita.atual ? lerPreco(v.direita.atual) : null,
    mlr: v.direita.mlr ? lerNumero(v.direita.mlr) : null,
    precoMinimo: v.direita.minimo ? lerPreco(v.direita.minimo) : null,
    precoIdeal: v.direita.ideal ? lerPreco(v.direita.ideal) : null,
    frete: v.direita.frete ? lerNumero(v.direita.frete) : null,
    dataRef: null,
  };
}

/**
 * No relatório de 12 meses o primeiro produto vem na mesma linha do cliente:
 * "AJ BENEFICIAMENTO TEXTIL LTDA" + "EM 8037 ECO" (às vezes num pedaço só, grudado).
 * Usa os produtos já vistos no relatório; sem isso, o último pedaço de texto é o produto.
 */
export function separarClienteProduto(textos: string[], conhecidos: Set<string>): { cliente: string; produto: string; incerto: boolean } {
  const junto = normalizarProduto(textos.join(" "));
  let melhor = "";
  for (const p of conhecidos) {
    if (p.length > melhor.length && p.length < junto.length && junto.endsWith(p)) melhor = p;
  }
  if (melhor) return { cliente: junto.slice(0, junto.length - melhor.length).trim(), produto: melhor, incerto: false };
  if (textos.length >= 2) return { cliente: textos.slice(0, -1).join(" ").trim(), produto: textos.at(-1)!.trim(), incerto: false };
  return { cliente: junto, produto: junto, incerto: true };
}


/** Largura relativa de cada caractere (métrica tipo Arial/Helvetica), para estimar a posição de pedaços de um texto. */
function larguraChar(c: string): number {
  if (/\d/.test(c)) return 0.556;
  if (c === " ") return 0.35; // espaço "falso" que o PDF põe no lugar do vão entre colunas
  if (c === "." || c === "," || c === "/" || c === ":") return 0.278;
  if (c === "-" || c === "(" || c === ")") return 0.333;
  if (c === "+") return 0.584;
  if (/[A-ZÀ-Ý]/.test(c)) return 0.68;
  return 0.5;
}

const PADRAO_FORTE = [
  "-?\\.?[\\d.]*\\d(?:,\\d+)?\\s*\\+\\s*-?\\.?[\\d.]*\\d(?:,\\d+)?", // preço duplo "17,500 + 0,000"
  "(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\\/\\d{2}(?!\\d)",
  "\\d{2}\\/\\d{2}\\/\\d{4}",
  "-?\\.?\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?(?![\\d/])", // 1.390 / 1.390,00
  "-?\\.?\\d+,\\d+(?![\\d/])", // 13,210
].join("|");
const RE_FORTE = new RegExp(PADRAO_FORTE, "g");
/** Com inteiros soltos (quantidades: "600 400 200"), só quando o pedaço não tem texto de nome de produto/cliente */
const RE_COM_INTEIROS = new RegExp(`${PADRAO_FORTE}|-?\\d+(?![\\d/,])`, "g");

/**
 * No relatório de 12 meses as colunas ficam tão juntas que o PDF entrega vários valores num pedaço só
 * ("JAN/25 FEV/25 MAR/25..." ou "4.170,00 2.780,00 ..."). Quebra esses pedaços em itens com a posição estimada,
 * para a leitura por coluna continuar funcionando. Textos com no máximo um número (ex.: "SOFT 4044 CONC") ficam como estão.
 */
export function separarItens(entrada: LinhaPos): LinhaPos {
  // Preço duplo que vem em três pedaços ("17,500" "+" "0,000") vira um só, como no relatório diário
  const l: LinhaPos = [];
  for (let k = 0; k < entrada.length; k++) {
    const a = entrada[k], mais = entrada[k + 1], b = entrada[k + 2];
    if (mais?.s === "+" && b && RE_NUM.test(a.s) && RE_NUM.test(b.s) && mais.x - a.xf < 8 && b.x - mais.xf < 12) {
      l.push({ s: `${a.s} + ${b.s}`, x: a.x, xf: b.xf });
      k += 2;
    } else l.push(a);
  }
  const r: LinhaPos = [];
  for (const it of l) {
    const semValores = it.s.replace(RE_FORTE, " ").replace(/\b(INATIVO|TOTAL)\b/g, " ");
    const soNumeros = !/[A-Za-zÀ-ú]/.test(semValores);
    const achados = [...it.s.matchAll(soNumeros ? RE_COM_INTEIROS : RE_FORTE)];
    if (achados.length < 2 || it.s.includes("PRAZO") || !/\s/.test(it.s.trim())) { r.push(it); continue; }
    const pesos = [...it.s].map(larguraChar);
    const totalPeso = pesos.reduce((a, b) => a + b, 0) || 1;
    const px = (it.xf - it.x) / totalPeso;
    const posicao = (ini: number) => it.x + pesos.slice(0, ini).reduce((a, b) => a + b, 0) * px;
    let cursor = 0;
    const empurra = (ini: number, fim: number) => {
      const bruto = it.s.slice(ini, fim);
      const t = bruto.trim();
      if (!t) return;
      const a = ini + bruto.indexOf(t);
      r.push({ s: t, x: posicao(a), xf: posicao(a + t.length) });
    };
    for (const m of achados) {
      empurra(cursor, m.index!);
      empurra(m.index!, m.index! + m[0].length);
      cursor = m.index! + m[0].length;
    }
    empurra(cursor, it.s.length);
  }
  return r;
}

export function lerRelatorioVendas(paginasOriginais: LinhaPos[][]): RelatorioVendas {
  const paginas = paginasOriginais.map((p) => p.map(separarItens));
  const rel: RelatorioVendas = {
    titulo: "", periodoInicio: null, periodoFim: null, base: null, geradoEm: null, dolar: null,
    representante: null, tipoCfop: null, meses: [], clientes: [], totalGeral: null, avisos: [], ignoradas: [], mesesParciais: [],
  };
  const porCodigo = new Map<string, ClienteRelatorio>();
  let col: Colunas | null = null;
  let cliente: ClienteRelatorio | null = null;
  let resumo = false;
  /** O que a próxima linha sem nome representa */
  const produtosConhecidos = new Set<string>();
  let espera: "qtd-produto" | "qtd-total" | "valor-resumo" | "qtd-resumo" | "qtd-geral" | null = null;

  /** Produtos cujo nome veio grudado no nome do cliente (layout de período longo), para separar no fim */
  const grudados: { cliente: ClienteRelatorio; produto: ProdutoRelatorio; texto: string }[] = [];

  for (const [ip, linhas] of paginas.entries()) {
    let corpo = false;
    const anteriores: LinhaPos[] = [];
    for (const l of linhas) {
      const txt = textoLinha(l);
      if (!corpo) {
        // Cabeçalho da página
        if (ip === 0) {
          const per = /RELAT[ÓO]RIO DE (.+?) DE (\d{2}\/\d{2}\/\d{4}) A (\d{2}\/\d{2}\/\d{4})/.exec(txt);
          if (per) { rel.titulo = `Relatório de ${per[1].toLowerCase()}`; rel.periodoInicio = dataISO(per[2]); rel.periodoFim = dataISO(per[3]); }
          const base = /BASE:\s*(\d{2}\/\d{2}\/\d{4})/.exec(txt);
          if (base) {
            rel.base = dataISO(base[1]);
            const fil = /^(MATRIZ|FILIAL\s*\d+)\b/.exec(txt.trim());
            if (fil && rel.filial == null) rel.filial = fil[1].replace(/\s+/g, " ");
          }
          const idx = l.findIndex((i) => i.s.startsWith("DOLAR"));
          if (idx >= 0) {
            const val = l.map((i) => lerNumero(i.s)).find((v, k) => v !== null && l[k].x > l[idx].x);
            rel.dolar = val ?? null;
            const g = /(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2}:\d{2})/.exec(txt);
            if (g) rel.geradoEm = `${dataISO(g[1])}T${g[2]}`;
          }
          const ir = l.findIndex((i) => i.s.startsWith("REPRESENTANTE"));
          if (ir >= 0) {
            const prox = l.find((i) => i.x > l[ir].xf - 1 && !i.s.includes(":"));
            rel.representante = prox?.s ?? null;
            const ic = l.findIndex((i) => i.s.startsWith("TIPO CFOP"));
            if (ic >= 0) rel.tipoCfop = l.find((i) => i.x > l[ic].xf - 1)?.s ?? null;
          }
        }
        // Linha das colunas: no relatório diário vem numa linha só ("CLIENTE SET/26 ... TOTAL ATUAL MLR...");
        // no de 12 meses os títulos podem ficar em linhas vizinhas, então junta com as anteriores.
        const janela = [...anteriores.slice(-4), l];
        const temMes = (x: LinhaPos) => x.some((i) => /^[A-Z]{3}\/\d{2}$/.test(i.s) && MESES[i.s.slice(0, 3)]);
        if (janela.some(temMes)) {
          const lido = lerColunas(janela.flat());
          if (lido) {
            col = lido.colunas;
            if (!rel.meses.length) rel.meses = lido.meses;
            else if (lido.meses.map((m) => m.rotulo).join() !== rel.meses.map((m) => m.rotulo).join())
              rel.avisos.push(`Página ${ip + 1}: colunas de meses diferentes da primeira página.`);
            corpo = true;
          }
        }
        anteriores.push(l);
        continue;
      }
      if (!col) continue;

      // Cabeçalho de cliente: "00951 NOME   PRAZO: ..." (diário) ou "00951 NOME" / "00951 NOME  PRIMEIRO PRODUTO  valores..." (12 meses)
      if (RE_CLIENTE.test(l[0].s) && l.length >= 2 && l[0].x < col.inicioValores && !ehValor(l[1].s)) {
        const codigo = l[0].s;
        const iPrazo = l.findIndex((i) => i.s.startsWith("PRAZO"));
        const resto = iPrazo >= 0 ? null : lerLinhaValores(l.slice(1), col);
        const comValores = !!resto && (resto.total !== null || resto.meses.some((x) => x !== null) || Object.keys(resto.direita).length > 0);
        let nome = (iPrazo >= 0 ? l.slice(1, iPrazo) : l.slice(1)).map((i) => i.s).join(" ").trim();
        let produtoGrudado: { nome: string; incerto: boolean; texto: string } | null = null;
        if (comValores) {
          const textos = l.slice(1).filter((i) => !ehValor(i.s) && centro(i) <= col!.total + 4);
          const sep = separarClienteProduto(textos.map((i) => i.s), produtosConhecidos);
          nome = sep.cliente;
          produtoGrudado = { nome: sep.produto, incerto: sep.incerto, texto: textos.map((i) => i.s).join(" ") };
        } else if (resto) {
          nome = resto.rotulo || nome;
        }
        const prazoTxt = iPrazo >= 0 ? l.slice(iPrazo).map((i) => i.s).join(" ").replace(/^PRAZO:\s*/, "").trim() : "";
        const pm = /\((\d+)\)\s*$/.exec(prazoTxt);
        const prazo = prazoTxt.replace(/\(\d+\)\s*$/, "").trim() || null;
        const existente = porCodigo.get(codigo);
        if (existente) {
          // Segunda vez que o cliente aparece = seção de resumo no fim do relatório
          resumo = true;
          cliente = existente;
          espera = "valor-resumo";
        } else {
          if (resumo) rel.avisos.push(`Cliente ${codigo} aparece só no resumo.`);
          cliente = {
            codigo, nome, prazo, prazoMedio: pm ? Number(pm[1]) : null, indice: null, produtos: [],
            totalValores: [], totalQuantidades: [], total: 0, quantidadeTotal: 0, mlr: null,
          };
          porCodigo.set(codigo, cliente);
          rel.clientes.push(cliente);
          espera = null;
          if (produtoGrudado && resto) {
            const prod = novoProduto(produtoGrudado.nome, resto, col);
            cliente.produtos.push(prod);
            if (produtoGrudado.incerto) grudados.push({ cliente, produto: prod, texto: produtoGrudado.texto });
            espera = "qtd-produto";
          }
        }
        continue;
      }

      const v = lerLinhaValores(l, col);
      // Nome de produto longo continua na linha de baixo (ex.: "FX PA 9065 NEW" / "CONC")
      if (v.rotulo && v.rotulo !== "TOTAL" && v.rotulo !== "INATIVO" && v.total === null
          && v.meses.every((x) => x === null) && !Object.keys(v.direita).length && !v.data) {
        const prod = cliente?.produtos.at(-1);
        if (espera === "qtd-produto" && prod) prod.produto = `${prod.produto} ${v.rotulo}`;
        else rel.ignoradas.push(txt);
        continue;
      }
      const inativo = v.rotulo === "INATIVO";
      const semNome = !v.rotulo || inativo;

      if (semNome) {
        const prod = cliente?.produtos.at(-1);
        if (espera === "qtd-produto" && prod) {
          prod.quantidades = v.meses;
          prod.quantidadeTotal = v.total ?? 0;
          prod.dataRef = v.data;
          prod.inativo = inativo;
          if (cliente && v.direita.frete) cliente.indice = lerNumero(v.direita.frete);
        } else if (espera === "qtd-total" && cliente) {
          cliente.totalQuantidades = v.meses;
          cliente.quantidadeTotal = v.total ?? 0;
          if (v.direita.frete) cliente.indice = lerNumero(v.direita.frete);
        } else if (espera === "valor-resumo" && cliente) {
          if (arred(v.total ?? 0) !== arred(cliente.total))
            rel.avisos.push(`Resumo do cliente ${cliente.codigo}: total ${v.total} diferente do detalhe ${cliente.total}.`);
          espera = "qtd-resumo";
          continue;
        } else if (espera === "qtd-geral" && rel.totalGeral) {
          rel.totalGeral.quantidades = v.meses;
          rel.totalGeral.quantidadeTotal = v.total ?? v.meses.reduce<number>((a, x) => a + (x ?? 0), 0);
        } else if (espera !== "qtd-resumo") {
          rel.ignoradas.push(txt);
        }
        espera = null;
        continue;
      }

      if (v.rotulo === "TOTAL") {
        if (resumo || !cliente || cliente.totalValores.length > 0) {
          rel.totalGeral = { valores: v.meses, quantidades: [], total: v.total ?? 0, quantidadeTotal: 0 };
          espera = "qtd-geral";
          cliente = null;
        } else {
          cliente.totalValores = v.meses;
          cliente.total = v.total ?? 0;
          cliente.mlr = v.direita.mlr ? lerNumero(v.direita.mlr) : null;
          espera = "qtd-total";
        }
        continue;
      }

      if (!cliente || resumo) { rel.ignoradas.push(txt); continue; }
      cliente.produtos.push(novoProduto(v.rotulo, v, col));
      produtosConhecidos.add(normalizarProduto(v.rotulo));
      espera = "qtd-produto";
    }
  }

  // Separa de novo, agora conhecendo todos os produtos do relatório, os nomes que vieram grudados
  for (const g of grudados) {
    const sep = separarClienteProduto([g.texto], produtosConhecidos);
    if (sep.incerto) { rel.avisos.push(`Cliente ${g.cliente.codigo}: não consegui separar o nome do primeiro produto em "${g.texto}".`); continue; }
    g.cliente.nome = sep.cliente;
    g.produto.produto = sep.produto;
  }

  conferir(rel);
  rel.mesesParciais = mesesParciais(rel);
  return rel;
}

/**
 * Primeiro mês parcial se o período não começa no dia 1.
 * Último mês parcial se o período não termina no fim do mês, a não ser que termine na data base (mês corrente).
 */
export function mesesParciais(rel: Pick<RelatorioVendas, "meses" | "periodoInicio" | "periodoFim" | "base">): string[] {
  const r: string[] = [];
  const primeiro = rel.meses[0], ultimo = rel.meses.at(-1);
  if (primeiro && rel.periodoInicio && !rel.periodoInicio.endsWith("-01")) r.push(primeiro.rotulo);
  if (ultimo && rel.periodoFim && rel.periodoFim !== rel.base) {
    const fimMes = new Date(Date.UTC(ultimo.ano, ultimo.mes, 0)).toISOString().slice(0, 10);
    if (rel.periodoFim < fimMes && !r.includes(ultimo.rotulo)) r.push(ultimo.rotulo);
  }
  return r;
}

/** Confere somas: produtos x total do cliente, clientes x total geral, meses x total da linha. */
function conferir(rel: RelatorioVendas) {
  const n = rel.meses.length;
  const somaMeses = (a: (number | null)[]) => a.reduce<number>((s, x) => s + (x ?? 0), 0);
  const geral = new Array<number>(n).fill(0);
  for (const c of rel.clientes) {
    for (const p of c.produtos) {
      if (arred(somaMeses(p.valores)) !== arred(p.total))
        rel.avisos.push(`${c.codigo} / ${p.produto}: soma dos meses diferente do total.`);
    }
    for (let i = 0; i < n; i++) {
      const s = c.produtos.reduce((t, p) => t + (p.valores[i] ?? 0), 0);
      if (arred(s) !== arred(c.totalValores[i] ?? 0))
        rel.avisos.push(`Cliente ${c.codigo}: soma dos produtos em ${rel.meses[i].rotulo} diferente do TOTAL do cliente.`);
      geral[i] += c.totalValores[i] ?? 0;
    }
  }
  if (!rel.totalGeral) rel.avisos.push("TOTAL geral não encontrado no relatório.");
  else for (let i = 0; i < n; i++) {
    if (arred(geral[i]) !== arred(rel.totalGeral.valores[i] ?? 0))
      rel.avisos.push(`Soma dos clientes em ${rel.meses[i].rotulo} (${arred(geral[i])}) diferente do TOTAL geral (${rel.totalGeral.valores[i]}).`);
  }
}
