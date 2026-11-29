import type { Papel } from "@prisma/client";
import { prisma, type Escopo } from "./db";
import { ESCOPO_POR_PAPEL } from "./rbac";

/** Calcula o escopo de carteira de um usuário a partir do papel. */
export async function escopoDoUsuario(u: {
  id: string;
  papel: Papel;
  vendedorId: string | null;
}): Promise<Escopo> {
  const tipo = ESCOPO_POR_PAPEL[u.papel];
  if (tipo === "TUDO") return { tudo: true };
  if (tipo === "CARTEIRA") return { tudo: false, vendedorIds: u.vendedorId ? [u.vendedorId] : [] };
  // EQUIPE: vendedores das equipes que o gerente gerencia (+ ele mesmo, se também vende)
  const vendedores = await prisma.vendedor.findMany({
    where: { equipe: { gerenteId: u.id } },
    select: { id: true },
  });
  const ids = vendedores.map((v) => v.id);
  if (u.vendedorId) ids.push(u.vendedorId);
  return { tudo: false, vendedorIds: ids };
}
