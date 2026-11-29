"use server";

import { revalidatePath } from "next/cache";
import { comEscopo, prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { lerDataISO } from "@/lib/datas";
import { lerValorBR, normalizarNome } from "@/lib/importacao/texto";

export type Retorno = { erro?: string; ok?: string } | null;

/**
 * Cria ou edita uma alocação da agenda (usada pelo diálogo da grade).
 * Empresa vem da lista de clientes (clienteId) ou do texto livre "outro" (ex.: Escritório, Folga).
 */
export async function salvarAgenda(dados: {
  id?: string; pessoaId: string; dias: string[]; clienteId: string | null; outro: string; assunto: string;
}): Promise<Retorno> {
  const { usuario, escopo } = await exigir("agenda.ver");
  const todos = pode(usuario, "agenda.editar");
  const propria = pode(usuario, "agenda.editar_propria");
  if (!todos && !(propria && dados.pessoaId === usuario.vendedorId)) return { erro: "Você só pode editar a sua própria agenda." };
  const assunto = dados.assunto.trim().slice(0, 200) || null;
  const datas = dados.dias.map((d) => lerDataISO(d)).filter((d): d is Date => d !== null);
  if (!dados.id && datas.length === 0) return { erro: "Escolha pelo menos um dia." };

  try {
    await comEscopo(escopo, async (tx) => {
      let descricao = dados.outro.trim().slice(0, 120);
      let clienteId: string | null = null;
      if (dados.clienteId) {
        const c = await tx.cliente.findUnique({ where: { id: dados.clienteId }, select: { id: true, razaoSocial: true } });
        if (!c) throw new Error("cliente");
        descricao = c.razaoSocial;
        clienteId = c.id;
      }
      if (!descricao) throw new Error("vazio");
      if (dados.id) {
        const atual = await tx.agendaVisita.findUnique({ where: { id: dados.id } });
        if (!atual) throw new Error("sumiu");
        if (!todos && atual.pessoaId !== usuario.vendedorId) throw new Error("perm");
        await tx.agendaVisita.update({ where: { id: dados.id }, data: { descricao, clienteId, assunto, pessoaId: dados.pessoaId, ...(datas[0] ? { data: datas[0] } : {}) } });
      } else {
        await tx.agendaVisita.createMany({
          data: datas.map((data) => ({ data, pessoaId: dados.pessoaId, descricao, clienteId, assunto, criadoPorId: usuario.id })),
        });
      }
    });
  } catch (e) {
    const m = (e as Error).message;
    return { erro: m === "vazio" ? "Escolha a empresa ou digite a atividade." : "Sem permissão para editar a agenda desta pessoa." };
  }
  revalidatePath("/");
  return { ok: "Agenda salva." };
}

export async function excluirAgenda(id: string): Promise<Retorno> {
  const { usuario, escopo } = await exigir("agenda.ver");
  if (!pode(usuario, "agenda.editar") && !pode(usuario, "agenda.editar_propria")) return { erro: "Sem permissão." };
  await comEscopo(escopo, async (tx) => {
    const item = await tx.agendaVisita.findUnique({ where: { id } });
    if (!item) return;
    if (!pode(usuario, "agenda.editar") && item.pessoaId !== usuario.vendedorId) return;
    await tx.agendaVisita.delete({ where: { id } });
  });
  revalidatePath("/");
  return { ok: "Removido." };
}

/** Lança um programado (cliente, data prevista, valor). */
export async function adicionarProgramado(_: Retorno, form: FormData): Promise<Retorno> {
  const { usuario, escopo } = await exigir("programacao.editar");
  const nome = String(form.get("cliente") ?? "").trim();
  const data = lerDataISO(String(form.get("data") ?? ""));
  const valor = lerValorBR(String(form.get("valor") ?? ""));
  const vendedorId = String(form.get("vendedorId") ?? "") || null;
  if (!nome || !data || valor === null || valor <= 0) return { erro: "Preencha cliente, data e valor (ex.: 14.780,00)." };

  try {
    await comEscopo(escopo, async (tx) => {
      const alvo = normalizarNome(nome);
      let cliente = (await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, vendedorId: true } }))
        .find((c) => normalizarNome(c.razaoSocial) === alvo || (c.nomeFantasia && normalizarNome(c.nomeFantasia) === alvo));
      if (!cliente) {
        cliente = await tx.cliente.create({ data: { razaoSocial: nome, vendedorId }, select: { id: true, razaoSocial: true, nomeFantasia: true, vendedorId: true } });
      }
      const p = await tx.programacao.create({ data: { clienteId: cliente.id, dataPrevista: data, valor, vendedorId: vendedorId ?? cliente.vendedorId } });
      await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "programacao.criar", entidade: "programacao", entidadeId: p.id, dados: { nome, valor } } });
    });
  } catch {
    return { erro: "Não foi possível lançar: escolha o vendedor do cliente (fora da sua carteira?)." };
  }
  revalidatePath("/");
  return { ok: "Programado lançado." };
}

export async function cancelarProgramado(form: FormData) {
  const { usuario, escopo } = await exigir("programacao.editar");
  const id = String(form.get("id"));
  await comEscopo(escopo, async (tx) => {
    await tx.programacao.updateMany({ where: { id, status: "PREVISTO" }, data: { status: "CANCELADO" } });
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "programacao.cancelar", entidade: "programacao", entidadeId: id } });
  });
  revalidatePath("/");
}

export async function salvarDolar(form: FormData) {
  await exigir("agenda.editar");
  const data = lerDataISO(String(form.get("data") ?? ""));
  const valor = Number(String(form.get("dolar") ?? "").trim().replace(",", "."));
  if (!data || !Number.isFinite(valor) || valor <= 0 || valor > 100) return;
  await prisma.cotacaoDolar.upsert({ where: { data }, create: { data, valor, fonte: "manual" }, update: { valor, fonte: "manual" } });
  revalidatePath("/");
}
