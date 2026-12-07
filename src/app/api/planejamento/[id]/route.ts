import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { editarEstrategia, excluirEstrategia, lerCampos } from "@/lib/planejamento";
import { comEscopo } from "@/lib/db";
import { avisar } from "@/lib/tempo-real";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const { id } = await params;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
  const dados = lerCampos(b as Record<string, unknown>);
  if (typeof dados === "string") return NextResponse.json({ erro: dados }, { status: 400 });
  const linha = await editarEstrategia(r.s.escopo, r.s.usuario, id, dados);
  if (!linha) return NextResponse.json({ erro: "Estratégia não encontrada (pode ter sido excluída)." }, { status: 404 });
  avisar({ canal: `planejamento:${linha.ano}`, id, tipo: "editou", por: r.s.usuario.id, porNome: r.s.usuario.nome });
  return NextResponse.json({ linha });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const { id } = await params;
  const ano = Number(req.nextUrl.searchParams.get("ano"));
  if (!(await excluirEstrategia(r.s.escopo, id))) return NextResponse.json({ erro: "Estratégia não encontrada." }, { status: 404 });
  await comEscopo(r.s.escopo, (tx) => tx.auditoria.create({ data: { usuarioId: r.s.usuario.id, acao: "estrategia.excluir", entidade: "estrategia", entidadeId: id, dados: {} } })).catch(() => {});
  avisar({ canal: `planejamento:${ano}`, id, tipo: "excluiu", por: r.s.usuario.id, porNome: r.s.usuario.nome });
  return NextResponse.json({ ok: true });
}
