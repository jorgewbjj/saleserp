import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Cliente Prisma "cru". Tabelas com RLS ficam vazias se usado fora de comEscopo(). */
export const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type Escopo = { tudo: true } | { tudo: false; vendedorIds: string[] };

/**
 * Executa consultas com o escopo de carteira aplicado no PostgreSQL (RLS).
 * Mesmo que uma consulta esqueça um filtro, o banco não devolve linhas
 * de carteiras que o usuário não pode ver.
 */
export async function comEscopo<T>(
  escopo: Escopo,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  timeout = 30_000,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    if (escopo.tudo) {
      await tx.$queryRaw`SELECT set_config('app.escopo_tudo', '1', true)`;
    } else {
      const ids = escopo.vendedorIds.join(",");
      await tx.$queryRaw`SELECT set_config('app.vendedor_ids', ${ids}, true)`;
    }
    return fn(tx);
  }, { timeout, maxWait: 10_000 });
}

/** Escopo total, para tarefas de sistema (seed, importação confirmada por quem tem permissão). */
export const ESCOPO_SISTEMA: Escopo = { tudo: true };
