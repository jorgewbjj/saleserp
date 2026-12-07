import type { PrioridadeEstrategia, Prisma, StatusEstrategia } from "@prisma/client";
import { comEscopo, type Escopo } from "./db";
import { nomeCliente } from "@/lib/nome-curto";

export const STATUS_ESTRATEGIA: StatusEstrategia[] = ["A_FAZER", "EM_ANDAMENTO", "CONCLUIDA", "PAUSADA", "CANCELADA"];
export const PRIORIDADES: PrioridadeEstrategia[] = ["BAIXA", "MEDIA", "ALTA", "URGENTE"];

export interface LinhaEstrategia {
  id: string; ano: number; clienteId: string; cliente: string; codigoCliente: string | null; vendedorId: string | null; vendedor: string | null;
  titulo: string; produto: string | null; descricao: string | null;
  status: StatusEstrategia; prioridade: PrioridadeEstrategia; responsaveis: string[];
  prazo: string | null; potencial: number | null; atualizadoEm: string; atualizadoPor: string | null;
}

const selecao = {
  id: true, ano: true, clienteId: true, titulo: true, produto: true, descricao: true, status: true, prioridade: true,
  responsaveis: true, prazo: true, potencial: true, atualizadoEm: true, atualizadoPor: true, criadoEm: true,
  cliente: { select: { razaoSocial: true, nomeCurto: true, codigo: true, vendedorId: true, vendedor: { select: { nome: true } } } },
} satisfies Prisma.EstrategiaSelect;

type Bruta = Prisma.EstrategiaGetPayload<{ select: typeof selecao }>;
const paraLinha = (e: Bruta): LinhaEstrategia => ({
  id: e.id, ano: e.ano, clienteId: e.clienteId, cliente: nomeCliente(e.cliente), codigoCliente: e.cliente.codigo,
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
      case "produto": d.produto = texto(v, 200); break;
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
