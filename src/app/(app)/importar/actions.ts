"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { TipoImportacao } from "@prisma/client";
import { exigir } from "@/lib/sessao";
import { confirmar, ErroLeitura, gerarPrevia } from "@/lib/importacao/servico";
import { prisma } from "@/lib/db";

const TIPOS: TipoImportacao[] = ["VENDAS_PRODUTO", "PEDIDOS_ABERTOS"];

export async function enviarPdf(_: unknown, form: FormData): Promise<{ erro: string; diagnostico?: string } | null> {
  const { usuario } = await exigir("importacao.executar");
  const arquivo = form.get("arquivo");
  const tipo = String(form.get("tipo")) as TipoImportacao;
  const separado = form.get("separado") === "1";
  const anoPadrao = new Date().getFullYear();
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha um arquivo PDF." };
  if (!TIPOS.includes(tipo)) return { erro: "Tipo de relatório inválido." };
  if (arquivo.type && arquivo.type !== "application/pdf") return { erro: "O arquivo precisa ser PDF." };

  let id: string;
  try {
    const imp = await gerarPrevia({
      tipo, anoPadrao, usuarioId: usuario.id, arquivoNome: arquivo.name, separado: separado && tipo === "VENDAS_PRODUTO",
      buffer: Buffer.from(await arquivo.arrayBuffer()),
    });
    id = imp.id;
  } catch (e) {
    return {
      erro: `Não foi possível ler o PDF: ${(e as Error).message}`,
      diagnostico: e instanceof ErroLeitura ? e.diagnostico : undefined,
    };
  }
  redirect(`/importar/${id}`);
}

export async function confirmarImportacao(form: FormData) {
  const { usuario } = await exigir("importacao.executar");
  const id = String(form.get("id"));
  await confirmar(id, usuario.id);
  revalidatePath("/");
  revalidatePath("/vendas");
  redirect(`/importar/${id}`);
}

export async function descartarImportacao(form: FormData) {
  await exigir("importacao.executar");
  const id = String(form.get("id"));
  await prisma.importacao.updateMany({ where: { id, status: "PREVIA" }, data: { status: "DESCARTADA" } });
  redirect("/importar");
}
