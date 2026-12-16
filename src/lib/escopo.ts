import type { Papel } from "@prisma/client";
import type { Escopo } from "./db";
import { pode } from "./rbac";

/**
 * Escopo de carteira de um usuário. Administrador sempre vê tudo; os demais
 * veem a empresa toda quando têm a permissão "dados.empresa_toda" (vem marcada
 * em Diretor, Gerente, Financeiro e Faturamento e pode ser dada a um Vendedor
 * em Usuários). Sem ela, só a carteira ligada ao usuário.
 */
export async function escopoDoUsuario(u: {
  id: string;
  papel: Papel;
  vendedorId: string | null;
  permissoesExtra: string[];
  permissoesRemovidas: string[];
}): Promise<Escopo> {
  if (u.papel === "ADMIN" || pode(u, "dados.empresa_toda")) return { tudo: true };
  return { tudo: false, vendedorIds: u.vendedorId ? [u.vendedorId] : [] };
}
