import { getDocument, Util } from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * Posição do texto como aparece na tela (já considerando página girada, ex.: relatório
 * paisagem salvo como A4 com rotação de 90°). y cresce para baixo.
 */
function posicaoNaTela(viewportTransform: number[], transform: number[]) {
  const t = Util.transform(viewportTransform, transform);
  return { x: t[4], y: t[5] };
}

interface Item { str: string; x: number; y: number; w: number }

/**
 * Extrai o texto do PDF linha a linha. Relatórios exportados costumam ser tabelas,
 * então agrupamos os pedaços de texto pela altura (y) e ordenamos pela posição (x).
 */
export async function extrairTextoPdf(buffer: Buffer): Promise<{ texto: string; paginas: number }> {
  const doc = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false }).promise;
  const linhas: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const conteudo = await pagina.getTextContent();
    const vt = pagina.getViewport({ scale: 1 }).transform;
    const itens: Item[] = [];
    for (const it of conteudo.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const { x, y } = posicaoNaTela(vt, it.transform);
      itens.push({ str: it.str, x, y, w: it.width });
    }
    // Agrupa por linha com tolerância de 2 pontos
    itens.sort((a, b) => a.y - b.y || a.x - b.x);
    let atual: Item[] = [];
    let yAtual = Number.NaN;
    const fechar = () => {
      if (!atual.length) return;
      atual.sort((a, b) => a.x - b.x);
      linhas.push(atual.map((i) => i.str).join(" ").replace(/\s+/g, " ").trim());
      atual = [];
    };
    for (const it of itens) {
      if (Number.isNaN(yAtual) || Math.abs(it.y - yAtual) > 2) { fechar(); yAtual = it.y; }
      atual.push(it);
    }
    fechar();
    pagina.cleanup();
  }
  const paginas = doc.numPages;
  await doc.destroy();
  return { texto: linhas.join("\n"), paginas };
}

/** Pedaço de texto com posição horizontal: x = início, xf = fim (em pontos). */
export interface ItemPos { s: string; x: number; xf: number }
export type LinhaPos = ItemPos[];

/**
 * Extrai as linhas de cada página mantendo a posição de cada pedaço.
 * Necessário para relatórios em colunas, onde células vazias deslocariam os valores.
 */
export async function extrairLinhasPdf(buffer: Buffer): Promise<{ paginas: LinhaPos[][] }> {
  const doc = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false }).promise;
  const paginas: LinhaPos[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const conteudo = await pagina.getTextContent();
    const vt = pagina.getViewport({ scale: 1 }).transform;
    const itens: (ItemPos & { y: number })[] = [];
    for (const it of conteudo.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const { x, y } = posicaoNaTela(vt, it.transform);
      itens.push({ s: it.str.trim(), x, xf: x + it.width, y });
    }
    itens.sort((a, b) => a.y - b.y || a.x - b.x);
    const linhas: LinhaPos[] = [];
    let atual: ItemPos[] = [];
    let yAtual = Number.NaN;
    const fechar = () => {
      if (atual.length) linhas.push(atual.sort((a, b) => a.x - b.x));
      atual = [];
    };
    for (const it of itens) {
      if (Number.isNaN(yAtual) || Math.abs(it.y - yAtual) > 2) { fechar(); yAtual = it.y; }
      atual.push({ s: it.s, x: it.x, xf: it.xf });
    }
    fechar();
    paginas.push(linhas);
    pagina.cleanup();
  }
  await doc.destroy();
  return { paginas };
}
