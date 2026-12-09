"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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

const voltar = (tipo: "ok" | "erro", msg: string) => redirect(`/usuarios?${tipo}=${encodeURIComponent(msg)}`);
const senhaFraca = (s: string) => s.length < 8 ? "A senha precisa ter pelo menos 8 caracteres." : null;

/** Cadastra um usuário. Login sem "@" vira login@hanier.local (mesmo padrão dos demais). */
export async function criarUsuario(form: FormData) {
  const { usuario: admin } = await exigir("usuario.gerenciar");
  const nome = String(form.get("nome") ?? "").trim().slice(0, 120);
  let email = String(form.get("email") ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (email && !email.includes("@")) email += "@hanier.local";
  const papel = String(form.get("papel")) as Papel;
  const senha = String(form.get("senha") ?? "");
  if (!nome) voltar("erro", "Informe o nome.");
  if (!/^[a-z0-9._-]+@[a-z0-9.-]+$/.test(email)) voltar("erro", "Login inválido: use letras, números, ponto ou hífen.");
  if (!PAPEIS.includes(papel)) voltar("erro", "Papel inválido.");
  const fraca = senhaFraca(senha);
  if (fraca) voltar("erro", fraca);
  if (await prisma.usuario.findUnique({ where: { email }, select: { id: true } })) voltar("erro", `Já existe um usuário com o login ${email}.`);
  const u = await prisma.usuario.create({ data: { nome, email, papel, senhaHash: await bcrypt.hash(senha, 10) }, select: { id: true } });
  await prisma.auditoria.create({ data: { usuarioId: admin.id, acao: "usuario.criar", entidade: "usuario", entidadeId: u.id, dados: { nome, email, papel } } });
  revalidatePath("/usuarios");
  voltar("ok", `Usuário ${nome} criado. Login: ${email}`);
}

/** O administrador define uma nova senha para o usuário. */
export async function redefinirSenha(form: FormData) {
  const { usuario: admin } = await exigir("usuario.gerenciar");
  const id = String(form.get("id") ?? "");
  const senha = String(form.get("senha") ?? "");
  const fraca = senhaFraca(senha);
  if (fraca) voltar("erro", fraca);
  const u = await prisma.usuario.findUnique({ where: { id }, select: { nome: true } });
  if (!u) voltar("erro", "Usuário não encontrado.");
  await prisma.usuario.update({ where: { id }, data: { senhaHash: await bcrypt.hash(senha, 10) } });
  await prisma.auditoria.create({ data: { usuarioId: admin.id, acao: "usuario.senha", entidade: "usuario", entidadeId: id } });
  voltar("ok", `Senha de ${u!.nome} alterada.`);
}

/**
 * Exclui um usuário. Sem histórico: apaga de vez. Com histórico (importações, amostras, planejamento):
 * marca como excluído, desativa, solta carteira/Telegram e libera o login, mantendo o registro para a auditoria.
 */
export async function excluirUsuario(form: FormData) {
  const { usuario: admin } = await exigir("usuario.gerenciar");
  const id = String(form.get("id") ?? "");
  if (id === admin.id) voltar("erro", "Você não pode excluir o seu próprio usuário.");
  const u = await prisma.usuario.findUnique({
    where: { id },
    select: { nome: true, email: true, papel: true, ativo: true, excluidoEm: true, _count: { select: { importacoes: true, amostras: true, estrategias: true } } },
  });
  if (!u || u.excluidoEm) voltar("erro", "Usuário não encontrado.");
  if (u!.papel === "ADMIN") {
    const outrosAdmins = await prisma.usuario.count({ where: { papel: "ADMIN", ativo: true, excluidoEm: null, id: { not: id } } });
    if (outrosAdmins === 0) voltar("erro", "Não é possível excluir o último administrador.");
  }
  const temHistorico = u!._count.importacoes + u!._count.amostras + u!._count.estrategias > 0;
  if (temHistorico) {
    await prisma.usuario.update({
      where: { id },
      data: {
        ativo: false, excluidoEm: new Date(), vendedorId: null,
        email: `excluido-${id}@excluido.local`, senhaHash: "!",
        telegramChatId: null, telegramNome: null, telegramVinculadoEm: null, telegramCodigo: null, telegramCodigoExpira: null,
        telegramAcessoTotal: false, telegramPerguntaAgenda: false,
      },
    });
  } else {
    await prisma.usuario.delete({ where: { id } });
  }
  await prisma.auditoria.create({
    data: { usuarioId: admin.id, acao: "usuario.excluir", entidade: "usuario", entidadeId: id, dados: { nome: u!.nome, email: u!.email, papel: u!.papel, manteveHistorico: temHistorico } },
  });
  revalidatePath("/usuarios");
  voltar("ok", `Usuário ${u!.nome} excluído.`);
}
