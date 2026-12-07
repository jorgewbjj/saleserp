import { NextResponse, type NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { normalizarNome } from "@/lib/importacao/texto";
import { nomeCliente } from "@/lib/nome-curto";

export const dynamic = "force-dynamic";

/**
 * Cadastra um cliente digitado na tela (ex.: Planejamento), sem duplicar:
 * procura em toda a base (razão social ou fantasia, sem acento/maiúscula). Se já existe e a pessoa enxerga, devolve o mesmo;
 * se existe em outra carteira, avisa em vez de criar outro.
 */
export async function POST(req: NextRequest) {
  const r = await sessaoApi("cliente.editar");
  if ("erro" in r) return r.erro;
  const b = await req.json().catch(() => ({}));
  const nome = String(b.nome ?? "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 160);
  if (nome.length < 2) return NextResponse.json({ erro: "Digite o nome do cliente." }, { status: 400 });
  const alvo = normalizarNome(nome);
  const { s } = r;

  const todos = await comEscopo(ESCOPO_SISTEMA, (tx) =>
    tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, vendedor: { select: { nome: true } } } }));
  const existe = todos.find((c) => normalizarNome(c.razaoSocial) === alvo)
    ?? todos.find((c) => (c.nomeFantasia && normalizarNome(c.nomeFantasia) === alvo) || (c.nomeCurto && normalizarNome(c.nomeCurto) === alvo));
  if (existe) {
    const visivel = await comEscopo(s.escopo, (tx) => tx.cliente.findUnique({ where: { id: existe.id }, select: { id: true } }));
    if (!visivel) {
      return NextResponse.json({ erro: `${nomeCliente(existe)} já está cadastrado na carteira de ${existe.vendedor?.nome ?? "outro vendedor"}.` }, { status: 409 });
    }
    return NextResponse.json({ cliente: { id: existe.id, nome: nomeCliente(existe), novo: false } });
  }
  const novo = await comEscopo(s.escopo, async (tx) => {
    // Cliente novo fica na carteira de quem cadastrou (vendedor); quem vê tudo aloca depois em Clientes
    const c = await tx.cliente.create({ data: { razaoSocial: nome, vendedorId: s.escopo.tudo ? null : s.usuario.vendedorId }, select: { id: true, razaoSocial: true } });
    await tx.auditoria.create({ data: { usuarioId: s.usuario.id, acao: "cliente.criar", entidade: "cliente", entidadeId: c.id, dados: { razaoSocial: nome, origem: "planejamento" } } });
    return c;
  });
  return NextResponse.json({ cliente: { id: novo.id, nome: novo.razaoSocial, novo: true } });
}
