"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { normalizarNome } from "@/lib/importacao/texto";

/**
 * Salva o nome curto de cada cliente (campos "n_<clienteId>").
 * Campo vazio = mostrar a razão social completa. Nome repetido em outro cliente não é salvo.
 * A razão social não muda: os relatórios continuam casando pelo nome completo.
 */
export async function salvarNomesCurtos(form: FormData) {
  const { usuario } = await exigir("carteira.transferir");
  const voltar = String(form.get("voltar") ?? "/clientes/nomes");
  const pedidos = new Map<string, string>();
  for (const [k, v] of form.entries()) {
    if (k.startsWith("n_")) pedidos.set(k.slice(2), String(v).replace(/\s+/g, " ").trim().slice(0, 60));
  }

  const { salvos, repetidos } = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const todos = await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeCurto: true } });
    const porId = new Map(todos.map((c) => [c.id, c]));
    // Como fica cada cliente depois de salvar
    const finalDe = (id: string) => {
      const c = porId.get(id)!;
      if (!pedidos.has(id)) return c.nomeCurto ?? c.razaoSocial;
      return pedidos.get(id) || c.razaoSocial;
    };
    const contagem = new Map<string, number>();
    for (const c of todos) {
      const k = normalizarNome(finalDe(c.id));
      contagem.set(k, (contagem.get(k) ?? 0) + 1);
    }
    let salvos = 0;
    const repetidos: string[] = [];
    for (const [id, valor] of pedidos) {
      const c = porId.get(id);
      if (!c) continue;
      const novo = valor || c.razaoSocial;
      if (novo === c.nomeCurto) continue;
      if ((contagem.get(normalizarNome(novo)) ?? 0) > 1) { repetidos.push(novo); continue; }
      await tx.cliente.update({ where: { id }, data: { nomeCurto: novo } });
      await tx.auditoria.create({
        data: { usuarioId: usuario.id, acao: "cliente.nome_curto", entidade: "cliente", entidadeId: id, dados: { de: c.nomeCurto, para: novo } },
      });
      salvos++;
    }
    return { salvos, repetidos: [...new Set(repetidos)] };
  });
  revalidatePath("/", "layout");
  const q = new URLSearchParams(voltar.split("?")[1] ?? "");
  q.set("ok", String(salvos));
  if (repetidos.length) q.set("rep", repetidos.slice(0, 20).join("|")); else q.delete("rep");
  redirect(`${voltar.split("?")[0]}?${q}`);
}
