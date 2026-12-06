"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comEscopo, ESCOPO_SISTEMA, prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { somarDias } from "@/lib/datas";
import { extrairLinhasPdf } from "@/lib/importacao/pdf";
import { ErroAmostras, lerRelatorioAmostras, type RelatorioAmostras } from "@/lib/importacao/amostras";
import { normalizarNome } from "@/lib/importacao/texto";

const PRAZO_COBRAR = 15;

/** Data de envio estimada: o relatório só traz o mês. Usa o início do período se cair no mês, senão o dia 1. */
function dataEnvio(mes: string, inicio: string | null) {
  return inicio && inicio.slice(0, 7) === mes ? new Date(`${inicio}T00:00:00Z`) : new Date(`${mes}-01T00:00:00Z`);
}

/** Lê o PDF e guarda a prévia (nada é gravado nas amostras ainda). */
export async function previaAmostras(_: unknown, form: FormData): Promise<{ erro: string } | null> {
  const { usuario } = await exigir("importacao.executar");
  const arq = form.get("arquivo");
  if (!(arq instanceof File) || !arq.size) return { erro: "Escolha o PDF do relatório de amostras." };
  let r: RelatorioAmostras;
  try {
    r = lerRelatorioAmostras((await extrairLinhasPdf(Buffer.from(await arq.arrayBuffer()))).paginas);
  } catch (e) {
    return { erro: e instanceof ErroAmostras ? e.message : "Não consegui ler este PDF. Confira se é o relatório de amostras." };
  }
  const imp = await prisma.importacao.create({
    data: { tipo: "AMOSTRAS", arquivoNome: arq.name.slice(0, 200), usuarioId: usuario.id, linhas: r.clientes.reduce((s, c) => s + c.itens.length, 0), conteudo: JSON.parse(JSON.stringify(r)) },
    select: { id: true },
  });
  redirect(`/clientes/amostras?imp=${imp.id}`);
}

/** Grava as amostras novas da prévia. Cliente que não existe é criado com o código do relatório. */
export async function confirmarAmostras(form: FormData) {
  const { usuario } = await exigir("importacao.executar");
  const id = String(form.get("id") ?? "");
  const imp = await prisma.importacao.findUnique({ where: { id } });
  if (!imp || imp.tipo !== "AMOSTRAS" || imp.status !== "PREVIA") redirect("/clientes/amostras?erro=" + encodeURIComponent("Essa prévia já foi gravada ou descartada."));
  const r = imp!.conteudo as unknown as RelatorioAmostras;
  const novas = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    let n = 0;
    for (const c of r.clientes) {
      let cli = await tx.cliente.findUnique({ where: { codigo: c.codigo }, select: { id: true, vendedorId: true } });
      if (!cli) {
        const alvo = normalizarNome(c.nome);
        cli = (await tx.cliente.findMany({ select: { id: true, vendedorId: true, razaoSocial: true, codigo: true } }))
          .find((x) => normalizarNome(x.razaoSocial) === alvo) ?? null;
        if (cli && !(await tx.cliente.findUnique({ where: { id: cli.id }, select: { codigo: true } }))?.codigo) {
          await tx.cliente.update({ where: { id: cli.id }, data: { codigo: c.codigo } });
        }
      }
      cli ??= await tx.cliente.create({ data: { codigo: c.codigo, razaoSocial: c.nome }, select: { id: true, vendedorId: true } });
      const existentes = await tx.amostra.findMany({ where: { clienteId: cli.id }, select: { produto: true, dataEnvio: true } });
      const ja = new Set(existentes.map((a) => `${normalizarNome(a.produto)}|${a.dataEnvio.toISOString().slice(0, 7)}`));
      for (const it of c.itens) for (const [mes, q] of Object.entries(it.meses)) {
        if (q <= 0 || ja.has(`${normalizarNome(it.produto)}|${mes}`)) continue;
        const envio = dataEnvio(mes, r.periodoInicio);
        await tx.amostra.create({
          data: {
            clienteId: cli.id, vendedorId: cli.vendedorId, produto: it.produto, quantidade: q.toLocaleString("pt-BR"),
            dataEnvio: envio, cobrarEm: somarDias(envio, PRAZO_COBRAR), criadoPorId: usuario.id, importacaoId: imp!.id,
            objetivo: `Importada do relatório (cód. produto ${it.codigoProduto})`,
          },
        });
        n++;
      }
    }
    await tx.importacao.update({ where: { id: imp!.id }, data: { status: "CONFIRMADA" } });
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "amostra.importar", entidade: "importacao", entidadeId: imp!.id, dados: { novas: n } } });
    return n;
  });
  revalidatePath("/", "layout");
  redirect(`/clientes/amostras?ok=${encodeURIComponent(novas ? `${novas} ${novas === 1 ? "amostra importada" : "amostras importadas"}.` : "Nada novo: todas as amostras do relatório já estavam registradas.")}`);
}

export async function descartarAmostras(form: FormData) {
  await exigir("importacao.executar");
  await prisma.importacao.updateMany({ where: { id: String(form.get("id") ?? ""), status: "PREVIA" }, data: { status: "DESCARTADA" } });
  redirect("/clientes/amostras");
}
