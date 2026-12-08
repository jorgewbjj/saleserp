import { lerValorBR } from "@/lib/importacao/texto";

/** Chave do campo de meta no formulário: "m-<mes>-<vendedorId | empresa>". */
export const EMPRESA = "empresa";
export const campoMeta = (mes: number, quem: string | null) => `m-${mes}-${quem ?? EMPRESA}`;

/** Valor para mostrar no campo: "11.433.000,00" (vazio quando não há meta). */
export function valorCampo(v: number | null | undefined) {
  if (v === null || v === undefined) return "";
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface MetaLida { mes: number; vendedorId: string | null; valor: number | null }

/**
 * Lê os 12 meses x (empresa + vendedores) do formulário.
 * Campo vazio ou zero = sem meta (apaga). Valor inválido entra em `erros`.
 */
export function lerMetasForm(get: (nome: string) => string | null, vendedorIds: string[]) {
  const metas: MetaLida[] = [];
  const erros: string[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    for (const quem of [null, ...vendedorIds]) {
      const bruto = (get(campoMeta(mes, quem)) ?? "").trim();
      if (bruto === "") { metas.push({ mes, vendedorId: quem, valor: null }); continue; }
      const v = lerValorBR(bruto);
      if (v === null || v < 0 || v > 1e12) { erros.push(`${String(mes).padStart(2, "0")}: "${bruto.slice(0, 20)}"`); continue; }
      metas.push({ mes, vendedorId: quem, valor: v === 0 ? null : Math.round(v * 100) / 100 });
    }
  }
  return { metas, erros };
}
