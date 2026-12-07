import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { dadosRelatorio } from "@/lib/planejamento";
import { lerFiltro, NOME_PRIORIDADE, NOME_STATUS, passaFiltro } from "@/lib/planejamento-filtro";
import { gerarXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/** Planilha Excel (.xlsx) das estratégias, com os mesmos filtros da tela. */
export async function GET(req: NextRequest) {
  const r = await sessaoApi("cliente.ver");
  if ("erro" in r) return r.erro;
  const ano = Number(req.nextUrl.searchParams.get("ano")) || new Date().getFullYear();
  const f = lerFiltro(req.nextUrl.searchParams);
  const { linhas, nomeDe } = await dadosRelatorio(r.s.escopo, ano, (l) => passaFiltro(l, f));
  const arquivo = gerarXlsx(`Planejamento ${ano}`, [
    { titulo: "Cliente", largura: 34 }, { titulo: "Vendedor (carteira)", largura: 16 }, { titulo: "Estratégia", largura: 46, tipo: "longo" },
    { titulo: "Produto", largura: 24 }, { titulo: "Situação", largura: 14 }, { titulo: "Prioridade", largura: 11 },
    { titulo: "Responsáveis", largura: 24 }, { titulo: "Prazo", largura: 12, tipo: "data" }, { titulo: "Potencial", largura: 16, tipo: "moeda" },
    { titulo: "Notas", largura: 50, tipo: "longo" }, { titulo: "Última alteração", largura: 20 },
  ], linhas.map((l) => [
    l.cliente, l.vendedor ?? "", l.titulo, l.produto ?? "", NOME_STATUS[l.status], NOME_PRIORIDADE[l.prioridade],
    l.responsaveis.map(nomeDe).join(", "), l.prazo ? new Date(`${l.prazo}T00:00:00Z`) : null, l.potencial,
    l.descricao ?? "", `${l.atualizadoPor ?? ""} ${new Date(l.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`.trim(),
  ]), `Planejamento ${ano} · ${linhas.length} estratégias`);
  return new NextResponse(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="planejamento-${ano}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
