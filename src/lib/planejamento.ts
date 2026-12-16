import type { PrioridadeEstrategia, Prisma, StatusEstrategia } from "@prisma/client";
import { comEscopo, type Escopo } from "./db";
import { nomeCliente } from "@/lib/nome-curto";

export const STATUS_ESTRATEGIA: StatusEstrategia[] = ["A_FAZER", "EM_ANDAMENTO", "CONCLUIDA", "PAUSADA", "CANCELADA"];
export const PRIORIDADES: PrioridadeEstrategia[] = ["BAIXA", "MEDIA", "ALTA", "URGENTE"];

export interface LinhaEstrategia {
  id: string; ano: number; clienteId: string; cliente: string; grupo: string | null; codigoCliente: string | null; vendedorId: string | null; vendedor: string | null;
  titulo: string; produto: string | null; descricao: string | null;
  status: StatusEstrategia; prioridade: PrioridadeEstrategia; responsaveis: string[];
  prazo: string | null; potencial: number | null; atualizadoEm: string; atualizadoPor: string | null;
}

const selecao = {
  id: true, ano: true, clienteId: true, titulo: true, produto: true, descricao: true, status: true, prioridade: true,
  responsaveis: true, prazo: true, potencial: true, atualizadoEm: true, atualizadoPor: true, criadoEm: true,
  cliente: { select: { razaoSocial: true, nomeCurto: true, grupo: true, codigo: true, vendedorId: true, vendedor: { select: { nome: true } } } },
} satisfies Prisma.EstrategiaSelect;

type Bruta = Prisma.EstrategiaGetPayload<{ select: typeof selecao }>;
const paraLinha = (e: Bruta): LinhaEstrategia => ({
  id: e.id, ano: e.ano, clienteId: e.clienteId, cliente: nomeCliente(e.cliente), grupo: e.cliente.grupo, codigoCliente: e.cliente.codigo,
  vendedorId: e.cliente.vendedorId, vendedor: e.cliente.vendedor?.nome ?? null, titulo: e.titulo, produto: e.produto, descricao: e.descricao,
  status: e.status, prioridade: e.prioridade, responsaveis: e.responsaveis,
  prazo: e.prazo ? e.prazo.toISOString().slice(0, 10) : null, potencial: e.potencial === null ? null : Number(e.potencial),
  atualizadoEm: e.atualizadoEm.toISOString(), atualizadoPor: e.atualizadoPor,
});

export async function listarEstrategias(escopo: Escopo, ano: number) {
  return comEscopo(escopo, async (tx) =>
    (await tx.estrategia.findMany({ where: { ano }, select: selecao, orderBy: [{ criadoEm: "asc" }] })).map(paraLinha));
}

export async function criarEstrategia(escopo: Escopo, usuario: { id: string; nome: string }, ano: number, clienteId: string, titulo: string) {
  return comEscopo(escopo, async (tx) => {
    const cliente = await tx.cliente.findUnique({ where: { id: clienteId }, select: { vendedorId: true } });
    if (!cliente) return null;
    const e = await tx.estrategia.create({
      data: { ano, clienteId, vendedorId: cliente.vendedorId, titulo, criadoPorId: usuario.id, atualizadoPor: usuario.nome,
        // Por padrão o responsável é o vendedor da carteira do cliente
        responsaveis: cliente.vendedorId ? [cliente.vendedorId] : [] },
      select: selecao,
    });
    return paraLinha(e);
  });
}

