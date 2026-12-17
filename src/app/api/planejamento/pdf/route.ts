import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { comEscopo } from "@/lib/db";
import { dadosRelatorio } from "@/lib/planejamento";
import { lerFiltro, NOME_STATUS, passaFiltro } from "@/lib/planejamento-filtro";
import { gerarPdfPlanejamento } from "@/lib/pdf-planejamento";

export const dynamic = "force-dynamic";

/** Arquivo PDF das estratégias (mesmos filtros da tela), baixado direto ao clicar em "PDF". */
export async function GET(req: NextRequest) {
  const r = await sessaoApi("cliente.ver");
  if ("erro" in r) return r.erro;
  const ano = Number(req.nextUrl.searchParams.get("ano")) || new Date().getFullYear();
  const f = lerFiltro(req.nextUrl.searchParams);
  const { linhas, nomeDe } = await dadosRelatorio(r.s.escopo, ano, (l) => passaFiltro(l, f));
  const equipe = await comEscopo(r.s.escopo, (tx) => tx.vendedor.findMany({ select: { id: true, nome: true } }));
  const nome = (id: string) => equipe.find((e) => e.id === id)?.nome ?? id;
  const filtros = [
    f.situacao === "abertas" ? "Em aberto" : f.situacao !== "todas" ? NOME_STATUS[f.situacao] : null,
    f.vendedor ? `Carteira: ${f.vendedor === "sem" ? "sem vendedor" : nome(f.vendedor)}` : null,
    f.resp ? `Responsável: ${f.resp === "ninguem" ? "ninguém" : nome(f.resp)}` : null,
    f.q ? `Busca: “${f.q}”` : null,
  ].filter((x): x is string => !!x);
  const arquivo = await gerarPdfPlanejamento({ ano, linhas, nomeDe, filtros, usuario: r.s.usuario.nome });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="planejamento-${ano}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
