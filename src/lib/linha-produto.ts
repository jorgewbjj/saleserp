/**
 * Linha de produto: corantes × auxiliares (químicos).
 * O Relatório 12 não traz grupo de produto, então a linha sai do nome:
 * corantes são as marcas HANIERCRON (reativos), HANIERSPERSE (dispersos), HANIERDIRECT (diretos)
 * e os pretos vendidos pelo nome (PRETO ENXOFRE, PRETO ACIDO...). Todo o resto é auxiliar.
 */
import type { Prisma } from "@prisma/client";

export type Linha = "corantes" | "auxiliares";
export const LINHAS: Record<Linha, string> = { corantes: "Corantes", auxiliares: "Auxiliares" };

/** Começo do nome que marca um corante. "RED 20xx" não entra: é auxiliar, não cor. */
export const PREFIXOS_CORANTE = ["HANIER", "PRETO ", "AMARELO ", "AZUL ", "VERMELHO ", "MARINHO ", "LARANJA ", "TURQUESA ", "RUBI ", "BORDO ", "ESCARLATE ", "VIOLETA ", "VERDE ", "MARROM "];

/** Dica "como é calculado" do filtro de linha. */
export const EXPLICA_LINHA = "corantes = produtos HANIERCRON, HANIERSPERSE, HANIERDIRECT e os pretos vendidos pelo nome, como PRETO ENXOFRE; auxiliares = todo o resto. A linha sai do nome do produto no Relatório 12";

export const lerLinha = (s?: string | null): Linha | null => (s === "corantes" || s === "auxiliares" ? s : null);

export function ehCorante(descricao: string): boolean {
  const d = descricao.trim().toUpperCase();
  return PREFIXOS_CORANTE.some((p) => d.startsWith(p));
}

export const linhaDoProduto = (descricao: string): Linha => (ehCorante(descricao) ? "corantes" : "auxiliares");

const corante: Prisma.ProdutoWhereInput = {
  OR: PREFIXOS_CORANTE.map((p) => ({ descricao: { startsWith: p, mode: "insensitive" as const } })),
};

/** Filtro do Prisma para venda_mensal / preco_cliente (tabelas com relação `produto`). Sem linha = tudo. */
export function whereLinha(linha: Linha | null | undefined): { produto?: Prisma.ProdutoWhereInput } {
  if (linha === "corantes") return { produto: corante };
  if (linha === "auxiliares") return { produto: { NOT: corante } };
  return {};
}

/** Texto curto para subtítulos ("só corantes"). */
export const textoLinha = (linha: Linha | null | undefined) => (linha ? `só ${LINHAS[linha].toLowerCase()}` : "");
