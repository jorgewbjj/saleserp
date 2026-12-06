"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";

/**
 * Salva o vendedor de cada cliente (campos "v_<clienteId>").
 * As vendas e preços já importados do cliente passam para a carteira do novo vendedor.
 */
export async function salvarVendedores(form: FormData) {
  const { usuario } = await exigir("carteira.transferir");
  const voltar = String(form.get("voltar") ?? "/clientes");
  const pedidos = new Map<string, string | null>();
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("v_")) continue;
    pedidos.set(k.slice(2), String(v) || null);
  }
  const alterados = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const atuais = await tx.cliente.findMany({ where: { id: { in: [...pedidos.keys()] } }, select: { id: true, vendedorId: true } });
    const validos = new Set((await tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, select: { id: true } })).map((v) => v.id));
    let n = 0;
    for (const c of atuais) {
      const novo = pedidos.get(c.id) ?? null;
      if (novo === c.vendedorId || (novo && !validos.has(novo))) continue;
      await tx.cliente.update({ where: { id: c.id }, data: { vendedorId: novo } });
      await tx.vendaMensal.updateMany({ where: { clienteId: c.id }, data: { vendedorId: novo } });
      await tx.precoCliente.updateMany({ where: { clienteId: c.id }, data: { vendedorId: novo } });
      await tx.amostra.updateMany({ where: { clienteId: c.id }, data: { vendedorId: novo } });
      await tx.auditoria.create({
        data: { usuarioId: usuario.id, acao: "carteira.transferir", entidade: "cliente", entidadeId: c.id, dados: { de: c.vendedorId, para: novo } },
      });
      n++;
    }
    return n;
  });
  revalidatePath("/", "layout");
  const sep = voltar.includes("?") ? "&" : "?";
  redirect(`${voltar}${sep}ok=${alterados}`);
}
