"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { lerMetasForm } from "@/lib/metas";

const anoValido = (v: unknown) => {
  const a = Number(v);
  return Number.isInteger(a) && a >= 2000 && a <= 2100 ? a : null;
};

function voltar(ano: number, chave: "msg" | "erro", texto: string): never {
  redirect(`/metas?ano=${ano}&${chave}=${encodeURIComponent(texto)}`);
}

function atualizarTelas() {
  revalidatePath("/metas");
  revalidatePath("/painel");
  revalidatePath("/");
}

/** Grava as metas do ano (empresa e por vendedor). Campo vazio apaga a meta do mês. */
export async function salvarMetas(form: FormData) {
  const { usuario } = await exigir("meta.definir");
  const ano = anoValido(form.get("ano"));
  if (!ano) redirect("/metas");

  const pedidos = String(form.get("vendedores") ?? "").split(",").filter(Boolean);
  const { metas, erros } = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const validos = new Set((await tx.vendedor.findMany({ where: { id: { in: pedidos } }, select: { id: true } })).map((v) => v.id));
    return lerMetasForm((n) => (form.get(n) as string | null) ?? null, pedidos.filter((id) => validos.has(id)));
  });
  if (erros.length) voltar(ano, "erro", `Valor não entendido em: ${erros.slice(0, 5).join(", ")}. Use por exemplo 11.433.000,00. Nada foi salvo.`);

  let alteradas = 0;
  await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const atuais = await tx.meta.findMany({ where: { ano } });
    const achar = (mes: number, vid: string | null) => atuais.find((m) => m.mes === mes && m.vendedorId === vid);
    const mudancas: { mes: number; vendedorId: string | null; de: number | null; para: number | null }[] = [];
    for (const m of metas) {
      const atual = achar(m.mes, m.vendedorId);
      const de = atual ? Number(atual.valor) : null;
      if (de === m.valor) continue;
      if (m.valor === null) await tx.meta.delete({ where: { id: atual!.id } });
      else if (atual) await tx.meta.update({ where: { id: atual.id }, data: { valor: m.valor } });
      else await tx.meta.create({ data: { ano, mes: m.mes, vendedorId: m.vendedorId, valor: m.valor } });
      mudancas.push({ mes: m.mes, vendedorId: m.vendedorId, de, para: m.valor });
    }
    alteradas = mudancas.length;
    if (alteradas) {
      await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "meta.definir", entidade: "meta", entidadeId: String(ano), dados: { ano, mudancas } } });
    }
  });

  atualizarTelas();
  voltar(ano, "msg", alteradas ? `Metas de ${ano} salvas (${alteradas} ${alteradas === 1 ? "alteração" : "alterações"}).` : "Nada mudou.");
}

/** Copia as metas do ano anterior só para os meses ainda vazios. */
export async function copiarAnoAnterior(form: FormData) {
  const { usuario } = await exigir("meta.definir");
  const ano = anoValido(form.get("ano"));
  if (!ano) redirect("/metas");
  const criadas = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const [antes, agora] = await Promise.all([tx.meta.findMany({ where: { ano: ano - 1 } }), tx.meta.findMany({ where: { ano } })]);
    const existe = new Set(agora.map((m) => `${m.mes}|${m.vendedorId ?? ""}`));
    const novas = antes.filter((m) => !existe.has(`${m.mes}|${m.vendedorId ?? ""}`));
    for (const m of novas) await tx.meta.create({ data: { ano, mes: m.mes, vendedorId: m.vendedorId, valor: m.valor } });
    if (novas.length) await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "meta.copiar", entidade: "meta", entidadeId: String(ano), dados: { de: ano - 1, para: ano, quantidade: novas.length } } });
    return novas.length;
  });
  atualizarTelas();
  voltar(ano, "msg", criadas ? `${criadas} metas copiadas de ${ano - 1} para os meses vazios de ${ano}. Ajuste e salve.` : `Não havia o que copiar de ${ano - 1} (ou ${ano} já estava preenchido).`);
}
