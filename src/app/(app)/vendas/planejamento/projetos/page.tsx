import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { comEscopo } from "@/lib/db";
import { hojeBR } from "@/lib/datas";
import { listarProjetos } from "@/lib/projetos";
import { AbasVendas } from "../../abas";
import { SubAbasPlanejamento } from "../sub-abas";
import { Projetos } from "./projetos";

export const dynamic = "force-dynamic";

export default async function PaginaProjetos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { usuario, escopo } = await exigir("cliente.ver");
  const sp = await searchParams;
  const atual = hojeBR().getUTCFullYear();
  const n = Number(sp.ano);
  // Mesmo ano padrão do Planejamento: em dezembro já abre o ano seguinte
  const ano = Number.isInteger(n) && n >= 2020 && n <= 2100 ? n : atual + (hojeBR().getUTCMonth() === 11 ? 1 : 0);
  const [linhas, equipe, produtos] = await Promise.all([
    listarProjetos(escopo, ano),
    comEscopo(escopo, (tx) => tx.vendedor.findMany({ where: { ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } })),
    comEscopo(escopo, (tx) => tx.produto.findMany({ where: { ativo: true }, orderBy: { descricao: "asc" }, select: { id: true, descricao: true }, take: 5000 })),
  ]);

  return (
    <div className="tela-cheia space-y-4">
      <AbasVendas atual="planejamento" />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Planejamento {ano}</h1>
          <p className="text-sm text-slate-600">Projetos de produtos da empresa: produtos que precisam ser desenvolvidos ou estudados. Tudo salva sozinho e aparece na hora para quem estiver com a tela aberta.</p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Link className="btn-sec px-3" href={`/vendas/planejamento/projetos?ano=${ano - 1}`} aria-label={`Ano ${ano - 1}`}>← <span className="hidden sm:inline">{ano - 1}</span></Link>
          <Link className="btn-sec px-3" href={`/vendas/planejamento/projetos?ano=${ano + 1}`} aria-label={`Ano ${ano + 1}`}><span className="hidden sm:inline">{ano + 1}</span> →</Link>
        </div>
      </div>
      <SubAbasPlanejamento ano={ano} atual="projetos" />
      <Projetos key={ano} ano={ano} inicial={linhas} eu={usuario.id} equipe={equipe}
        produtos={produtos.map((p) => ({ id: p.id, nome: p.descricao }))} podeEditar={pode(usuario, "cliente.editar")} />
    </div>
  );
}
