import type { Prisma } from "@prisma/client";
import type { Escopo } from "./db";
import { normalizarNome } from "./importacao/texto";

/**
 * Acha o cliente pelo nome (razão social, fantasia ou nome curto, sem acento/maiúscula) ou cria um novo.
 * Cliente novo fica na carteira de quem lançou (se for vendedor); o admin pode alocar depois em Clientes.
 */
export async function clientePorNomeOuNovo(
  tx: Prisma.TransactionClient, nome: string, escopo: Escopo, vendedorDoUsuario: string | null,
) {
  const alvo = normalizarNome(nome);
  const todos = await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, vendedorId: true } });
  // Razão social primeiro; o nome curto só vale se não houver razão social igual
  const achado = todos.find((c) => normalizarNome(c.razaoSocial) === alvo)
    ?? todos.find((c) => (c.nomeFantasia && normalizarNome(c.nomeFantasia) === alvo) || (c.nomeCurto && normalizarNome(c.nomeCurto) === alvo));
  if (achado) return { ...achado, novo: false };
  const novo = await tx.cliente.create({
    data: { razaoSocial: nome, vendedorId: escopo.tudo ? null : vendedorDoUsuario },
    select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, vendedorId: true },
  });
  return { ...novo, novo: true };
}
