"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { token } from "@/lib/telegram/api";
import { AVISOS, enviarRegistrado } from "@/lib/telegram/avisos";
import { esc, minutosDe } from "@/lib/telegram/formato";
import { desvincular, gerarCodigo } from "@/lib/telegram/vinculo";

const voltar = (tipo: "ok" | "erro", msg: string): never => redirect(`/telegram?${tipo}=${encodeURIComponent(msg)}`);

export async function gerarMeuCodigo() {
  const { usuario } = await exigir();
  if (!token()) voltar("erro", "O bot do Telegram ainda não foi configurado no servidor.");
  await gerarCodigo(usuario.id);
  revalidatePath("/telegram");
  redirect("/telegram");
}

export async function desligarMeuTelegram() {
  const { usuario } = await exigir();
  await desvincular(usuario.id, usuario.id);
  revalidatePath("/telegram");
  voltar("ok", "Telegram desligado.");
}

export async function salvarMeusAvisos(form: FormData) {
  const { usuario } = await exigir();
  const ligados = new Set(form.getAll("aviso").map(String));
  const desligados = AVISOS.map((a) => a.id).filter((id) => !ligados.has(id));
  await prisma.usuario.update({ where: { id: usuario.id }, data: { telegramAvisosDesligados: desligados } });
  revalidatePath("/telegram");
  voltar("ok", "Avisos salvos.");
}

/** Aviso manual para pessoas escolhidas (só quem tem o Telegram ligado recebe). */
export async function enviarAvisoManual(form: FormData) {
  const { usuario } = await exigir("telegram.avisar");
  const texto = String(form.get("texto") ?? "").trim().slice(0, 3000);
  const ids = [...new Set(form.getAll("para").map(String))];
  if (!texto) voltar("erro", "Escreva o aviso.");
  if (!ids.length) voltar("erro", "Escolha pelo menos uma pessoa.");
  const destinos = await prisma.usuario.findMany({
    where: { id: { in: ids }, ativo: true, telegramChatId: { not: null } },
    select: { id: true, nome: true, telegramChatId: true },
  });
  const html = `📢 <b>Aviso de ${esc(usuario.nome)}</b>\n\n${esc(texto)}`;
  const falhas: string[] = [];
  for (const d of destinos) {
    const erro = await enviarRegistrado({ usuarioId: d.id, chatId: d.telegramChatId! }, "manual", html, { enviadoPorId: usuario.id });
    if (erro) falhas.push(d.nome);
  }
  await prisma.auditoria.create({
    data: { usuarioId: usuario.id, acao: "telegram.aviso", entidade: "telegram", dados: { para: destinos.map((d) => d.nome), falhas, texto } },
  });
  revalidatePath("/telegram");
  const enviados = destinos.length - falhas.length;
  if (falhas.length) voltar("erro", `Enviado para ${enviados}. Não chegou para: ${falhas.join(", ")} (a pessoa pode ter bloqueado o bot).`);
  voltar("ok", `Aviso enviado para ${enviados} ${enviados === 1 ? "pessoa" : "pessoas"}.`);
}

export async function salvarHorarios(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const manha = String(form.get("manha") ?? "").trim();
  const resumo = String(form.get("resumo") ?? "").trim();
  const amostras = String(form.get("amostras") ?? "").trim() || "14:00";
  if (minutosDe(manha) === null || minutosDe(resumo) === null || minutosDe(amostras) === null) voltar("erro", "Horário inválido. Use HH:MM, ex.: 07:30.");
  await prisma.configuracao.upsert({
    where: { chave: "telegram.horarios" },
    create: { chave: "telegram.horarios", valor: { manha, resumo, amostras } },
    update: { valor: { manha, resumo, amostras } },
  });
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "telegram.horarios", entidade: "configuracao", entidadeId: "telegram.horarios", dados: { manha, resumo, amostras } } });
  revalidatePath("/telegram");
  voltar("ok", "Horários salvos.");
}

export async function desligarTelegramDe(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const id = String(form.get("id") ?? "");
  if (!id) voltar("erro", "Usuário não informado.");
  await desvincular(id, usuario.id);
  revalidatePath("/telegram");
  voltar("ok", "Telegram desligado desse usuário.");
}

export async function definirAcessoTotal(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const id = String(form.get("id") ?? "");
  const ligar = form.get("ligar") === "1";
  if (!id) voltar("erro", "Usuário não informado.");
  const u = await prisma.usuario.update({ where: { id }, data: { telegramAcessoTotal: ligar }, select: { nome: true } });
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: ligar ? "telegram.acesso_total.ligar" : "telegram.acesso_total.desligar", entidade: "usuario", entidadeId: id } });
  revalidatePath("/telegram");
  voltar("ok", ligar ? `Acesso total no bot ligado para ${u.nome}.` : `Acesso total no bot desligado para ${u.nome}.`);
}

export async function definirPerguntaAgenda(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const id = String(form.get("id") ?? "");
  const ligar = form.get("ligar") === "1";
  if (!id) voltar("erro", "Usuário não informado.");
  const u = await prisma.usuario.update({ where: { id }, data: { telegramPerguntaAgenda: ligar }, select: { nome: true, vendedorId: true } });
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: ligar ? "telegram.pergunta_agenda.ligar" : "telegram.pergunta_agenda.desligar", entidade: "usuario", entidadeId: id } });
  revalidatePath("/telegram");
  if (ligar && !u.vendedorId) voltar("erro", `${u.nome} não está ligado a uma pessoa da Equipe: ligue em Usuários para a resposta ir para a agenda.`);
  voltar("ok", ligar ? `${u.nome} vai receber a pergunta da programação do dia.` : `Pergunta da programação desligada para ${u.nome}.`);
}
