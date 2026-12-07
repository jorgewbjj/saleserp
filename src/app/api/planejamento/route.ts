import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { criarEstrategia, listarEstrategias } from "@/lib/planejamento";
import { avisar } from "@/lib/tempo-real";

export const dynamic = "force-dynamic";
const lerAno = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null; };

export async function GET(req: NextRequest) {
  const r = await sessaoApi("cliente.ver");
  if ("erro" in r) return r.erro;
  const ano = lerAno(req.nextUrl.searchParams.get("ano"));
  if (!ano) return NextResponse.json({ erro: "Ano inválido." }, { status: 400 });
  return NextResponse.json({ linhas: await listarEstrategias(r.s.escopo, ano) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const b = await req.json().catch(() => ({}));
  const ano = lerAno(b.ano);
  const clienteId = typeof b.clienteId === "string" ? b.clienteId : "";
  if (!ano || !clienteId) return NextResponse.json({ erro: "Escolha o cliente." }, { status: 400 });
  const titulo = String(b.titulo ?? "").trim().slice(0, 300);
  const linha = await criarEstrategia(r.s.escopo, r.s.usuario, ano, clienteId, titulo);
  if (!linha) return NextResponse.json({ erro: "Cliente fora da sua carteira." }, { status: 404 });
  avisar({ canal: `planejamento:${ano}`, id: linha.id, tipo: "criou", por: r.s.usuario.id, porNome: r.s.usuario.nome });
  return NextResponse.json({ linha });
}
