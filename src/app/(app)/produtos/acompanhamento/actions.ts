"use server";

import { revalidatePath } from "next/cache";
import { comEscopo, prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import type { RespostaRitmo } from "@/lib/ritmo-compra";
import { gravarRitmo } from "@/lib/telegram/ritmo-aviso";

/**
 * Ritmo de compra informado na tela (Acompanhamento): "auto" volta ao detectado pelo histórico,
 * "c1".."c6" = a cada N meses, "sazonal" com mês inicial e final, "sem_aviso" = não avisar mais.
 */
export async function definirRitmo(form: FormData) {
  const { usuario, escopo } = await exigir("cliente.editar");
  const clienteId = String(form.get("cliente") ?? ""), produtoId = String(form.get("produto") ?? "");
  const valor = String(form.get("ritmo") ?? "");
  if (!clienteId || !produtoId) return;
  // Só clientes que a pessoa enxerga (vendedor: a carteira dele)
  const visivel = await comEscopo(escopo, (tx) => tx.vendaMensal.findFirst({ where: { clienteId, produtoId }, select: { id: true } }));
  if (!visivel) return;
  if (valor === "auto") {
    await prisma.ritmoManual.deleteMany({ where: { clienteId, produtoId } });
    await prisma.auditoria.create({ data: { usuarioId: usuario.id, acao: "ritmo.automatico", entidade: "ritmo_manual", entidadeId: `${clienteId}|${produtoId}` } });
  } else {
    let resp: RespostaRitmo | null = null;
    const c = /^c(\d+)$/.exec(valor);
    if (c && +c[1] >= 1 && +c[1] <= 12) resp = { tipo: "ritmo", ritmo: { tipo: "ciclo", ciclo: +c[1] } };
    else if (valor === "sem_aviso") resp = { tipo: "sem_aviso" };
    else if (valor === "sazonal") {
      const ini = Number(form.get("ini")), fim = Number(form.get("fim"));
      if (ini >= 1 && ini <= 12 && fim >= 1 && fim <= 12) {
        const tam = ((fim - ini + 12) % 12) + 1;
        resp = { tipo: "ritmo", ritmo: { tipo: "sazonal", meses: Array.from({ length: tam }, (_, k) => ((ini - 1 + k) % 12) + 1) } };
      }
    }
    if (!resp) return;
    await gravarRitmo(usuario.id, clienteId, produtoId, resp, null, "tela");
  }
  revalidatePath("/produtos/acompanhamento");
}
