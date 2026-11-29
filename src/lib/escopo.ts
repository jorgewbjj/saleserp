import type { Papel } from "@prisma/client";
import type { Escopo } from "./db";
import { ESCOPO_POR_PAPEL } from "./rbac";

/** Calcula o escopo de carteira de um usuário a partir do papel. */
export async function escopoDoUsuario(u: {
  id: string;
  papel: Papel;
  vendedorId: string | null;
}): Promise<Escopo> {
  const tipo = ESCOPO_POR_PAPEL[u.papel];
  if (tipo === "TUDO") return { tudo: true };
  return { tudo: false, vendedorIds: u.vendedorId ? [u.vendedorId] : [] };
}
