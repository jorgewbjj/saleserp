"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comEscopo, ESCOPO_SISTEMA, prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { ErroXlsx } from "@/lib/xlsx-ler";
import { ErroAniversarios, lerPlanilhaAniversarios, type PlanilhaAniversarios } from "@/lib/importacao/aniversarios";
import { normalizarNome } from "@/lib/importacao/texto";

/** Ano fixo (bissexto, aceita 29/02): o aniversário só usa dia e mês. */
const ANO_ANIVERSARIO = 2000;
const PAGINA = "/clientes/aniversariantes";

/** Lê a planilha e guarda a prévia (nada é gravado nos aniversariantes ainda). */
export async function previaAniversarios(_: unknown, form: FormData): Promise<{ erro: string } | null> {
  const { usuario } = await exigir("importacao.executar");
  const arq = form.get("arquivo");
  if (!(arq instanceof File) || !arq.size) return { erro: "Escolha a planilha (.xlsx)." };
  if (arq.size > 15_000_000) return { erro: "Planilha grande demais (máx. 15 MB)." };
  let p: PlanilhaAniversarios;
  try {
    p = lerPlanilhaAniversarios(Buffer.from(await arq.arrayBuffer()));
  } catch (e) {
    return { erro: e instanceof ErroAniversarios || e instanceof ErroXlsx ? e.message : "Não consegui ler esta planilha. Salve como .xlsx e tente de novo." };
  }
  if (!p.grupos.length) return { erro: "Não achei ninguém com data de aniversário na planilha." };
  const imp = await prisma.importacao.create({
    data: { tipo: "ANIVERSARIOS", arquivoNome: arq.name.slice(0, 200), usuarioId: usuario.id, linhas: p.grupos.reduce((s, g) => s + g.pessoas.length, 0), conteudo: JSON.parse(JSON.stringify(p)) },
    select: { id: true },
  });
  redirect(`${PAGINA}?imp=${imp.id}`);
}

/**
 * Grava as empresas marcadas na prévia. Para cada empresa o formulário traz o nome do cliente escolhido:
 * se já existe (razão social ou fantasia), usa; senão cadastra. Pessoa que já está na empresa só tem a data atualizada.
 */
export async function confirmarAniversarios(form: FormData) {
  const { usuario } = await exigir("importacao.executar");
  const id = String(form.get("id") ?? "");
  const imp = await prisma.importacao.findUnique({ where: { id } });
  if (!imp || imp.tipo !== "ANIVERSARIOS" || imp.status !== "PREVIA") redirect(`${PAGINA}?erro=${encodeURIComponent("Essa prévia já foi gravada ou descartada.")}`);
  const p = imp!.conteudo as unknown as PlanilhaAniversarios;

  const r = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const clientes = await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true } });
    const porNome = new Map<string, string>();
    // Nome curto e fantasia primeiro; a razão social vem por último e vence se coincidir
    for (const c of clientes) for (const n of [c.nomeCurto, c.nomeFantasia]) if (n) porNome.set(normalizarNome(n), c.id);
    for (const c of clientes) porNome.set(normalizarNome(c.razaoSocial), c.id);
    let novos = 0, atualizados = 0, iguais = 0, empresasNovas = 0;
    for (let i = 0; i < p.grupos.length; i++) {
      if (form.get(`g${i}`) !== "1") continue;
      const nomeCliente = String(form.get(`c${i}`) ?? "").trim().slice(0, 160);
      if (!nomeCliente) continue;
      let clienteId = porNome.get(normalizarNome(nomeCliente));
      if (!clienteId) {
        clienteId = (await tx.cliente.create({ data: { razaoSocial: nomeCliente }, select: { id: true } })).id;
        porNome.set(normalizarNome(nomeCliente), clienteId);
        empresasNovas++;
      }
      const existentes = await tx.contato.findMany({ where: { clienteId }, select: { id: true, nome: true, aniversario: true } });
      const porPessoa = new Map(existentes.map((c) => [normalizarNome(c.nome), c]));
      for (const pe of p.grupos[i].pessoas) {
        const data = new Date(Date.UTC(ANO_ANIVERSARIO, pe.mes - 1, pe.dia));
        const ja = porPessoa.get(normalizarNome(pe.nome));
        if (ja) {
          if (ja.aniversario?.getTime() === data.getTime()) { iguais++; continue; }
          await tx.contato.update({ where: { id: ja.id }, data: { aniversario: data } });
          atualizados++;
        } else {
          const novo = await tx.contato.create({ data: { clienteId, nome: pe.nome.slice(0, 120), aniversario: data }, select: { id: true, nome: true, aniversario: true } });
          porPessoa.set(normalizarNome(pe.nome), novo);
          novos++;
        }
      }
    }
    await tx.importacao.update({ where: { id: imp!.id }, data: { status: "CONFIRMADA" } });
    await tx.auditoria.create({ data: { usuarioId: usuario.id, acao: "aniversariante.importar", entidade: "importacao", entidadeId: imp!.id, dados: { novos, atualizados, iguais, empresasNovas } } });
    return { novos, atualizados, iguais, empresasNovas };
  });
  revalidatePath("/", "layout");
  const partes = [
    `${r.novos} ${r.novos === 1 ? "aniversariante cadastrado" : "aniversariantes cadastrados"}`,
    r.atualizados ? `${r.atualizados} com data atualizada` : "",
    r.iguais ? `${r.iguais} já estavam iguais` : "",
    r.empresasNovas ? `${r.empresasNovas} ${r.empresasNovas === 1 ? "empresa nova" : "empresas novas"}` : "",
  ].filter(Boolean);
  redirect(`${PAGINA}?ok=${encodeURIComponent(partes.join(", ") + ".")}`);
}

export async function descartarAniversarios(form: FormData) {
  await exigir("importacao.executar");
  await prisma.importacao.updateMany({ where: { id: String(form.get("id") ?? ""), tipo: "ANIVERSARIOS", status: "PREVIA" }, data: { status: "DESCARTADA" } });
  redirect(PAGINA);
}
