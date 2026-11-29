"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
 * Exclui a pessoa da equipe e mostra o que aconteceu.
 * - Sem vendas, clientes, metas ou programado: apaga de vez (a agenda dela vai junto).
 * - Com esse histórico: só desativa, para os números antigos continuarem certos.
 * - Se ela tinha login: o login é desligado (exceto administradores e você mesmo, que só perdem o vínculo).
 */
export async function excluirPessoa(form: FormData) {
  const { usuario } = await exigir("equipe.gerenciar");
  const id = String(form.get("id"));
  const origem = String(form.get("origem") ?? "") === "/painel" ? "/painel" : "/equipe";
  const p = await prisma.vendedor.findUnique({
    where: { id },
    include: { usuario: { select: { id: true, papel: true } }, _count: { select: { clientes: true, notas: true, metas: true, programacoes: true } } },
  });
  if (!p) redirect(`${origem}?msg=${encodeURIComponent("Essa pessoa já não existe.")}#equipe`);

  const temHistorico = Object.values(p._count).some((n) => n > 0);
  const login = p.usuario;
  const preservaLogin = !!login && (login.id === usuario.id || login.papel === "ADMIN");

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.escopo_tudo', '1', true)`;
    if (login) {
      await tx.usuario.update({
        where: { id: login.id },
        data: preservaLogin ? { vendedorId: null } : { vendedorId: null, ativo: false },
      });
    }
    if (temHistorico) await tx.vendedor.update({ where: { id }, data: { ativo: false } });
    else await tx.vendedor.delete({ where: { id } });
    await tx.auditoria.create({
      data: { usuarioId: usuario.id, acao: temHistorico ? "equipe.desativar" : "equipe.excluir", entidade: "vendedor", entidadeId: id, dados: { nome: p.nome, login: login?.id ?? null } },
    });
  });

  let msg = temHistorico
    ? `${p.nome} foi desativado(a): tem vendas ou clientes no histórico, então sai da agenda mas os números antigos ficam.`
    : `${p.nome} foi excluído(a) da equipe.`;
  if (login) msg += preservaLogin ? " O login continua ativo (administrador)." : " O login dessa pessoa também foi desligado.";
  revalidatePath("/equipe");
  revalidatePath("/painel");
  revalidatePath("/");
  redirect(`${origem}?msg=${encodeURIComponent(msg)}#equipe`);
}
