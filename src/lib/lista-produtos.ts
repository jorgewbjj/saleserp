/**
 * Vários produtos num mesmo campo de texto (Planejamento e Projetos de produtos).
 * Ficam gravados juntos, separados por "; ", para Excel, PDF, busca e bot lerem sem mudança.
 */
export const SEPARADOR_PRODUTOS = "; ";

export function separarProdutos(v: string | null | undefined): string[] {
  return (v ?? "").split(";").map((s) => s.trim()).filter(Boolean);
}

/** Junta sem repetir (ignora maiúsculas/acentos) e devolve null quando não sobra nenhum. */
export function juntarProdutos(lista: string[]): string | null {
  const vistos = new Set<string>();
  const ok: string[] = [];
  for (const s of lista) {
    const t = s.replace(/;/g, ",").trim();
    const k = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    if (!t || vistos.has(k)) continue;
    vistos.add(k);
    ok.push(t);
  }
  return ok.length ? ok.join(SEPARADOR_PRODUTOS) : null;
}
