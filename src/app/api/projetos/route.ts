import { NextResponse, type NextRequest } from "next/server";
import type { TipoProjeto } from "@prisma/client";
import { sessaoApi } from "@/lib/api-sessao";
import { canalProjetos, criarProjeto, listarProjetos, TIPOS_PROJETO } from "@/lib/projetos";
import { pode } from "@/lib/rbac";
import { avisar } from "@/lib/tempo-real";

export const dynamic = "force-dynamic";
const lerArea = (v: unknown) => (v === "COMERCIAL" ? "COMERCIAL" : "PRODUTO") as "COMERCIAL" | "PRODUTO";
const lerAno = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null; };

export async function GET(req: NextRequest) {
  const r = await sessaoApi("cliente.ver");
  if ("erro" in r) return r.erro;
  const ano = lerAno(req.nextUrl.searchParams.get("ano"));
  if (!ano) return NextResponse.json({ erro: "Ano inválido." }, { status: 400 });
  return NextResponse.json({ linhas: await listarProjetos(r.s.escopo, ano, lerArea(req.nextUrl.searchParams.get("area")), pode(r.s.usuario, "faturamento.ver")) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const b = await req.json().catch(() => ({}));
  const ano = lerAno(b.ano);
  if (!ano) return NextResponse.json({ erro: "Ano inválido." }, { status: 400 });
  const tipo: TipoProjeto = TIPOS_PROJETO.includes(b.tipo) ? b.tipo : "PRODUTO_NOVO";
  const area = lerArea(b.area);
  const linha = await criarProjeto(r.s.escopo, r.s.usuario, ano, tipo, area);
  avisar({ canal: canalProjetos(area, ano), id: linha.id, tipo: "criou", por: r.s.usuario.id, porNome: r.s.usuario.nome });
  return NextResponse.json({ linha });
}
