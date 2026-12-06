"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { clientePorNomeOuNovo } from "@/lib/cliente-por-nome";

/** Ano fixo (bissexto, aceita 29/02): o aniversário só usa dia e mês. */
const ANO_ANIVERSARIO = 2000;

const voltar = (msg: string) => redirect(`/clientes/aniversariantes?ok=${encodeURIComponent(msg)}`);
const erro = (msg: string, id?: string) => redirect(`/clientes/aniversariantes?erro=${encodeURIComponent(msg)}${id ? `&editar=${id}` : ""}`);

export async function salvarAniversariante(form: FormData) {
  const { usuario, escopo } = await exigir("cliente.editar");
  const id = String(form.get("id") ?? "") || undefined;
  const nome = String(form.get("nome") ?? "").trim().slice(0, 120);
  const cargo = String(form.get("cargo") ?? "").trim().slice(0, 80) || null;
  const empresa = String(form.get("empresa") ?? "").trim().slice(0, 160);
  const dia = Number(form.get("dia")), mes = Number(form.get("mes"));
  if (!nome) erro("Informe o nome.", id);
  if (!empresa) erro("Escolha ou digite a empresa.", id);
  const data = new Date(Date.UTC(ANO_ANIVERSARIO, mes - 1, dia));
  if (!(mes >= 1 && mes <= 12 && dia >= 1 && data.getUTCMonth() === mes - 1)) erro("Data inválida.", id);

  const r = await comEscopo(escopo, async (tx) => {
    // Empresa da lista (respeita a carteira) ou nova, criada na hora
    const cliente = await clientePorNomeOuNovo(tx, empresa, escopo, usuario.vendedorId);
    const clienteId = cliente.id;
    if (id) {
      const atual = await tx.contato.findFirst({ where: { id, cliente: { id: { not: "" } } }, select: { id: true } });
      if (!atual) return "Aniversariante não encontrado.";
      await tx.contato.update({ where: { id }, data: { nome, cargo, clienteId, aniversario: data } });
    } else {
      await tx.contato.create({ data: { nome, cargo, clienteId, aniversario: data } });
    }
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: id ? "aniversariante.editar" : "aniversariante.criar", entidade: "contato", entidadeId: id ?? null, dados: { nome, clienteId, empresaNova: cliente.novo, dia, mes } } });
    return null;
  });
  if (r) erro(r, id);
  revalidatePath("/", "layout");
  voltar(id ? "Aniversariante atualizado." : "Aniversariante cadastrado.");
}

export async function excluirAniversariante(form: FormData) {
  const { usuario, escopo } = await exigir("cliente.editar");
  const id = String(form.get("id") ?? "");
  await comEscopo(escopo, async (tx) => {
    const atual = await tx.contato.findFirst({ where: { id, cliente: { id: { not: "" } } }, select: { id: true, nome: true } });
    if (!atual) return;
    await tx.contato.delete({ where: { id } });
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "aniversariante.excluir", entidade: "contato", entidadeId: id, dados: { nome: atual.nome } } });
  });
  revalidatePath("/", "layout");
  voltar("Aniversariante excluído.");
}
