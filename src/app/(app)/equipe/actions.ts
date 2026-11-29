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
  revalidatePath("/");
}