/** Valida e converte os campos editáveis vindos da tela. Retorna erro (texto) ou os dados. */
export function lerCampos(c: Record<string, unknown>): Prisma.EstrategiaUncheckedUpdateInput | string {
  const d: Prisma.EstrategiaUncheckedUpdateInput = {};
  const texto = (v: unknown, max: number) => (v === null || v === undefined ? null : String(v).slice(0, max).trim() || null);
  for (const [k, v] of Object.entries(c)) {
    switch (k) {
      case "titulo": { const t = texto(v, 300); d.titulo = t ?? ""; break; }
      case "produto": d.produto = texto(v, 1000); break;
      case "descricao": d.descricao = texto(v, 5000); break;
      case "status": if (!STATUS_ESTRATEGIA.includes(v as StatusEstrategia)) return "Situação inválida."; d.status = v as StatusEstrategia; break;
      case "prioridade": if (!PRIORIDADES.includes(v as PrioridadeEstrategia)) return "Prioridade inválida."; d.prioridade = v as PrioridadeEstrategia; break;
      case "responsaveis": {
        if (!Array.isArray(v) || v.length > 20 || v.some((x) => typeof x !== "string" || x.length > 40)) return "Responsáveis inválidos.";
        d.responsaveis = [...new Set(v as string[])]; break;
      }
      case "prazo":
        if (v && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return "Data inválida.";
        d.prazo = v ? new Date(`${v}T00:00:00Z`) : null; break;
      case "potencial": {
        if (v === null || v === "" || v === undefined) { d.potencial = null; break; }
        const n = Number(v);
        if (!Number.isFinite(n) || Math.abs(n) > 1e11) return "Valor inválido.";
        d.potencial = Math.round(n * 100) / 100; break;
      }
      default: return `Campo desconhecido: ${k}`;
    }
  }
  return d;
}

export async function editarEstrategia(escopo: Escopo, usuario: { nome: string }, id: string, dados: Prisma.EstrategiaUncheckedUpdateInput) {
  return comEscopo(escopo, async (tx) => {
    if (!(await tx.estrategia.findUnique({ where: { id }, select: { id: true } }))) return null;
    return paraLinha(await tx.estrategia.update({ where: { id }, data: { ...dados, atualizadoPor: usuario.nome }, select: selecao }));
  });
}

export async function excluirEstrategia(escopo: Escopo, id: string) {
  return comEscopo(escopo, async (tx) => (await tx.estrategia.deleteMany({ where: { id } })).count > 0);
}

/** Estratégias filtradas + nomes da equipe, para os relatórios (Excel/PDF). */
export async function dadosRelatorio(escopo: Escopo, ano: number, passa: (l: LinhaEstrategia) => boolean) {
  const [linhas, equipe] = await Promise.all([
    listarEstrategias(escopo, ano),
    comEscopo(escopo, (tx) => tx.vendedor.findMany({ orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } })),
  ]);
  const nomes = new Map(equipe.map((e) => [e.id, e.nome]));
  // Agrupado por vendedor da carteira (ordem da Equipe, "sem vendedor" por último) e depois por cliente
  const ordem = new Map(equipe.map((e, i) => [e.id, i]));
  const pos = (l: LinhaEstrategia) => (l.vendedorId ? ordem.get(l.vendedorId) ?? 1e5 : 1e6);
  const filtradas = linhas.filter(passa).sort((a, b) => pos(a) - pos(b) || a.cliente.localeCompare(b.cliente));
  return { linhas: filtradas, nomeDe: (id: string) => nomes.get(id) ?? "?" };
}

/** Cliente da base do Planejamento: comprou no Relatório 12 (matriz ou Filial 2) em algum dos 2 anos antes do plano. */
export interface ClienteBase {
  id: string; nome: string; grupo: string | null; vendedorId: string | null; vendedor: string | null;
  /** Faturado (Relatório 12, sem IPI) por ano: { 2022: x, …, 2026: y } (anos de `anosFat` + ano-2 e ano-1). */
  fat: Record<number, number>;
  /** Mesmos meses nos dois anos (jan até `ateMes`), para o crescimento: [ano-1, ano-2]. */
  comp: [number, number];
  /** Margem (MLR) ponderada pelo valor vendido em `anoMargem`: [Σ mlr × valor, Σ valor] (soma por grupo no cartão). */
  margem: [number, number];
}

/**
 * Último mês comparável do crescimento ano-1 × ano-2: dezembro se ano-1 já fechou; senão o último mês completo
 * de ano-1 (o mês corrente fica de fora). 0 = nada a comparar ainda.
 */
export function ateMesComparavel(ano: number, hoje: Date) {
  const a = hoje.getUTCFullYear(), m = hoje.getUTCMonth() + 1;
  if (ano - 1 < a) return 12;
  if (ano - 1 > a) return 0;
  return m - 1;
}

