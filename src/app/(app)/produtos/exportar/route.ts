import { NextResponse } from "next/server";
import { obterSessao } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { deIdx, detalheProduto, listaProdutos } from "@/lib/produtos";
import { rotuloMes } from "@/lib/vendas";

/** Exporta para Excel (CSV com ; e vírgula decimal, como o Excel em português espera). */
export async function GET(req: Request) {
  const sessao = await obterSessao();
  if (!sessao || !pode(sessao.usuario, "faturamento.ver")) return new NextResponse("Sem acesso", { status: 403 });
  const u = new URL(req.url).searchParams;
  const f = { de: u.get("de") ?? undefined, ate: u.get("ate") ?? undefined, clienteId: u.get("cliente") ?? undefined, vendedorId: u.get("vendedor") ?? undefined, linha: u.get("linha") ?? undefined, q: u.get("q") ?? undefined };
  const verMargem = pode(sessao.usuario, "margem.ver");
  const n = (v: number | null | undefined, d = 2) => (v === null || v === undefined ? "" : v.toFixed(d).replace(".", ","));
  const t = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
  const linhas: string[] = [];
  let nome = "produtos";

  const produtoId = u.get("produto");
  if (produtoId) {
    const d = await detalheProduto(sessao.escopo, produtoId, f, verMargem);
    if (!d || !d.per) return new NextResponse("Sem dados", { status: 404 });
    const per = d.per;
    nome = `produto-${d.produto.descricao.replace(/[^A-Za-z0-9]+/g, "-")}`;
    linhas.push(["Código", "Cliente", "Vendedor", "Valor", "Quantidade", "Preço médio", "Período anterior", ...per.meses.map(rot),
      ...(verMargem ? ["Preço atual", "MLR %", "Preço mínimo", "Preço ideal", "Frete"] : [])].map(t).join(";"));
    for (const l of d.linhas) {
      linhas.push([t(l.codigo ?? ""), t(l.nome), t(l.vendedor ?? ""), n(l.valor), n(l.quantidade, 0), l.quantidade ? n(l.valor / l.quantidade) : "", n(l.anterior),
        ...l.porMes.map((v) => n(v)),
        ...(verMargem ? [n(l.preco?.preco, 3), n(l.preco?.mlr), n(l.preco?.minimo), n(l.preco?.ideal), n(l.preco?.frete)] : [])].join(";"));
    }
  } else {
    const d = await listaProdutos(sessao.escopo, f, verMargem);
    if (!d) return new NextResponse("Sem dados", { status: 404 });
    linhas.push(["Produto", "Valor", "Participação %", "Quantidade", "Preço médio", "Clientes", "Período anterior", ...d.per.meses.map(rot), ...(verMargem ? ["MLR %"] : [])].map(t).join(";"));
    for (const p of d.lista) {
      linhas.push([t(p.nome), n(p.valor), n(p.participacao * 100), n(p.quantidade, 0), p.quantidade ? n(p.valor / p.quantidade) : "", String(p.clientes), n(p.anterior),
        ...p.porMes.map((v) => n(v)), ...(verMargem ? [n(p.mlr)] : [])].join(";"));
    }
  }
  return new NextResponse("﻿" + linhas.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"` },
  });
}
