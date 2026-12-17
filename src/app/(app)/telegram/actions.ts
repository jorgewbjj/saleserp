"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { enviarTexto, token } from "@/lib/telegram/api";
import { enviarAgendaGrupo, gravarGrupo, lerGrupo } from "@/lib/telegram/agenda-grupo";
import { hojeBR } from "@/lib/datas";
import { AVISOS, enviarRegistrado, gravarRitmoVendedores } from "@/lib/telegram/avisos";
import { esc, minutosDe } from "@/lib/telegram/formato";
import { textosExemploTarefas } from "@/lib/telegram/visitas-pendencias";
import { desvincular, gerarCodigo, VALIDADE_CODIGO_ADMIN_MIN } from "@/lib/telegram/vinculo";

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
  const grupo = String(form.get("grupo") ?? "").trim() || "08:30";
  const visitas = String(form.get("visitas") ?? "").trim() || "08:00";
  if (minutosDe(manha) === null || minutosDe(resumo) === null || minutosDe(amostras) === null || minutosDe(grupo) === null || minutosDe(visitas) === null) voltar("erro", "Horário inválido. Use HH:MM, ex.: 07:30.");
  await prisma.configuracao.upsert({
    where: { chave: "telegram.horarios" },
    create: { chave: "telegram.horarios", valor: { manha, resumo, amostras, grupo, visitas } },
    update: { valor: { manha, resumo, amostras, grupo, visitas } },
  });
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "telegram.horarios", entidade: "configuracao", entidadeId: "telegram.horarios", dados: { manha, resumo, amostras, grupo, visitas } } });
  revalidatePath("/telegram");
  voltar("ok", "Horários salvos.");
}

/** Libera (ou volta a segurar) o aviso de produtos fora do ritmo de compra para os vendedores. */
export async function definirRitmoVendedores(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const ligar = form.get("ligar") === "1";
  await gravarRitmoVendedores(ligar);
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: ligar ? "telegram.ritmo_vendedores.ligar" : "telegram.ritmo_vendedores.desligar", entidade: "configuracao", entidadeId: "telegram.ritmo_vendedores" } });
  revalidatePath("/telegram");
  voltar("ok", ligar ? "Aviso de ritmo de compra ligado para os vendedores." : "Aviso de ritmo de compra só para administradores.");
}

/** Administrador gera o código de ligação de outra pessoa (vale 24 h), para mandar a ela por WhatsApp ou mensagem. */
export async function gerarCodigoDe(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const id = String(form.get("id") ?? "");
  if (!id) voltar("erro", "Usuário não informado.");
  if (!token()) voltar("erro", "O bot do Telegram ainda não foi configurado no servidor.");
  const u = await prisma.usuario.findUnique({ where: { id }, select: { nome: true, ativo: true } });
  if (!u || !u.ativo) voltar("erro", "Usuário não encontrado ou inativo.");
  await gerarCodigo(id, VALIDADE_CODIGO_ADMIN_MIN);
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "telegram.codigo.gerar", entidade: "usuario", entidadeId: id } });
  revalidatePath("/telegram");
  voltar("ok", `Código de ${u!.nome} gerado. Mande o link ou o código para a pessoa; vale 24 horas e só uma vez.`);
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

// ---------- Grupo que recebe a agenda de visitas ----------

export async function confirmarGrupo() {
  const { usuario } = await exigir("usuario.gerenciar");
  const pendente = await lerGrupo("pendente");
  if (!pendente) voltar("erro", "Nenhum pedido de grupo. Mande /grupo no grupo do Telegram primeiro.");
  await gravarGrupo("confirmado", pendente);
  await gravarGrupo("pendente", null);
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "telegram.grupo.confirmar", entidade: "configuracao", entidadeId: "telegram.grupo", dados: { ...pendente! } } });
  await enviarTexto(pendente!.chatId, "✅ Confirmado: este grupo vai receber a agenda de visitas nos dias úteis.").catch(() => undefined);
  revalidatePath("/telegram");
  voltar("ok", `Grupo "${pendente!.titulo}" confirmado.`);
}

export async function removerGrupo(form: FormData) {
  const { usuario } = await exigir("usuario.gerenciar");
  const qual = form.get("qual") === "pendente" ? "pendente" : "confirmado";
  const g = await lerGrupo(qual);
  await gravarGrupo(qual, null);
  await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: `telegram.grupo.remover.${qual}`, entidade: "configuracao", entidadeId: "telegram.grupo", dados: g ? { ...g } : {} } });
  revalidatePath("/telegram");
  voltar("ok", qual === "pendente" ? "Pedido recusado." : "O grupo não recebe mais a agenda.");
}

export async function enviarAgendaAgora() {
  const { usuario } = await exigir("usuario.gerenciar");
  const erro = await enviarAgendaGrupo(hojeBR(), { manual: true, enviadoPorId: usuario.id });
  revalidatePath("/telegram");
  if (erro) voltar("erro", `Não enviou: ${erro}`);
  voltar("ok", "Agenda enviada ao grupo.");
}

/** Manda para o próprio Telegram do administrador um exemplo dos avisos de tarefas do Planejamento. */
export async function enviarExemploTarefas() {
  const { usuario } = await exigir("usuario.gerenciar");
  const eu = await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id }, select: { telegramChatId: true } });
  if (!eu.telegramChatId) voltar("erro", "Ligue o seu Telegram primeiro (Meu Telegram, acima).");
  const ex = await textosExemploTarefas(hojeBR());
  if (!ex) voltar("erro", "Não há tarefas abertas no Planejamento para montar o exemplo.");
  const erros: string[] = [];
  for (const texto of [ex!.manha, ex!.visita]) {
    if (!texto) continue;
    const erro = await enviarRegistrado({ usuarioId: usuario.id, chatId: eu.telegramChatId! }, "exemplo", texto);
    if (erro) erros.push(erro);
  }
  revalidatePath("/telegram");
  if (erros.length) voltar("erro", `Não enviou: ${erros[0]}`);
  voltar("ok", "Exemplo enviado para o seu Telegram.");
}
