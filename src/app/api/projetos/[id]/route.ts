import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { canalProjetos, editarProjeto, excluirProjeto, lerCamposProjeto } from "@/lib/projetos";
import { comEscopo } from "@/lib/db";
import { avisar } from "@/lib/tempo-real";
import { pode } from "@/lib/rbac";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const { id } = await params;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
  const dados = lerCamposProjeto(b as Record<string, unknown>);
  if (typeof dados === "string") return NextResponse.json({ erro: dados }, { status: 400 });
  const linha = await editarProjeto(r.s.escopo, r.s.usuario, id, dados, pode(r.s.usuario, "faturamento.ver"));
  if (linha === "cliente") return NextResponse.json({ erro: "Cliente fora da sua carteira." }, { status: 400 });
  if (!linha) return NextResponse.json({ erro: "Projeto não encontrado (pode ter sido excluído)." }, { status: 404 });
  avisar({ canal: canalProjetos(linha.area, linha.ano), id, tipo: "editou", por: r.s.usuario.id, porNome: r.s.usuario.nome });
  return NextResponse.json({ linha });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const { id } = await params;
  const ano = Number(req.nextUrl.searchParams.get("ano"));
  if (!(await excluirProjeto(r.s.escopo, id))) return NextResponse.json({ erro: "Projeto não encontrado." }, { status: 404 });
  await comEscopo(r.s.escopo, (tx) => tx.auditoria.create({ data: { usuarioId: r.s.usuario.id, acao: "projeto.excluir", entidade: "projeto_ano", entidadeId: id, dados: {} } })).catch(() => {});
  avisar({ canal: canalProjetos(req.nextUrl.searchParams.get("area"), ano), id, tipo: "excluiu", por: r.s.usuario.id, porNome: r.s.usuario.nome });
  return NextResponse.json({ ok: true });
}
