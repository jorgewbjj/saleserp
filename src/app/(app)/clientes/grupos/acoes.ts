"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { limparGrupo } from "@/lib/grupos-cliente";

async function gravar(usuarioId: string, clienteId: string, grupo: string | null) {
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const c = await tx.cliente.findUnique({ where: { id: clienteId }, select: { grupo: true } });
    if (!c || c.grupo === grupo) return false;
    await tx.cliente.update({ where: { id: clienteId }, data: { grupo } });
    await tx.auditoria.create({ data: { usuarioId, acao: "cliente.grupo", entidade: "cliente", entidadeId: clienteId, dados: { de: c.grupo, para: grupo } } });
    return true;
  });
}

/** Coloca o cliente escolhido no grupo digitado (cria o grupo se for novo). */
export async function adicionarAoGrupo(form: FormData) {
  const { usuario } = await exigir("carteira.transferir");
  const grupo = limparGrupo(form.get("grupo"));
  const clienteId = String(form.get("clienteId") ?? "");
  if (!grupo || !clienteId) redirect("/clientes/grupos?erro=1");
  // Mesmo nome com outra grafia (maiúscula/acento) usa o nome que já existe
  const existente = await comEscopo(ESCOPO_SISTEMA, (tx) =>
    tx.cliente.findFirst({ where: { grupo: { equals: grupo, mode: "insensitive" } }, select: { grupo: true } }));
  await gravar(usuario.id, clienteId, existente?.grupo ?? grupo);
  revalidatePath("/", "layout");
  redirect(`/clientes/grupos?ok=${encodeURIComponent(existente?.grupo ?? grupo)}`);
}

/** Tira o cliente do grupo (volta a aparecer sozinho). */
export async function tirarDoGrupo(form: FormData) {
  const { usuario } = await exigir("carteira.transferir");
  const clienteId = String(form.get("clienteId") ?? "");
  if (clienteId) await gravar(usuario.id, clienteId, null);
  revalidatePath("/", "layout");
  redirect("/clientes/grupos");
}
