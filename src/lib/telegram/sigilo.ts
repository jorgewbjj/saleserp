/**
 * Sigilo de valores para TÉCNICOS e LABORATÓRIO no Telegram (pedido do Jorge, 2026-12-07 e 2026-12-11).
 *
 * Não depende de "treinar" a IA: são travas no servidor, em camadas.
 * 1. consultas.ts tira as permissões de valores do contexto (e o acesso total não desfaz isso).
 * 2. Ferramentas da IA que só existem para valores ficam bloqueadas para eles, seja qual for a permissão.
 * 3. O que as outras ferramentas devolvem passa por tirarValores(): some qualquer campo de R$, preço,
 *    faturado, margem, meta, potencial, custo etc. antes de chegar à IA.
 * 4. A resposta final da IA passa por respostaSemValores(): se aparecer valor em dinheiro, ela é trocada
 *    pela recusa educada.
 */
import type { Permissao } from "../rbac";

/** Tipos da Equipe que nunca veem valores no bot. */
export const TIPOS_SEM_VALORES = ["TECNICO", "LABORATORIO"] as const;
export const semValoresPorTipo = (tipo: string | null | undefined) =>
  !!tipo && (TIPOS_SEM_VALORES as readonly string[]).includes(tipo);

/** Permissões que dão acesso a valores: sempre retiradas de técnico e laboratório. */
export const PERMISSOES_DE_VALORES: Permissao[] = ["painel.ver", "faturamento.ver", "programacao.ver", "meta.ver", "margem.ver", "financeiro.ver"];

/** Ferramentas da IA proibidas para técnico/laboratório mesmo que alguma permissão escape. */
export const FERRAMENTAS_PROIBIDAS = new Set([
  "resumo_meta_mes", "faturado_por_mes", "ranking_clientes", "clientes_parados", "ranking_produtos",
  "produtos_do_cliente", "clientes_do_produto", "programado", "esquema_banco", "consulta_sql",
]);

export const RECUSA_VALORES =
  "🔒 Essa informação envolve valores (preços, faturamento, margens ou metas) e não pode ser passada para técnicos e laboratório. Posso ajudar com agenda, amostras, clientes, contatos e produtos (sem valores).";

/** Campos que carregam dinheiro ou indicadores comerciais sigilosos. */
const CAMPO_SIGILOSO = /valor|fatur|pre[cç]o|margem|mlr|meta|potencial|custo|total|ticket|forecast|atingid|receita|venda|lucro|comiss|r\$|prazo_pagamento|prazo_medio|variacao|crescimento|queda|financeir|programado/i;

/** Remove, em qualquer profundidade, os campos sigilosos de um resultado de ferramenta. */
export function tirarValores<T>(dado: T): T {
  if (Array.isArray(dado)) return dado.map((x) => tirarValores(x)) as T;
  if (dado && typeof dado === "object" && !(dado instanceof Date)) {
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dado as Record<string, unknown>)) {
      if (CAMPO_SIGILOSO.test(k)) continue;
      r[k] = tirarValores(v);
    }
    return r as T;
  }
  if (typeof dado === "string" && DINHEIRO.test(dado)) return "(valor oculto)" as T;
  return dado;
}

/** R$ 1.234,56 · US$ 10 · 1.234,56 reais · 10 mil reais */
const DINHEIRO = /(R|US)\$\s*-?\d|\d[\d.,]*\s*(mil|milh[õo]es|mi|bi)?\s*(reais|d[óo]lares)\b/i;

/** A resposta final para técnico/laboratório não pode ter dinheiro nem falar de margem/MLR com número. */
export function respostaSemValores(texto: string): string {
  if (DINHEIRO.test(texto)) return RECUSA_VALORES;
  if (/\b(margem|mlr|markup)\b[^\n]{0,40}\d/i.test(texto)) return RECUSA_VALORES;
  return texto;
}
