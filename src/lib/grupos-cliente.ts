/**
 * Grupo de clientes: razões sociais diferentes que são a mesma empresa (cadastro em Clientes > Grupos).
 * Onde os clientes são somados (Planejamento, ranking de clientes), os do mesmo grupo viram uma linha só.
 * Sem dependências de servidor: usado também nas telas.
 */

/** Texto do grupo como é guardado: espaços arrumados, até 60 caracteres; vazio = sem grupo. */
export function limparGrupo(v: unknown): string | null {
  const t = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return t || null;
}

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Chave de agrupamento: o grupo (sem diferença de maiúscula/acento) ou o próprio cliente. */
export const chaveCliente = (c: { id: string; grupo?: string | null }) => {
  const g = c.grupo ? normalizar(c.grupo) : "";
  return g ? `g:${g}` : c.id;
};

/**
 * Soma valores por grupo (vários lançamentos por cliente podem vir). `principal` = cliente do grupo com o maior valor
 * (é ele que abre ao tocar e recebe as estratégias novas do grupo).
 */
export function somarPorGrupo<C extends { id: string; grupo?: string | null }>(
  linhas: { clienteId: string; valor: number }[], clientes: Map<string, C>,
) {
  const porCliente = new Map<string, number>();
  for (const l of linhas) porCliente.set(l.clienteId, (porCliente.get(l.clienteId) ?? 0) + l.valor);
  const m = new Map<string, { chave: string; principal: string; membros: string[]; valor: number }>();
  const maior = new Map<string, number>();
  for (const [id, valor] of porCliente) {
    const c = clientes.get(id);
    const chave = c ? chaveCliente(c) : id;
    const g = m.get(chave) ?? { chave, principal: id, membros: [], valor: 0 };
    g.membros.push(id);
    g.valor += valor;
    if (valor > (maior.get(chave) ?? -Infinity)) { maior.set(chave, valor); g.principal = id; }
    m.set(chave, g);
  }
  return m;
}
