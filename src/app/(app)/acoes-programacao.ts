"use server";

import { revalidatePath } from "next/cache";
import { comEscopo, prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { lerDataISO } from "@/lib/datas";
import { lerValorBR, normalizarNome } from "@/lib/importacao/texto";

export type Retorno = { erro?: string; ok?: string } | null;

/** Adiciona uma visita/alocação na agenda para uma pessoa em um ou mais dias. */
export async function adicionarAgenda(_: Retorno, form: FormData): Promise<Retorno> {
  const { usuario, escopo } = await exigir("agenda.ver");
  const todos = pode(usuario, "agenda.editar");
  const propria = pode(usuario, "agenda.editar_propria");
  const pessoaId = String(form.get("pessoaId") ?? "");
  if (!todos && !(propria && pessoaId === usuario.vendedorId)) return { erro: "Você só pode editar a sua própria agenda." };

  const descricao = String(form.get("descricao") ?? "").trim().slice(0, 120);
  const datas = form.getAll("dia").map((d) => lerDataISO(String(d))).filter((d): d is Date => d !== null);
  if (!descricao) return { erro: "Informe a empresa ou atividade." };
  if (datas.length === 0) return { erro: "Marque pelo menos um dia." };

  try {
    await comEscopo(escopo, async (tx) => {
      const alvo = normalizarNome(descricao);
      const cliente = (await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true } }))
        .find((c) => normalizarNome(c.razaoSocial) === alvo || (c.nomeFantasia && normalizarNome(c.nomeFantasia) === alvo));
      await tx.agendaVisita.createMany({
        data: datas.map((data) => ({ data, pessoaId, descricao, clienteId: cliente?.id ?? null, criadoPorId: usuario.id })),
      });
    });
  } catch {
    // RLS recusou (pessoa fora do escopo)
    return { erro: "Sem permissão para editar a agenda desta pessoa." };
  }
  revalidatePath("/");
  return { ok: "Agenda atualizada." };
}

export async function removerAgenda(form: FormData) {
  const { usuario, escopo } = await exigir("agenda.ver");
  if (!pode(usuario, "agenda.editar") && !pode(usuario, "agenda.editar_propria")) return;
  const id = String(form.get("id"));
  await comEscopo(escopo, async (tx) => {
    const item = await tx.agendaVisita.findUnique({ where: { id } });
    if (!item) return;
    if (!pode(usuario, "agenda.editar") && item.pessoaId !== usuario.vendedorId) return;
    await tx.agendaVisita.delete({ where: { id } });
  });
  revalidatePath("/");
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
  await prisma.cotacaoDolar.upsert({ where: { data }, create: { data, valor }, update: { valor } });
  revalidatePath("/");
}
