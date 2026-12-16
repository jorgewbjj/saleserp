import type { Prisma, StatusEstrategia, TipoProjeto } from "@prisma/client";
import { comEscopo, type Escopo } from "./db";
import { STATUS_ESTRATEGIA } from "./planejamento";

/** Projetos do ano (Planejamento > Projetos do ano): produtos a desenvolver ou estudar, da empresa toda. */
export const TIPOS_PROJETO: TipoProjeto[] = ["PRODUTO_NOVO", "DESENVOLVIMENTO", "ESTUDO", "MELHORIA", "OUTRO"];

export interface LinhaProjeto {
  id: string; ano: number; titulo: string; tipo: TipoProjeto; produto: string | null; clientes: string | null; descricao: string | null;
  status: StatusEstrategia; responsaveis: string[]; prazo: string | null; potencial: number | null;
  atualizadoEm: string; atualizadoPor: string | null;
}

const selecao = {
  id: true, ano: true, titulo: true, tipo: true, produto: true, clientes: true, descricao: true, status: true,
  responsaveis: true, prazo: true, potencial: true, atualizadoEm: true, atualizadoPor: true,
} satisfies Prisma.ProjetoAnoSelect;

const paraLinha = (p: Prisma.ProjetoAnoGetPayload<{ select: typeof selecao }>): LinhaProjeto => ({
  ...p, prazo: p.prazo ? p.prazo.toISOString().slice(0, 10) : null, potencial: p.potencial === null ? null : Number(p.potencial),
  atualizadoEm: p.atualizadoEm.toISOString(),
});

export async function listarProjetos(escopo: Escopo, ano: number) {
  return comEscopo(escopo, async (tx) =>
    (await tx.projetoAno.findMany({ where: { ano }, select: selecao, orderBy: [{ criadoEm: "asc" }] })).map(paraLinha));
}

export async function criarProjeto(escopo: Escopo, usuario: { id: string; nome: string }, ano: number, tipo: TipoProjeto) {
  return comEscopo(escopo, async (tx) => paraLinha(await tx.projetoAno.create({
    data: { ano, tipo, titulo: "", criadoPorId: usuario.id, atualizadoPor: usuario.nome }, select: selecao,
  })));
}

/** Valida e converte os campos editáveis vindos da tela. Retorna erro (texto) ou os dados. */
export function lerCamposProjeto(c: Record<string, unknown>): Prisma.ProjetoAnoUncheckedUpdateInput | string {
  const d: Prisma.ProjetoAnoUncheckedUpdateInput = {};
  const texto = (v: unknown, max: number) => (v === null || v === undefined ? null : String(v).slice(0, max).trim() || null);
  for (const [k, v] of Object.entries(c)) {
    switch (k) {
      case "titulo": d.titulo = texto(v, 300) ?? ""; break;
      case "produto": d.produto = texto(v, 1000); break;
      case "clientes": d.clientes = texto(v, 300); break;
      case "descricao": d.descricao = texto(v, 5000); break;
      case "tipo": if (!TIPOS_PROJETO.includes(v as TipoProjeto)) return "Tipo inválido."; d.tipo = v as TipoProjeto; break;
      case "status": if (!STATUS_ESTRATEGIA.includes(v as StatusEstrategia)) return "Situação inválida."; d.status = v as StatusEstrategia; break;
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

export async function editarProjeto(escopo: Escopo, usuario: { nome: string }, id: string, dados: Prisma.ProjetoAnoUncheckedUpdateInput) {
  return comEscopo(escopo, async (tx) => {
    if (!(await tx.projetoAno.findUnique({ where: { id }, select: { id: true } }))) return null;
    return paraLinha(await tx.projetoAno.update({ where: { id }, data: { ...dados, atualizadoPor: usuario.nome }, select: selecao }));
  });
}

export async function excluirProjeto(escopo: Escopo, id: string) {
  return comEscopo(escopo, async (tx) => (await tx.projetoAno.deleteMany({ where: { id } })).count > 0);
}
