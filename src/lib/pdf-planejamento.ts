import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { LinhaEstrategia } from "./planejamento";
import { NOME_STATUS } from "./planejamento-filtro";

/** Caracteres que as fontes padrão do PDF (WinAnsi) conseguem escrever; o resto vira equivalente sem acento ou some (emoji etc.). */
const EXTRA_WINANSI = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function textoPdf(s: string): string {
  let out = "";
  for (const ch of s.replace(/\r/g, "").replace(/\t/g, "  ")) {
    const c = ch.codePointAt(0)!;
    if (ch === "\n" || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || EXTRA_WINANSI.includes(ch)) out += ch;
    else {
      const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      out += base && [...base].every((b) => b.codePointAt(0)! >= 0x20 && b.codePointAt(0)! <= 0x7e) ? base : "";
    }
  }
  return out;
}

/** Quebra o texto em linhas que cabem em `largura` (respeita \n; palavra maior que a coluna é cortada). */
function quebrar(texto: string, fonte: PDFFont, tam: number, largura: number): string[] {
  const linhas: string[] = [];
  for (const par of textoPdf(texto).split("\n")) {
    let atual = "";
    for (const palavra of par.split(/ +/)) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(tentativa, tam) <= largura) { atual = tentativa; continue; }
      if (atual) linhas.push(atual);
      let p = palavra;
      while (fonte.widthOfTextAtSize(p, tam) > largura && p.length > 1) {
        let n = p.length - 1;
        while (n > 1 && fonte.widthOfTextAtSize(p.slice(0, n), tam) > largura) n--;
        linhas.push(p.slice(0, n));
        p = p.slice(n);
      }
      atual = p;
    }
    linhas.push(atual);
  }
  return linhas;
}

