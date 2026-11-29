import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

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
    const itens: Item[] = [];
    for (const it of conteudo.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      itens.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width });
    }
    // Agrupa por linha com tolerância de 2 pontos
    itens.sort((a, b) => b.y - a.y || a.x - b.x);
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
