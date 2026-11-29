"use server";

import { revalidatePath } from "next/cache";
import type { Papel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { PERMISSOES, PERMISSOES_POR_PAPEL } from "@/lib/rbac";

const PAPEIS = Object.keys(PERMISSOES_POR_PAPEL) as Papel[];

export async function salvarUsuario(form: FormData) {
  const { usuario: admin } = await exigir("usuario.gerenciar");
  const id = String(form.get("id"));
  const papel = String(form.get("papel")) as Papel;
  if (!PAPEIS.includes(papel)) throw new Error("Papel inválido");
  const ativo = form.get("ativo") === "on";
  if (id === admin.id && (!ativo || papel !== "ADMIN")) throw new Error("Você não pode remover o próprio acesso de administrador.");
  const marcadas = new Set(form.getAll("perm").map(String).filter((p) => p in PERMISSOES));
  const doPapel = new Set<string>(PERMISSOES_POR_PAPEL[papel]);
  const antes = await prisma.usuario.findUniqueOrThrow({ where: { id }, select: { papel: true, ativo: true, permissoesExtra: true, permissoesRemovidas: true } });
  // Trocou o papel: volta ao pacote padrão do novo papel (as caixas marcadas eram do papel antigo)
  const trocouPapel = papel !== antes.papel;
  const permissoesExtra = trocouPapel ? [] : [...marcadas].filter((p) => !doPapel.has(p));
  const permissoesRemovidas = trocouPapel ? [] : [...doPapel].filter((p) => !marcadas.has(p));

  await prisma.usuario.update({ where: { id }, data: { papel, ativo, permissoesExtra, permissoesRemovidas } });
  await prisma.auditoria.create({
    data: { usuarioId: admin.id, acao: "usuario.permissoes", entidade: "usuario", entidadeId: id, dados: { antes, depois: { papel, ativo, permissoesExtra, permissoesRemovidas } } },
  });
  revalidatePath("/usuarios");
}