/** Anos de faturado mostrados em cada cliente do Planejamento: o ano atual e os 4 anteriores (ex.: 2022–2026). */
export function anosFaturadoPlanejamento(hoje: Date) {
  const a = hoje.getUTCFullYear();
  return [a - 4, a - 3, a - 2, a - 1, a];
}

/**
 * Todos os clientes que aparecem no Relatório 12 nos anos `ano-2` e `ano-1` (ex.: 2025 e 2026 para o plano de 2027),
 * com o faturado de cada ano de `anosFat` (e de ano-2/ano-1).
 */
export async function clientesBase(escopo: Escopo, ano: number, ateMes: number, anosFat: number[] = [], anoMargem: number | null = null): Promise<ClienteBase[]> {
  return comEscopo(escopo, async (tx) => {
    const anos = [...new Set([ano - 2, ano - 1, ...anosFat])];
    const vendas = await tx.vendaMensal.groupBy({ by: ["clienteId", "ano", "mes"], where: { ano: { in: anos } }, _sum: { valor: true } });
    // Margem: MLR mais recente de cada cliente × produto (a última data base em que o par apareceu no Relatório 12,
    // que só traz quem comprou nos meses do relatório), ponderado pelo valor vendido no ano `anoMargem`
    const margem = new Map<string, [number, number]>();
    if (anoMargem !== null) {
      const vendidos = await tx.vendaMensal.groupBy({ by: ["clienteId", "produtoId"], where: { ano: anoMargem }, _sum: { valor: true } });
      const ids = [...new Set(vendidos.map((v) => v.clienteId))];
      const precos = ids.length
        ? await tx.$queryRaw<{ clienteId: string; produtoId: string; mlr: number }[]>`
          SELECT DISTINCT ON (cliente_id, produto_id) cliente_id AS "clienteId", produto_id AS "produtoId", mlr::float8 AS mlr
          FROM preco_cliente WHERE mlr IS NOT NULL AND cliente_id = ANY(${ids}) ORDER BY cliente_id, produto_id, data DESC`
        : [];
      const mlr = new Map(precos.map((p) => [`${p.clienteId}|${p.produtoId}`, Number(p.mlr)]));
      for (const v of vendidos) {
        const m = mlr.get(`${v.clienteId}|${v.produtoId}`), peso = Number(v._sum.valor ?? 0);
        if (m === undefined || peso <= 0) continue;
        const a = margem.get(v.clienteId) ?? [0, 0];
        a[0] += m * peso; a[1] += peso;
        margem.set(v.clienteId, a);
      }
    }
    const ids = [...new Set(vendas.filter((v) => v.ano === ano - 2 || v.ano === ano - 1).map((v) => v.clienteId))];
    const clientes = await tx.cliente.findMany({
      where: { id: { in: ids } },
      select: { id: true, razaoSocial: true, nomeCurto: true, grupo: true, vendedorId: true, vendedor: { select: { nome: true } } },
    });
    const fat = new Map<string, Record<number, number>>();
    const comp = new Map<string, [number, number]>();
    for (const v of vendas) {
      const valor = Number(v._sum.valor ?? 0);
      const f = fat.get(v.clienteId) ?? { [ano - 2]: 0, [ano - 1]: 0 };
      f[v.ano] = (f[v.ano] ?? 0) + valor;
      fat.set(v.clienteId, f);
      if (v.mes <= ateMes && (v.ano === ano - 1 || v.ano === ano - 2)) {
        const c = comp.get(v.clienteId) ?? [0, 0];
        c[v.ano === ano - 1 ? 0 : 1] += valor;
        comp.set(v.clienteId, c);
      }
    }
    return clientes.map((c) => ({
      id: c.id, nome: nomeCliente(c), grupo: c.grupo, vendedorId: c.vendedorId, vendedor: c.vendedor?.nome ?? null,
      fat: fat.get(c.id) ?? { [ano - 2]: 0, [ano - 1]: 0 }, comp: comp.get(c.id) ?? [0, 0], margem: margem.get(c.id) ?? [0, 0],
    }));
  });
}
