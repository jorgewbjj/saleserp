"use server";

import { revalidatePath } from "next/cache";
import type { TipoPessoa } from "@prisma/client";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { normalizarNome } from "@/lib/importacao/texto";

const TIPOS: TipoPessoa[] = ["VENDEDOR", "TECNICO"];

export async function adicionarPessoa(form: FormData) {
  const { usuario } = await exigir("equipe.gerenciar");
  const nome = String(form.get("nome") ?? "").trim().slice(0, 60);
  const tipo = String(form.get("tipo")) as TipoPessoa;
  const equipeId = String(form.get("equipeId") ?? "") || null;
  if (!nome || !TIPOS.includes(tipo)) return;
  let codigo = normalizarNome(nome).replace(/ /g, "_");
  if (await prisma.vendedor.findUnique({ where: { codigo } })) codigo = `${codigo}_${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const ordem = ((await prisma.vendedor.aggregate({ _max: { ordem: true } }))._max.ordem ?? 0) + 1;
  const p = await prisma.vendedor.create({ data: { nome, codigo, tipo, equipeId, ordem } });
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "equipe.adicionar", entidade: "vendedor", entidadeId: p.id, dados: { nome, tipo } } });
  revalidatePath("/equipe");
  revalidatePath("/painel");
  revalidatePath("/");
}

export async function salvarPessoa(form: FormData) {
  const { usuario } = await exigir("equipe.gerenciar");
  const id = String(form.get("id"));
  const tipo = String(form.get("tipo")) as TipoPessoa;
  if (!TIPOS.includes(tipo)) return;
  const dados = {
    nome: String(form.get("nome") ?? "").trim().slice(0, 60) || undefined,
    tipo,
    equipeId: String(form.get("equipeId") ?? "") || null,
    ordem: Number(form.get("ordem")) || 0,
    ativo: form.get("ativo") === "on",
  };
  await prisma.vendedor.update({ where: { id }, data: dados });
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "equipe.editar", entidade: "vendedor", entidadeId: id, dados } });
  revalidatePath("/equipe");
  revalidatePath("/painel");
  revalidatePath("/");
}

/**
 * Exclui a pessoa. Se ela já tem histórico (notas, clientes, metas, programado ou login),
 * apenas desativa: some da agenda, mas os números antigos continuam corretos.
 */
export async function excluirPessoa(form: FormData) {
  const { usuario } = await exigir("equipe.gerenciar");
  const id = String(form.get("id"));
  const p = await prisma.vendedor.findUnique({
    where: { id },
    include: { usuario: { select: { id: true } }, _count: { select: { clientes: true, notas: true, metas: true, programacoes: true } } },
  });
  if (!p) return;
  const temHistorico = !!p.usuario || Object.values(p._count).some((n) => n > 0);
  if (temHistorico) {
    await prisma.vendedor.update({ where: { id }, data: { ativo: false } });
  } else {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.escopo_tudo', '1', true)`;
      await tx.vendedor.delete({ where: { id } }); // agenda apaga junto (cascade)
    });
  }
  await prisma.auditoria.create({
    data: { usuarioId: usuario.id, acao: temHistorico ? "equipe.desativar" : "equipe.excluir", entidade: "vendedor", entidadeId: id, dados: { nome: p.nome } },
  });
  revalidatePath("/equipe");
  revalidatePath("/painel");
  revalidatePath("/");
}
