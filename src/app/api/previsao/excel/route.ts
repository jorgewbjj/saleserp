import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { hojeBR } from "@/lib/datas";
import { dadosPrevisao, deIdx, type Par } from "@/lib/previsao";
import { rotuloMes } from "@/lib/vendas";
import { gerarXlsx, type Celula, type Coluna } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/** Planilha da previsão de um vendedor no mesmo formato da tela (cliente, produtos, total do cliente). */
export async function GET(req: NextRequest) {
  const r = await sessaoApi("faturamento.ver");
  if ("erro" in r) return r.erro;
  const sp = req.nextUrl.searchParams;
  const emValor = sp.get("ver") === "valor";
  const d = await dadosPrevisao(r.s.escopo, { vendedorId: sp.get("vendedor") ?? undefined, base: Number(sp.get("base")) || undefined }, hojeBR(), r.s.usuario.vendedorId);
  if (!d || !d.aba) return new NextResponse("Sem dados", { status: 404 });

  const rot = (i: number) => { const x = deIdx(i); return rotuloMes(x.ano, x.mes); };
  const tipo = emValor ? "moeda" : "texto";
  const v = (p: Par) => Math.round((emValor ? p.valor : p.quantidade) * 100) / 100;
  const colunas: Coluna[] = [
    { titulo: "Cliente \\ Produto", largura: 36 }, { titulo: "Código", largura: 10 },
    ...d.mesesReal.map((m) => ({ titulo: `Realizado ${rot(m)}`, largura: 13, tipo }) as Coluna),
    { titulo: `${rot(d.mesAtual)} até agora`, largura: 14, tipo },
    ...d.mesesPrevisao.map((m) => ({ titulo: `Previsão ${rot(m)}`, largura: 13, tipo }) as Coluna),
    { titulo: "Meses com compra na base", largura: 12 },
  ];
  const linhas: Celula[][] = [];
  for (const c of d.lista) {
    linhas.push([c.nome]);
    for (const p of c.produtos) {
      linhas.push([`   ${p.descricao}`, p.codigo, ...p.realizado.map(v), v(p.atual), ...d.mesesPrevisao.map(() => v(p.media)), `${p.mesesComCompra}/${d.mesesBase.length}`]);
    }
    linhas.push([`Total ${c.nome}`, "", ...c.realizado.map(v), v(c.atual), ...d.mesesPrevisao.map(() => v(c.media))]);
    linhas.push([]);
  }
  linhas.push([`Total ${d.aba.nome}`, "", ...d.total.realizado.map(v), v(d.total.atual), ...d.mesesPrevisao.map(() => v(d.total.media))]);

  const titulo = `Previsão de vendas · ${d.aba.nome} · ${emValor ? "R$" : "quantidade"} · base ${d.mesesBase.map(rot).join(", ")}`;
  const arquivo = gerarXlsx(`Previsão ${d.aba.nome}`, colunas, linhas, titulo);
  const nome = d.aba.nome.normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();
  return new NextResponse(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="previsao-${nome}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
