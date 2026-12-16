import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { comEscopo } from "@/lib/db";
import { hojeBR } from "@/lib/datas";
import { anosFaturadoPlanejamento, ateMesComparavel, clientesBase, listarEstrategias } from "@/lib/planejamento";
import { lerFiltro } from "@/lib/planejamento-filtro";
import { AbasVendas } from "../abas";
import { Planejamento } from "./planejamento";
import { SubAbasPlanejamento } from "./sub-abas";
import { nomeCliente } from "@/lib/nome-curto";

export const dynamic = "force-dynamic";

export default async function PaginaPlanejamento({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { usuario, escopo } = await exigir("cliente.ver");
  const sp = await searchParams;
  const atual = hojeBR().getUTCFullYear();
  const n = Number(sp.ano);
  const ano = Number.isInteger(n) && n >= 2020 && n <= 2100 ? n : atual + (hojeBR().getUTCMonth() === 11 ? 1 : 0);
  const verValores = pode(usuario, "faturamento.ver");
  const ateMes = ateMesComparavel(ano, hojeBR());
  const anosFat = anosFaturadoPlanejamento(hojeBR());
  // Margem do cliente só para quem vê margem (e valores): MLR ponderado pelo faturado do ano atual
  const verMargem = verValores && pode(usuario, "margem.ver");
  const anoMargem = anosFat[anosFat.length - 1];
  const [linhas, base, clientes, equipe, produtos] = await Promise.all([
    listarEstrategias(escopo, ano),
    clientesBase(escopo, ano, ateMes, anosFat, verMargem ? anoMargem : null),
    comEscopo(escopo, (tx) => tx.cliente.findMany({ orderBy: { razaoSocial: "asc" }, select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true } })),
    comEscopo(escopo, (tx) => tx.vendedor.findMany({ where: { ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } })),
    comEscopo(escopo, (tx) => tx.produto.findMany({ where: { ativo: true }, orderBy: { descricao: "asc" }, select: { id: true, descricao: true }, take: 5000 })),
  ]);

  return (
    <div className="tela-cheia space-y-4">
      <AbasVendas atual="planejamento" />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Planejamento {ano}</h1>
          <p className="text-sm text-slate-600">Estratégias do ano por cliente. Aparecem todos os clientes do Relatório 12 de {ano - 2} e {ano - 1}. Tudo salva sozinho e aparece na hora para quem estiver com a tela aberta.</p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Link className="btn-sec px-3" href={`/vendas/planejamento?ano=${ano - 1}`} aria-label={`Ano ${ano - 1}`}>← <span className="hidden sm:inline">{ano - 1}</span></Link>
          <Link className="btn-sec px-3" href={`/vendas/planejamento?ano=${ano + 1}`} aria-label={`Ano ${ano + 1}`}><span className="hidden sm:inline">{ano + 1}</span> →</Link>
        </div>
      </div>
      <SubAbasPlanejamento ano={ano} atual="clientes" />
      <Planejamento key={ano} ano={ano} inicial={linhas} eu={usuario.id} verValores={verValores}
        ateMes={ateMes} anosFat={anosFat} anoMargem={verMargem ? anoMargem : null}
        base={verValores ? base : base.map((c) => ({ ...c, fat: {}, comp: [0, 0] as [number, number], margem: [0, 0] as [number, number] }))}
        clientes={clientes.map((c) => ({ id: c.id, nome: nomeCliente(c), codigo: c.codigo, completo: c.razaoSocial }))}
        equipe={equipe} produtos={produtos.map((p) => ({ id: p.id, nome: p.descricao }))} podeEditar={pode(usuario, "cliente.editar")} filtroInicial={lerFiltro(sp)} />
    </div>
  );
}
