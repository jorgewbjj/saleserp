"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { apagarCookieSessao, gravarCookieSessao } from "@/lib/sessao";

export async function entrar(_: unknown, form: FormData) {
  let email = String(form.get("email") ?? "").trim().toLowerCase();
  // Aceita só o login (ex.: "haniersul"): completa com o domínio padrão
  if (email && !email.includes("@")) email += "@hanier.local";
  const senha = String(form.get("senha") ?? "");
  const u = await prisma.usuario.findUnique({ where: { email } });
  // Compara mesmo sem usuário para não revelar quais e-mails existem
  const ok = await bcrypt.compare(senha, u?.senhaHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvali");
  if (!u || !u.ativo || !ok) return { erro: "E-mail ou senha incorretos." };
  await gravarCookieSessao(u.id);
  await prisma.auditoria.create({ data: { usuarioId: u.id, acao: "login", entidade: "usuario", entidadeId: u.id } });
  redirect("/");
}

export async function sair() {
  await apagarCookieSessao();
  redirect("/login");
}