const cor = (hex: string): RGB => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
const COR_STATUS: Record<string, [RGB, RGB]> = {
  A_FAZER: [cor("#f1f5f9"), cor("#334155")], EM_ANDAMENTO: [cor("#dbeafe"), cor("#1e40af")], CONCLUIDA: [cor("#dcfce7"), cor("#166534")],
  PAUSADA: [cor("#fef3c7"), cor("#92400e")], CANCELADA: [cor("#ffe4e6"), cor("#be123c")],
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dataBR = (s: string) => s.split("-").reverse().join("/");

export interface OpcoesPdfPlanejamento {
  ano: number;
  linhas: LinhaEstrategia[];
  nomeDe: (id: string) => string;
  filtros: string[];
  usuario: string;
}

/** Relatório do Planejamento (estratégias por vendedor → cliente) como arquivo PDF, A4 paisagem. */
export async function gerarPdfPlanejamento({ ano, linhas, nomeDe, filtros, usuario }: OpcoesPdfPlanejamento): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Planejamento ${ano}`);
  doc.setCreator("Sales ERP");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);

  const W = 841.89, H = 595.28, M = 34; // A4 paisagem, margem 12 mm
  const larguraUtil = W - 2 * M;
  const colunas = [
    { titulo: "ESTRATÉGIA", w: 0.36 }, { titulo: "PRODUTO", w: 0.17 }, { titulo: "SITUAÇÃO", w: 0.11 },
    { titulo: "RESPONSÁVEIS", w: 0.16 }, { titulo: "PRAZO", w: 0.08 }, { titulo: "POTENCIAL", w: 0.12, direita: true },
  ].map((c) => ({ ...c, w: c.w * larguraUtil }));
  const PAD = 4, TAM = 9, TAM_DESC = 7.5, LH = TAM * 1.25, LH_DESC = TAM_DESC * 1.3;
  const PRETO = cor("#0f172a"), CINZA = cor("#475569"), CINZA_CLARO = cor("#64748b"), BORDA = cor("#e2e8f0");
  const hojeIso = new Date().toISOString().slice(0, 10);
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  let pagina: PDFPage = null as unknown as PDFPage;
  let y = 0;
  const texto = (t: string, x: number, yy: number, f: PDFFont, tam: number, c: RGB = PRETO) => pagina.drawText(textoPdf(t), { x, y: yy, size: tam, font: f, color: c });

  const cabecalhoTabela = () => {
    const h = 16;
    pagina.drawRectangle({ x: M, y: y - h, width: larguraUtil, height: h, color: PRETO });
    let x = M;
    for (const c of colunas) {
      const w = negrito.widthOfTextAtSize(textoPdf(c.titulo), 7.5);
      texto(c.titulo, c.direita ? x + c.w - PAD - w : x + PAD, y - 11, negrito, 7.5, rgb(1, 1, 1));
      x += c.w;
    }
    y -= h;
  };
  const novaPagina = (primeira = false) => {
    pagina = doc.addPage([W, H]);
    y = H - M;
    if (primeira) {
      texto(`Planejamento ${ano} · Estratégias por cliente`, M, y - 16, negrito, 16);
      texto(filtros.length ? `Filtros: ${filtros.join(" · ")}` : "Todas as estratégias", M, y - 30, normal, 8.5, CINZA);
      const g1 = `Gerado em ${hoje}`, g2 = `por ${usuario}`;
      texto(g1, W - M - normal.widthOfTextAtSize(textoPdf(g1), 8), y - 16, normal, 8, CINZA_CLARO);
      texto(g2, W - M - normal.widthOfTextAtSize(textoPdf(g2), 8), y - 27, normal, 8, CINZA_CLARO);
      y -= 36;
      pagina.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: PRETO });
      y -= 10;
    }
  };
  /** Garante `h` pontos livres; senão abre página nova (com cabeçalho da tabela). */
  const espaco = (h: number) => {
    if (y - h >= M + 14) return false;
    novaPagina();
    cabecalhoTabela();
    return true;
  };

  novaPagina(true);

  // Resumo
  const grupos = new Map<string, LinhaEstrategia[]>();
  for (const l of linhas) grupos.set(l.cliente, [...(grupos.get(l.cliente) ?? []), l]);
  const potencial = linhas.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
  const chips: { t: string; fundo?: RGB; letra?: RGB }[] = [{ t: `${linhas.length} estratégias em ${grupos.size} clientes` }];
  for (const k of Object.keys(NOME_STATUS)) {
    const n = linhas.filter((l) => l.status === k).length;
    if (n) chips.push({ t: `${NOME_STATUS[k]}: ${n}`, fundo: COR_STATUS[k][0], letra: COR_STATUS[k][1] });
  }
  if (potencial > 0) chips.push({ t: `Potencial: ${brl(potencial)}` });
  let cx = M;
  for (const c of chips) {
    const f = c.fundo ? negrito : normal;
    const w = f.widthOfTextAtSize(textoPdf(c.t), 8) + 10;
    if (cx + w > W - M) { cx = M; y -= 18; }
    pagina.drawRectangle({ x: cx, y: y - 14, width: w, height: 14, color: c.fundo, borderColor: c.fundo ? undefined : cor("#cbd5e1"), borderWidth: c.fundo ? 0 : 0.7 });
    texto(c.t, cx + 5, y - 10, f, 8, c.letra ?? PRETO);
    cx += w + 5;
  }
  y -= 24;

  if (!linhas.length) {
    texto("Nenhuma estratégia com esses filtros.", M, y - 10, normal, 10, CINZA_CLARO);
    return doc.save();
  }

  cabecalhoTabela();
  const todos = [...grupos.entries()];
  todos.forEach(([cliente, ls], i) => {
    // Linhas de cada estratégia já quebradas, para saber a altura
    const prontas = ls.map((l) => {
      const titulo = quebrar(l.titulo || "—", negrito, TAM, colunas[0].w - 2 * PAD);
      const desc = l.descricao ? quebrar(l.descricao, normal, TAM_DESC, colunas[0].w - 2 * PAD) : [];
      const produto = quebrar(l.produto ?? "", normal, TAM, colunas[1].w - 2 * PAD);
      const resp = quebrar(l.responsaveis.map(nomeDe).join(", "), normal, TAM, colunas[3].w - 2 * PAD);
      const h = Math.max(titulo.length * LH + desc.length * LH_DESC, produto.length * LH, resp.length * LH, LH) + 2 * PAD;
      return { l, titulo, desc, produto, resp, h };
    });
    const novoVendedor = i === 0 || todos[i - 1][1][0].vendedor !== ls[0].vendedor;
    const hCab = (novoVendedor ? 18 : 0) + 16;
    // Cliente pequeno não se parte entre páginas; grande começa onde couber o cabeçalho + 1ª estratégia
    const total = hCab + prontas.reduce((s, p) => s + p.h, 0);
    espaco(total <= H - 2 * M - 60 ? total : hCab + prontas[0].h);

    if (novoVendedor) {
      pagina.drawRectangle({ x: M, y: y - 18, width: larguraUtil, height: 18, color: cor("#312e81") });
      const nomeV = ls[0].vendedor ?? "Sem vendedor";
      texto(nomeV, M + PAD, y - 12.5, negrito, 10, rgb(1, 1, 1));
      const qtd = `${linhas.filter((l) => l.vendedor === ls[0].vendedor).length} estratégias`;
      texto(qtd, M + PAD + negrito.widthOfTextAtSize(textoPdf(nomeV), 10) + 8, y - 12.5, normal, 8, cor("#c7d2fe"));
      y -= 18;
    }
    const cabCliente = () => {
      pagina.drawRectangle({ x: M, y: y - 16, width: larguraUtil, height: 16, color: cor("#f1f5f9") });
      texto(cliente, M + PAD, y - 11.5, negrito, 9.5);
      const conc = `${ls.filter((l) => l.status === "CONCLUIDA").length}/${ls.length} concluídas`;
      texto(conc, M + PAD + negrito.widthOfTextAtSize(textoPdf(cliente), 9.5) + 8, y - 11.5, normal, 7.5, CINZA_CLARO);
      y -= 16;
    };
    cabCliente();

    for (const p of prontas) {
      if (espaco(p.h)) cabCliente();
      const topo = y - PAD - TAM;
      let x = M;
      // Estratégia
      let yy = topo;
      for (const t of p.titulo) { texto(t, x + PAD, yy, negrito, TAM); yy -= LH; }
      for (const t of p.desc) { texto(t, x + PAD, yy + (LH - LH_DESC) * 0.3, normal, TAM_DESC, CINZA); yy -= LH_DESC; }
      x += colunas[0].w;
      p.produto.forEach((t, k) => texto(t, x + PAD, topo - k * LH, normal, TAM));
      x += colunas[1].w;
      // Situação (etiqueta colorida)
      const st = NOME_STATUS[p.l.status] ?? p.l.status;
      const [fundo, letra] = COR_STATUS[p.l.status] ?? [cor("#f1f5f9"), PRETO];
      const ws = negrito.widthOfTextAtSize(textoPdf(st), 7.5) + 8;
      pagina.drawRectangle({ x: x + PAD, y: topo - 3, width: ws, height: 11.5, color: fundo });
      texto(st, x + PAD + 4, topo, negrito, 7.5, letra);
      x += colunas[2].w;
      p.resp.forEach((t, k) => texto(t, x + PAD, topo - k * LH, normal, TAM));
      x += colunas[3].w;
      if (p.l.prazo) {
        const atrasada = p.l.prazo < hojeIso && p.l.status !== "CONCLUIDA" && p.l.status !== "CANCELADA";
        texto(dataBR(p.l.prazo), x + PAD, topo, atrasada ? negrito : normal, TAM, atrasada ? cor("#dc2626") : PRETO);
      }
      x += colunas[4].w;
      if (p.l.potencial !== null) {
        const v = brl(p.l.potencial);
        texto(v, x + colunas[5].w - PAD - normal.widthOfTextAtSize(textoPdf(v), TAM), topo, normal, TAM);
      }
      y -= p.h;
      pagina.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: BORDA });
    }
  });

  // Rodapé: página x de y
  const paginas = doc.getPages();
  paginas.forEach((pg, k) => {
    const t = `Planejamento ${ano} · página ${k + 1} de ${paginas.length}`;
    pg.drawText(textoPdf(t), { x: W - M - normal.widthOfTextAtSize(textoPdf(t), 7), y: M - 14, size: 7, font: normal, color: CINZA_CLARO });
  });
  return doc.save();
}
