import Link from "next/link";
import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { hojeBR } from "@/lib/datas";
import { campoMeta } from "@/lib/metas";
import { copiarAnoAnterior, salvarMetas } from "./actions";
import { GradeMetas } from "./grade";

export default async function Metas({ searchParams }: { searchParams: Promise<{ ano?: string; msg?: string; erro?: string }> }) {
  const { usuario, escopo } = await exigir("meta.ver");
  const editavel = pode(usuario, "meta.definir");
  const sp = await searchParams;
  const atual = hojeBR().getUTCFullYear();
  const ano = /^\d{4}$/.test(sp.ano ?? "") ? Number(sp.ano) : atual;

  const { metas, vendedores, anos } = await comEscopo(escopo, async (tx) => ({
    metas: await tx.meta.findMany({ where: { ano } }),
    vendedores: await tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, select: { id: true, nome: true, ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] }),
    anos: (await tx.meta.groupBy({ by: ["ano"] })).map((a) => a.ano),
  }));

  // Ativos sempre; inativos só se tiverem meta neste ano
  const comMeta = new Set(metas.map((m) => m.vendedorId));
  const colunas = vendedores.filter((v) => v.ativo || comMeta.has(v.id));
  const iniciais = Object.fromEntries(metas.map((m) => [campoMeta(m.mes, m.vendedorId), Number(m.valor)]));
  // Atalhos: ano passado, este e os dois próximos (anos antigos pelas setas)
  const listaAnos = [...new Set([atual - 1, atual, atual + 1, atual + 2, ano, ...anos.filter((a) => a > atual)])].sort((a, b) => a - b);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-xl font-extrabold sm:text-[28px]">Metas de {ano}</h1>
        <nav className="flex flex-wrap items-center gap-2" aria-label="Ano">
          <Link href={`/metas?ano=${ano - 1}`} className="btn-sec" aria-label="Ano anterior">‹</Link>
          {listaAnos.map((a) => (
            <Link key={a} href={`/metas?ano=${a}`} aria-current={a === ano ? "page" : undefined}
              className={a === ano ? "btn" : "btn-sec"}>{a}</Link>
          ))}
          <Link href={`/metas?ano=${ano + 1}`} className="btn-sec" aria-label="Próximo ano">›</Link>
        </nav>
      </div>

      <p className="text-sm text-slate-600">
        Meta mensal da empresa e de cada vendedor. É a meta usada na Programação e no Painel: atingido = faturado ÷ meta (programado não conta).
        {editavel ? " Deixe o campo vazio para tirar a meta do mês." : " Só administrador e diretor alteram as metas."}
        {" "}Se o mês não tiver meta da empresa, vale a soma dos vendedores.
      </p>

      {sp.msg && <p role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{sp.msg.slice(0, 300)}</p>}
      {sp.erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.erro.slice(0, 300)}</p>}

      <GradeMetas key={`${ano}:${JSON.stringify(iniciais)}`} ano={ano} vendedores={colunas} iniciais={iniciais} editavel={editavel} acao={salvarMetas} />

      {editavel && (
        <form action={copiarAnoAnterior} className="text-sm text-slate-600">
          <input type="hidden" name="ano" value={ano} />
          <button className="text-blue-600 hover:underline">Copiar as metas de {ano - 1}</button> para os meses ainda vazios de {ano}.
        </form>
      )}
    </div>
  );
}
