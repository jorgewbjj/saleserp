import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { comEscopo } from "@/lib/db";
import { normalizarNome } from "@/lib/importacao/texto";
import { obterSessao } from "@/lib/sessao";

export const dynamic = "force-dynamic";

/**
 * Nomes dos produtos ativos, para a sugestão ao digitar em qualquer campo (SugestaoProduto no layout).
 * Qualquer usuário logado pode ler: é só a lista de nomes, sem valores.
 */
export async function GET() {
  const s = await obterSessao();
  if (!s) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  const produtos = await comEscopo(s.escopo, (tx) =>
    tx.produto.findMany({ where: { ativo: true }, select: { descricao: true }, orderBy: { descricao: "asc" }, take: 5000 }));
  const nomes = [...new Set(produtos.map((p) => p.descricao.replace(/\s+/g, " ").trim()).filter(Boolean))];
  return NextResponse.json({ nomes }, { headers: { "Cache-Control": "private, max-age=300" } });
}

/**
 * Cadastra um produto digitado na tela (ex.: Planejamento).
 * O código segue a mesma regra da importação (nome normalizado): se o produto já existe, ou vier depois
 * no relatório de vendas com o mesmo nome, é o mesmo registro. Nunca duplica.
 */
export async function POST(req: NextRequest) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const b = await req.json().catch(() => ({}));
  const descricao = String(b.nome ?? "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 160);
  if (descricao.length < 2) return NextResponse.json({ erro: "Digite o nome do produto." }, { status: 400 });
  const codigo = normalizarNome(descricao);
  const criar = () => comEscopo(r.s.escopo, async (tx) => {
    const existe = await tx.produto.findUnique({ where: { codigo }, select: { id: true, descricao: true } });
    if (existe) return { ...existe, novo: false };
    const p = await tx.produto.create({ data: { codigo, descricao }, select: { id: true, descricao: true } });
    await tx.auditoria.create({ data: { usuarioId: r.s.usuario.id, acao: "produto.criar", entidade: "produto", entidadeId: p.id, dados: { descricao, origem: "planejamento" } } });
    return { ...p, novo: true };
  });
  // Duas pessoas cadastrando o mesmo nome ao mesmo tempo: a segunda recebe o que a primeira criou
  const produto = await criar().catch(() => criar());
  return NextResponse.json({ produto });
}
