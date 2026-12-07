import type { Papel } from "@prisma/client";

/**
 * Catálogo de permissões no formato "modulo.acao".
 * Um papel é só um pacote destas permissões; exceções por usuário
 * ficam em Usuario.permissoesExtra / permissoesRemovidas.
 */
export const PERMISSOES = {
  "painel.ver": "Ver painel de metas e faturamento",
  "cliente.ver": "Ver clientes",
  "cliente.editar": "Criar e editar clientes",
  "carteira.transferir": "Transferir cliente de carteira",
  "faturamento.ver": "Ver notas faturadas",
  "programacao.ver": "Ver programado",
  "programacao.editar": "Lançar e editar programado",
  "meta.ver": "Ver metas",
  "meta.definir": "Definir metas",
  "margem.ver": "Ver custo e margem",
  "importacao.executar": "Importar PDFs do sistema de origem",
  "financeiro.ver": "Ver financeiro",
  "usuario.gerenciar": "Criar usuários e alterar permissões",
  "auditoria.ver": "Ver histórico de alterações",
  "agenda.ver": "Ver a programação semanal (agenda)",
  "agenda.editar": "Editar a agenda de todos que enxerga",
  "agenda.editar_propria": "Editar a própria agenda",
  "equipe.gerenciar": "Cadastrar vendedores e técnicos",
  "telegram.avisar": "Enviar avisos pelo Telegram para a equipe",
} as const;

export type Permissao = keyof typeof PERMISSOES;

const TODAS = Object.keys(PERMISSOES) as Permissao[];

export const PERMISSOES_POR_PAPEL: Record<Papel, readonly Permissao[]> = {
  ADMIN: TODAS,
  DIRETOR: TODAS.filter((p) => p !== "usuario.gerenciar"),
  GERENTE: [
    "painel.ver", "cliente.ver", "cliente.editar", "faturamento.ver",
    "programacao.ver", "programacao.editar", "meta.ver", "margem.ver",
    "agenda.ver", "agenda.editar", "telegram.avisar",
  ],
  VENDEDOR: [
    "painel.ver", "cliente.ver", "cliente.editar", "faturamento.ver",
    "programacao.ver", "meta.ver", "agenda.ver", "agenda.editar_propria",
  ],
  FINANCEIRO: [
    "painel.ver", "cliente.ver", "faturamento.ver", "programacao.ver",
    "meta.ver", "margem.ver", "financeiro.ver", "importacao.executar", "agenda.ver",
  ],
  FATURAMENTO: [
    "cliente.ver", "faturamento.ver", "programacao.ver", "programacao.editar",
    "importacao.executar", "agenda.ver", "agenda.editar",
  ],
};

/** Escopo de dados: quais carteiras o papel enxerga. */
export type TipoEscopo = "TUDO" | "CARTEIRA";

export const ESCOPO_POR_PAPEL: Record<Papel, TipoEscopo> = {
  ADMIN: "TUDO",
  DIRETOR: "TUDO",
  FINANCEIRO: "TUDO",
  FATURAMENTO: "TUDO",
  GERENTE: "TUDO",
  VENDEDOR: "CARTEIRA",
};

export const NOME_PAPEL: Record<Papel, string> = {
  ADMIN: "Administrador",
  DIRETOR: "Diretor",
  GERENTE: "Gerente comercial",
  VENDEDOR: "Vendedor",
  FINANCEIRO: "Financeiro",
  FATURAMENTO: "Faturamento / logística",
};

export interface UsuarioPermissoes {
  papel: Papel;
  permissoesExtra: string[];
  permissoesRemovidas: string[];
}

export function permissoesEfetivas(u: UsuarioPermissoes): Set<Permissao> {
  const set = new Set<Permissao>(PERMISSOES_POR_PAPEL[u.papel]);
  for (const p of u.permissoesExtra) if (p in PERMISSOES) set.add(p as Permissao);
  for (const p of u.permissoesRemovidas) set.delete(p as Permissao);
  return set;
}

export function pode(u: UsuarioPermissoes, p: Permissao): boolean {
  return permissoesEfetivas(u).has(p);
}
