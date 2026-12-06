import type { LinhaPos } from "./pdf";
import { lerValorBR } from "./texto";

/**
 * "Relatório de acompanhamento por cliente" com TIPO CFOP: AMOSTRAS (resumo de quantidade).
 * Cabeçalho: PRODUTO | STATUS | meses (ex.: DEZ / 26) | TOTAL | MÉDIA
 * Cliente:   "00116  TEXTIL RIO DOS CEDROS LTDA            NUCLEO SUL"
 * Produto:   "2303 FX PA 9070 EC  (S)   1   ...   1   1"
 * Linha só com números = total do cliente (ignorada).
 */

export interface ItemAmostra { codigoProduto: string; produto: string; meses: Record<string, number>; total: number }
export interface ClienteAmostra { codigo: string; nome: string; representante: string | null; itens: ItemAmostra[] }
export interface RelatorioAmostras {
  periodoInicio: string | null; periodoFim: string | null; base: string | null;
  meses: string[]; // "AAAA-MM"
  clientes: ClienteAmostra[];
}

const MES: Record<string, number> = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
const RE_STATUS = /^\([ASEBI]\)$/;
const RE_NUM = /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/;
const iso = (d: string) => { const [dd, mm, aa] = d.split("/"); return `${aa}-${mm}-${dd}`; };

export class ErroAmostras extends Error {}

/** O PDF junta palavras num pedaço só ("2303 FX", "DEZ / 26"): separa em palavras, repartindo a largura. */
function separar(l: LinhaPos): LinhaPos {
  const r: LinhaPos = [];
  for (const it of l) {
    const palavras = it.s.split(/\s+/).filter(Boolean);
    if (palavras.length <= 1) { r.push(it); continue; }
    const total = it.s.length, larg = it.xf - it.x;
    let pos = 0;
    for (const w of palavras) {
      const ini = it.s.indexOf(w, pos);
      r.push({ s: w, x: it.x + (ini / total) * larg, xf: it.x + ((ini + w.length) / total) * larg });
      pos = ini + w.length;
    }
  }
  return r;
}

export function lerRelatorioAmostras(paginas: LinhaPos[][]): RelatorioAmostras {
  const r: RelatorioAmostras = { periodoInicio: null, periodoFim: null, base: null, meses: [], clientes: [] };
  let colunas: { chave: string; centro: number }[] = []; // meses + TOTAL
  let xStatus = 0;
  let cliente: ClienteAmostra | null = null;
  let ehAmostras = false;

  for (const linhas of paginas) {
    for (const bruta of linhas) {
      const l = separar(bruta);
      const texto = l.map((i) => i.s).join(" ");
      const per = texto.match(/DE (\d{2}\/\d{2}\/\d{4}) A (\d{2}\/\d{2}\/\d{4})/);
      if (per) { r.periodoInicio ??= iso(per[1]); r.periodoFim ??= iso(per[2]); }
      const base = texto.match(/BASE:\s*(\d{2}\/\d{2}\/\d{4})/);
      if (base) r.base ??= iso(base[1]);
      if (/CFOP:\s*AMOSTRAS/i.test(texto)) ehAmostras = true;

      // Cabeçalho com os meses
      if (l[0]?.s === "PRODUTO" && l.some((i) => i.s === "STATUS")) {
        xStatus = l.find((i) => i.s === "STATUS")!.x;
        colunas = [];
        for (let k = 0; k < l.length; k++) {
          const m = MES[l[k].s.toUpperCase()];
          if (!m) continue;
          // "DEZ / 26" ou "DEZ/26"
          const resto = l.slice(k + 1, k + 3).map((i) => i.s).join("").replace("/", "");
          const ano = /^\d{2}$/.test(resto) ? 2000 + Number(resto) : null;
          if (!ano) continue;
          const fim = l[Math.min(k + 2, l.length - 1)].xf;
          colunas.push({ chave: `${ano}-${String(m).padStart(2, "0")}`, centro: (l[k].x + fim) / 2 });
        }
        const tot = l.find((i) => i.s === "TOTAL");
        if (tot) colunas.push({ chave: "TOTAL", centro: (tot.x + tot.xf) / 2 });
        for (const c of colunas) if (c.chave !== "TOTAL" && !r.meses.includes(c.chave)) r.meses.push(c.chave);
        continue;
      }
      if (!colunas.length || !l.length) continue;

      const statusIdx = l.findIndex((i) => RE_STATUS.test(i.s));
      // Produto: código + descrição + (status) + quantidades
      if (statusIdx > 0 && /^\d+$/.test(l[0].s) && cliente) {
        const desc = l.slice(1, statusIdx).map((i) => i.s).join(" ").replace(/\s+/g, " ").trim();
        const item: ItemAmostra = { codigoProduto: l[0].s, produto: desc, meses: {}, total: 0 };
        for (const v of l.slice(statusIdx + 1)) {
          if (!RE_NUM.test(v.s)) continue;
          const n = lerValorBR(v.s) ?? Number(v.s.replace(/\./g, "").replace(",", "."));
          const centro = (v.x + v.xf) / 2;
          // Coluna mais próxima; a MÉDIA (depois do TOTAL) é ignorada
          const col = colunas.reduce((a, b) => (Math.abs(b.centro - centro) < Math.abs(a.centro - centro) ? b : a));
          if (Math.abs(col.centro - centro) > 40) continue;
          if (col.chave === "TOTAL") item.total = n; else item.meses[col.chave] = (item.meses[col.chave] ?? 0) + n;
        }
        if (!item.total) item.total = Object.values(item.meses).reduce((s, x) => s + x, 0);
        cliente.itens.push(item);
        continue;
      }
      // Cliente: código à esquerda e nome antes da coluna de status... até o representante
      if (statusIdx < 0 && /^\d{3,}$/.test(l[0].s) && l[0].x < xStatus && l.length >= 2 && !RE_NUM.test(l[1].s)) {
        const partes = l.slice(1);
        // Representante fica separado por um espaço grande
        let corte = partes.length;
        for (let k = 1; k < partes.length; k++) if (partes[k].x - partes[k - 1].xf > 60) { corte = k; break; }
        cliente = {
          codigo: l[0].s,
          nome: partes.slice(0, corte).map((i) => i.s).join(" ").replace(/\s+/g, " ").trim(),
          representante: partes.slice(corte).map((i) => i.s).join(" ").trim() || null,
          itens: [],
        };
        r.clientes.push(cliente);
      }
    }
  }
  if (!colunas.length && !r.meses.length) throw new ErroAmostras("Não achei a linha dos meses (PRODUTO / STATUS / mês). Confira se é o relatório de acompanhamento por cliente de amostras.");
  if (!ehAmostras) throw new ErroAmostras("Este relatório não é de amostras (TIPO CFOP: AMOSTRAS). Para vendas, use a página Importar.");
  r.clientes = r.clientes.filter((c) => c.itens.length);
  if (!r.clientes.length) throw new ErroAmostras("Achei o cabeçalho mas nenhum cliente com amostra.");
  return r;
}
