/**
 * Consulta livre ao banco, só para quem tem "acesso total" no bot (opção que o admin liga
 * por usuário na tela Telegram). Travas:
 * - transação SOMENTE LEITURA, com tempo máximo e no máximo 200 linhas;
 * - um único SELECT/WITH, sem ponto e vírgula no meio;
 * - só tabelas comerciais: usuários, senhas, auditoria, configuração e registros do bot ficam de fora.
 */
import { Prisma } from "@prisma/client";
import { comEscopo } from "../db";

/** Tabelas que a consulta livre pode ler. */
export const TABELAS_LIVRES = [
  "vendedor", "cliente", "contato", "produto", "nota_fiscal", "programacao", "meta", "dia_nao_util",
  "agenda_visita", "cotacao_dolar", "historico_diario", "historico_mensal", "venda_mensal",
  "preco_cliente", "total_relatorio", "amostra", "estrategia",
] as const;

const PROIBIDAS = [
  "usuario", "importacao", "auditoria", "telegram_envio", "configuracao", "ia_pergunta", "_prisma_migrations",
  "senha", "pg_", "information_schema", "set_config", "current_setting", "dblink", "lo_", "copy", "into",
  "for update", "for share", "nextval", "setval", "txid", "advisory",
];

export const MAX_LINHAS = 200;

/** Valida a consulta. Devolve o motivo da recusa ou null se pode rodar. */
export function validarSql(sql: string): string | null {
  const q = sql.trim().replace(/;\s*$/, "");
  if (!q) return "Consulta vazia.";
  if (q.length > 4000) return "Consulta longa demais.";
  if (!/^(select|with)\b/i.test(q)) return "Só consultas SELECT (ou WITH ... SELECT).";
  if (q.includes(";")) return "Só uma consulta por vez.";
  if (/--|\/\*/.test(q)) return "Sem comentários na consulta.";
  const baixa = q.toLowerCase();
  for (const p of PROIBIDAS) {
    const re = !/^[a-z_]+$/.test(p) ? null : p.endsWith("_") ? new RegExp(`\\b${p}`) : new RegExp(`\\b${p}\\b`);
    if (re ? re.test(baixa) : baixa.includes(p)) return `A consulta usa algo não liberado (${p}). Use só as tabelas comerciais.`;
  }
  return null;
}

const paraJson = (v: unknown): unknown => {
  if (typeof v === "bigint") return Number(v);
  if (v instanceof Prisma.Decimal) return Number(v);
  if (v instanceof Date) return v.toISOString().slice(0, v.getUTCHours() || v.getUTCMinutes() ? 16 : 10);
  if (Array.isArray(v)) return v.map(paraJson);
  return v;
};

/** Roda a consulta com escopo da empresa toda, só leitura. */
export async function rodarSql(sql: string) {
  const motivo = validarSql(sql);
  if (motivo) return { erro: motivo };
  const q = sql.trim().replace(/;\s*$/, "");
  try {
    const linhas = await comEscopo({ tudo: true }, async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '8s'");
      return tx.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT * FROM (${q}) AS consulta LIMIT ${MAX_LINHAS + 1}`);
    }, 15_000);
    const cortado = linhas.length > MAX_LINHAS;
    const dados = linhas.slice(0, MAX_LINHAS).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, paraJson(v)])));
    return { linhas: dados, total_linhas: dados.length, ...(cortado ? { aviso: `Mostrando só ${MAX_LINHAS} linhas: agrupe ou filtre mais.` } : {}) };
  } catch (e) {
    const m = (e as Error).message;
    const pg = m.match(/(?:ERROR|Message):?\s*`?([^`\n]+)/)?.[1] ?? m;
    return { erro: `Erro do banco: ${pg.slice(0, 300)}` };
  }
}

/** Colunas das tabelas liberadas, em formato curto, para a IA montar a consulta. */
export async function esquemaLivre() {
  const cols = await comEscopo({ tudo: true }, (tx) => tx.$queryRaw<{ t: string; c: string; tipo: string }[]>`
    SELECT table_name AS t, column_name AS c, data_type AS tipo FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ANY(${[...TABELAS_LIVRES]}::text[])
    ORDER BY table_name, ordinal_position`);
  const curto = (tipo: string) => tipo.replace("character varying", "texto").replace("text", "texto").replace("timestamp without time zone", "data_hora")
    .replace("timestamp with time zone", "data_hora").replace("numeric", "num").replace("integer", "int").replace("boolean", "bool").replace("USER-DEFINED", "enum").replace("ARRAY", "lista");
  const por = new Map<string, string[]>();
  for (const x of cols) por.set(x.t, [...(por.get(x.t) ?? []), `${x.c} ${curto(x.tipo)}`]);
  return {
    tabelas: Object.fromEntries(por),
    notas: [
      "venda_mensal = faturado (Relatório 12) por cliente x produto x ano/mes, valor sem IPI; é a fonte do faturado.",
      "programacao = programado (pedidos em aberto); só status PREVISTO está a faturar. Nunca conta como atingido.",
      "meta por vendedor e ano/mes. Atingido = faturado ÷ meta.",
      "cliente.nome_curto = nome usado pela equipe (ex.: \"JH\"); mostre COALESCE(nome_curto, razao_social) e busque nos dois.",
      "Ligações: cliente.vendedor_id -> vendedor.id; venda_mensal.cliente_id -> cliente.id; venda_mensal.produto_id -> produto.id.",
    ],
  };
}
