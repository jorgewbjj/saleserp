"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { StatusAmostra } from "@prisma/client";
import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { hojeBR } from "@/lib/datas";

const STATUS: StatusAmostra[] = ["ENVIADA", "EM_TESTE", "APROVADA", "REPROVADA", "SEM_RETORNO"];
const data = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null;
};
const txt = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max) || null;
const voltar = (qs: string, msg: string) => redirect(`/clientes/amostras${qs ? `?${qs}&` : "?"}ok=${encodeURIComponent(msg)}`);

export async function salvarAmostra(form: FormData) {
  const { usuario, escopo } = await exigir("cliente.editar");
  const id = String(form.get("id") ?? "") || undefined;
  const qs = String(form.get("qs") ?? "");
  const clienteId = String(form.get("clienteId") ?? "");
  const produto = txt(form.get("produto"), 160);
  const dataEnvio = data(form.get("dataEnvio"));
  const status = String(form.get("status") ?? "ENVIADA") as StatusAmostra;
  const erro = (m: string) => redirect(`/clientes/amostras?erro=${encodeURIComponent(m)}${id ? `&editar=${id}` : "&novo=1"}`);
  if (!clienteId) erro("Escolha o cliente.");
  if (!produto) erro("Informe o produto da amostra.");
  if (!dataEnvio) erro("Informe a data de envio.");
  if (!STATUS.includes(status)) erro("Situação inválida.");
  const fechada = status === "APROVADA" || status === "REPROVADA" || status === "SEM_RETORNO";

  const r = await comEscopo(escopo, async (tx) => {
    const cliente = await tx.cliente.findUnique({ where: { id: clienteId }, select: { vendedorId: true } });
    if (!cliente) return "Cliente fora da sua carteira.";
    const dados = {
      clienteId, vendedorId: cliente.vendedorId, produto: produto!, dataEnvio: dataEnvio!, status,
      quantidade: txt(form.get("quantidade"), 60), contato: txt(form.get("contato"), 120), objetivo: txt(form.get("objetivo"), 500),
      cobrarEm: data(form.get("cobrarEm")), resultado: txt(form.get("resultado"), 1000),
      retornoEm: data(form.get("retornoEm")) ?? (fechada ? hojeBR() : null),
    };
    if (id) {
      if (!(await tx.amostra.findUnique({ where: { id }, select: { id: true } }))) return "Amostra não encontrada.";
      await tx.amostra.update({ where: { id }, data: dados });
    } else {
      await tx.amostra.create({ data: { ...dados, criadoPorId: usuario.id } });
    }
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: id ? "amostra.editar" : "amostra.criar", entidade: "amostra", entidadeId: id ?? null, dados: { clienteId, produto, status } } });
    return null;
  });
  if (r) erro(r);
  revalidatePath("/", "layout");
  voltar(qs, id ? "Amostra atualizada." : "Amostra registrada.");
}

/** Atalho: marca a situação sem abrir o formulário. */
export async function mudarSituacao(form: FormData) {
  const { usuario, escopo } = await exigir("cliente.editar");
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "") as StatusAmostra;
  const qs = String(form.get("qs") ?? "");
  if (!STATUS.includes(status)) return;
  await comEscopo(escopo, async (tx) => {
    if (!(await tx.amostra.findUnique({ where: { id }, select: { id: true } }))) return;
    const fechada = status === "APROVADA" || status === "REPROVADA" || status === "SEM_RETORNO";
    await tx.amostra.update({ where: { id }, data: { status, retornoEm: fechada ? hojeBR() : null } });
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "amostra.situacao", entidade: "amostra", entidadeId: id, dados: { status } } });
  });
  revalidatePath("/", "layout");
  voltar(qs, "Situação atualizada.");
}

export async function excluirAmostra(form: FormData) {
  const { usuario, escopo } = await exigir("cliente.editar");
  const id = String(form.get("id") ?? "");
  const qs = String(form.get("qs") ?? "");
  await comEscopo(escopo, async (tx) => {
    const a = await tx.amostra.findUnique({ where: { id }, select: { produto: true } });
    if (!a) return;
    await tx.amostra.delete({ where: { id } });
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "amostra.excluir", entidade: "amostra", entidadeId: id, dados: { produto: a.produto } } });
  });
  revalidatePath("/", "layout");
  voltar(qs, "Amostra excluída.");
}
