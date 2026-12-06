import type { Prisma } from "@prisma/client";
import type { Escopo } from "./db";
import { normalizarNome } from "./importacao/texto";

/**
 * Acha o cliente pelo nome (razão social ou fantasia, sem acento/maiúscula) ou cria um novo.
 * Cliente novo fica na carteira de quem lançou (se for vendedor); o admin pode alocar depois em Clientes.
 */
export async function clientePorNomeOuNovo(
  tx: Prisma.TransactionClient, nome: string, escopo: Escopo, vendedorDoUsuario: string | null,
) {
  const alvo = normalizarNome(nome);
  const achado = (await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, vendedorId: true } }))
    .find((c) => normalizarNome(c.razaoSocial) === alvo || (c.nomeFantasia && normalizarNome(c.nomeFantasia) === alvo));
  if (achado) return { ...achado, novo: false };
  const novo = await tx.cliente.create({
    data: { razaoSocial: nome, vendedorId: escopo.tudo ? null : vendedorDoUsuario },
    select: { id: true, razaoSocial: true, nomeFantasia: true, vendedorId: true },
  });
  return { ...novo, novo: true };
}
