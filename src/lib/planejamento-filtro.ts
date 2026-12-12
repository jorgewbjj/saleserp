import type { LinhaEstrategia } from "./planejamento";

/** Filtros do Planejamento: os mesmos na tela e nos relatórios (Excel/PDF). */
export interface FiltroPlanejamento {
  /** "todas", "abertas" (sem concluídas/canceladas) ou uma situação. */
  situacao: string;
  /** Vendedor da carteira do cliente ("" = todos, "sem" = sem vendedor). */
  vendedor: string;
  /** Responsável da tarefa ("" = todos, "ninguem" = sem responsável). */
  resp: string;
  q: string;
  /** Quais clientes mostrar na tela: "" = todos, "com" = só com estratégia, "sem" = só sem estratégia. */
  mostrar: string;
}

export const FILTRO_PADRAO: FiltroPlanejamento = { situacao: "todas", vendedor: "", resp: "", q: "", mostrar: "" };
export const FECHADAS = new Set(["CONCLUIDA", "CANCELADA"]);

export const NOME_STATUS: Record<string, string> = {
  A_FAZER: "A fazer", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", PAUSADA: "Pausada", CANCELADA: "Cancelada",
};
export const NOME_PRIORIDADE: Record<string, string> = { BAIXA: "Baixa", MEDIA: "Média", ALTA: "Alta", URGENTE: "Urgente" };

export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function lerFiltro(sp: Record<string, string | string[] | undefined> | URLSearchParams): FiltroPlanejamento {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  return { situacao: get("situacao") || "todas", vendedor: get("vendedor"), resp: get("resp"), q: get("q"), mostrar: ["com", "sem"].includes(get("mostrar")) ? get("mostrar") : "" };
}

export function filtroParaQuery(f: FiltroPlanejamento, ano: number) {
  const p = new URLSearchParams({ ano: String(ano) });
  if (f.situacao !== "todas") p.set("situacao", f.situacao);
  if (f.vendedor) p.set("vendedor", f.vendedor);
  if (f.resp) p.set("resp", f.resp);
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.mostrar) p.set("mostrar", f.mostrar);
  return p.toString();
}

export function passaFiltro(l: LinhaEstrategia, f: FiltroPlanejamento) {
  if (f.situacao === "abertas" && FECHADAS.has(l.status)) return false;
  if (f.situacao !== "todas" && f.situacao !== "abertas" && l.status !== f.situacao) return false;
  if (f.vendedor === "sem" ? l.vendedorId !== null : f.vendedor && l.vendedorId !== f.vendedor) return false;
  if (f.resp === "ninguem" ? l.responsaveis.length > 0 : f.resp && !l.responsaveis.includes(f.resp)) return false;
  const t = normalizar(f.q.trim());
  if (t && !normalizar(`${l.cliente} ${l.titulo} ${l.produto ?? ""} ${l.descricao ?? ""}`).includes(t)) return false;
  return true;
}
