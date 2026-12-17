import type { AreaProjeto, Prisma, StatusEstrategia, TipoProjeto } from "@prisma/client";
import { comEscopo, type Escopo } from "./db";
import { STATUS_ESTRATEGIA } from "./planejamento";
import { nomeCliente } from "./nome-curto";

/**
 * Projetos do ano da empresa toda, no Planejamento: "Projetos de produtos" (área PRODUTO: produtos a desenvolver ou estudar)
 * e "Projetos comerciais" (área COMERCIAL: os clientes grandes do ano, em ordem de prioridade).
 */
export const TIPOS_PROJETO: TipoProjeto[] = ["PRODUTO_NOVO", "DESENVOLVIMENTO", "ESTUDO", "MELHORIA", "OUTRO"];

/** Canal do tempo real: projetos de produtos e comerciais têm telas separadas. */
export const canalProjetos = (area: string | null, ano: number) => `${area === "COMERCIAL" ? "comerciais" : "projetos"}:${ano}`;

export interface LinhaProjeto {
  id: string; ano: number; titulo: string; tipo: TipoProjeto; produto: string | null; clientes: string | null; descricao: string | null;
  status: StatusEstrategia; responsaveis: string[]; prazo: string | null; potencial: number | null;
  atualizadoEm: string; atualizadoPor: string | null;
  area: AreaProjeto; clienteId: string | null; cliente: string | null; ordem: number;
  /** Projetos comerciais: faturado (Relatório 12) do cliente, com o grupo somado, no ano anterior e no ano do plano. Só para quem vê faturamento. */
  fat: { anterior: number; ano: number } | null;
}

const selecao = {
  id: true, ano: true, titulo: true, tipo: true, produto: true, clientes: true, descricao: true, status: true,
  responsaveis: true, prazo: true, potencial: true, atualizadoEm: true, atualizadoPor: true,
  area: true, clienteId: true, clienteNome: true, ordem: true,
} satisfies Prisma.ProjetoAnoSelect;

type Bruto = Prisma.ProjetoAnoGetPayload<{ select: typeof selecao }>;
const paraLinha = ({ clienteNome, ...p }: Bruto, fat: LinhaProjeto["fat"] = null): LinhaProjeto => ({
  ...p, cliente: clienteNome, fat, prazo: p.prazo ? p.prazo.toISOString().slice(0, 10) : null, potencial: p.potencial === null ? null : Number(p.potencial),
  atualizadoEm: p.atualizadoEm.toISOString(),
});

/** Faturado (Relatório 12) por cliente do projeto no ano anterior e no ano do plano; clientes do mesmo grupo somados. */
async function faturados(tx: Prisma.TransactionClient, ps: Bruto[]) {
  const r = new Map<string, LinhaProjeto["fat"]>();
  const ids = [...new Set(ps.map((p) => p.clienteId).filter((x): x is string => !!x))];
  if (!ids.length) return r;
  const anos = [...new Set(ps.flatMap((p) => [p.ano - 1, p.ano]))];
  const proprios = await tx.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, grupo: true } });
  const grupos = [...new Set(proprios.map((c) => c.grupo).filter((g): g is string => !!g))];
  const doGrupo = grupos.length ? await tx.cliente.findMany({ where: { grupo: { in: grupos } }, select: { id: true, grupo: true } }) : [];
  const membros = new Map(proprios.map((c) => [c.id, c.grupo ? doGrupo.filter((x) => x.grupo === c.grupo).map((x) => x.id) : [c.id]]));
  const todos = [...new Set([...membros.values()].flat())];
  const vendas = await tx.vendaMensal.groupBy({ by: ["clienteId", "ano"], where: { clienteId: { in: todos }, ano: { in: anos } }, _sum: { valor: true } });
  const soma = (cs: string[], ano: number) => vendas.filter((v) => v.ano === ano && cs.includes(v.clienteId)).reduce((s, v) => s + Number(v._sum.valor ?? 0), 0);
  for (const p of ps) {
    const cs = p.clienteId ? membros.get(p.clienteId) : undefined;
    if (cs) r.set(p.id, { anterior: soma(cs, p.ano - 1), ano: soma(cs, p.ano) });
  }
  return r;
}

export async function listarProjetos(escopo: Escopo, ano: number, area: AreaProjeto = "PRODUTO", verValores = false) {
  return comEscopo(escopo, async (tx) => {
    const ps = await tx.projetoAno.findMany({ where: { ano, area }, select: selecao, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] });
    const fat = verValores && area === "COMERCIAL" ? await faturados(tx, ps) : new Map();
    return ps.map((p) => paraLinha(p, fat.get(p.id) ?? null));
  });
}

export async function criarProjeto(escopo: Escopo, usuario: { id: string; nome: string }, ano: number, tipo: TipoProjeto, area: AreaProjeto = "PRODUTO") {
  return comEscopo(escopo, async (tx) => {
    // Novo projeto comercial entra no fim do ranking
    const ultimo = await tx.projetoAno.aggregate({ where: { ano, area }, _max: { ordem: true } });
    return paraLinha(await tx.projetoAno.create({
      data: { ano, area, tipo, titulo: "", ordem: (ultimo._max.ordem ?? 0) + 1, criadoPorId: usuario.id, atualizadoPor: usuario.nome }, select: selecao,
    }));
  });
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
      case "clienteId":
        if (v !== null && (typeof v !== "string" || v.length > 40)) return "Cliente inválido.";
        d.clienteId = v as string | null; break;
      case "ordem":
        if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 10_000) return "Ordem inválida.";
        d.ordem = v as number; break;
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

/** Edita um projeto. null = não existe; "cliente" = cliente fora da carteira de quem edita. */
export async function editarProjeto(escopo: Escopo, usuario: { nome: string }, id: string, dados: Prisma.ProjetoAnoUncheckedUpdateInput, verValores = false) {
  return comEscopo(escopo, async (tx) => {
    if (!(await tx.projetoAno.findUnique({ where: { id }, select: { id: true } }))) return null;
    const extra: Prisma.ProjetoAnoUncheckedUpdateInput = {};
    if (typeof dados.clienteId === "string") {
      const c = await tx.cliente.findUnique({ where: { id: dados.clienteId }, select: { razaoSocial: true, nomeCurto: true, grupo: true } });
      if (!c) return "cliente" as const;
      extra.clienteNome = c.grupo ?? nomeCliente(c);
    } else if (dados.clienteId === null) extra.clienteNome = null;
    const p = await tx.projetoAno.update({ where: { id }, data: { ...dados, ...extra, atualizadoPor: usuario.nome }, select: selecao });
    const fat = verValores && p.area === "COMERCIAL" ? await faturados(tx, [p]) : new Map();
    return paraLinha(p, fat.get(p.id) ?? null);
  });
}

export async function excluirProjeto(escopo: Escopo, id: string) {
  return comEscopo(escopo, async (tx) => (await tx.projetoAno.deleteMany({ where: { id } })).count > 0);
}
