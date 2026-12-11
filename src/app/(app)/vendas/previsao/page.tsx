import Link from "next/link";
import { Fragment } from "react";
import { exigir } from "@/lib/sessao";
import { hojeBR } from "@/lib/datas";
import { dadosPrevisao, deIdx, type Par } from "@/lib/previsao";
import { rotuloMes } from "@/lib/vendas";
import { AbasVendas } from "../abas";
import { dica } from "@/lib/explicacoes";

export const dynamic = "force-dynamic";

const rot = (i: number) => { const d = deIdx(i); return rotuloMes(d.ano, d.mes); };
const dataBR = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

export default async function PaginaPrevisao({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { usuario, escopo } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const emValor = sp.ver === "valor";
  const d = await dadosPrevisao(escopo, { vendedorId: sp.vendedor, q: sp.q, base: Number(sp.base) || undefined }, hojeBR(), usuario.vendedorId);

  const fmt = (p: Par) => {
    const v = emValor ? p.valor : p.quantidade;
    if (!v) return <span className="text-slate-300">0</span>;
    return v.toLocaleString("pt-BR", emValor
      ? { style: "currency", currency: "BRL", maximumFractionDigits: 0 }
      : { maximumFractionDigits: 0 });
  };
  const link = (mudar: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const tudo = { vendedor: d?.aba?.id, ver: sp.ver, q: sp.q, base: sp.base, ...mudar };
    for (const [k, v] of Object.entries(tudo)) if (v) u.set(k, v);
    return `/vendas/previsao?${u}`;
  };

  if (!d || !d.aba) {
    return (
      <div className="space-y-3">
        <AbasVendas atual="previsao" />
        <h1 className="text-2xl font-extrabold">Previsão de vendas</h1>
        <p className="card text-sm text-slate-600">
          Ainda não há vendas para calcular a previsão. Importe o Relatório 12 em <Link className="underline" href="/importar">Importar</Link>.
        </p>
      </div>
    );
  }

  const colsReal = d.mesesReal.length;
  const colsPrev = d.mesesPrevisao.length;
  const cab = "px-2 py-1.5 text-right font-semibold whitespace-nowrap";
  const cel = "px-2 py-1 text-right tabular-nums whitespace-nowrap";
  const fixa = "sticky left-0 z-10 bg-white";
  const MED = `Previsão do mês = soma de ${d.mesesBase.length ? d.mesesBase.map(rot).join(", ") : "—"} ÷ ${d.base} (média dos últimos meses completos, Relatório 12 sem IPI). Programado não entra.`;

  return (
    <div className="space-y-4">
      <AbasVendas atual="previsao" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Previsão de vendas</h1>
          <p className="text-sm text-slate-600">
            Previsão de cada mês = média mensal de {d.mesesBase.length ? d.mesesBase.map(rot).join(", ") : "—"} ({d.base} últimos meses completos).
            Fonte: Relatório 12 (faturado sem IPI){d.dataBase && <> · última data base {dataBR(d.dataBase)}</>}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <nav className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            <Link href={link({ ver: undefined })} className={`rounded-lg px-2.5 py-1.5 ${!emValor ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>Quantidade</Link>
            <Link href={link({ ver: "valor" })} className={`rounded-lg px-2.5 py-1.5 ${emValor ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>R$</Link>
          </nav>
          <a className="btn-sec" href={`/api/previsao/excel?${new URLSearchParams({ vendedor: d.aba.id, ...(sp.ver ? { ver: sp.ver } : {}), ...(sp.base ? { base: sp.base } : {}) })}`}>Excel</a>
        </div>
      </div>

      {d.abas.length > 1 && (
        <nav className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {d.abas.map((a) => (
            <Link key={a.id} href={link({ vendedor: a.id, q: undefined })} aria-current={a.id === d.aba!.id ? "page" : undefined}
              className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${a.id === d.aba!.id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
              {a.nome} <span className="font-normal text-slate-400">{a.clientes}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <div className="card"><p className="text-xs text-slate-500">Clientes</p><p className="text-[15px] font-semibold tabular-nums sm:text-xl"><span {...dica("Clientes desta aba (carteira do vendedor) que aparecem na previsão.")}>{d.lista.length}</span></p></div>
        <div className="card"><p className="text-xs text-slate-500">Média mensal da base</p><p className="text-[15px] font-semibold tabular-nums sm:text-xl"><span {...dica(MED)}>{fmt(d.total.media)}</span></p></div>
        <div className="card"><p className="text-xs text-slate-500">Realizado em {rot(d.mesAtual)} até agora</p><p className="text-[15px] font-semibold tabular-nums sm:text-xl"><span {...dica(`Vendido em ${rot(d.mesAtual)}, do dia 1 até a última data base do Relatório 12.`)}>{fmt(d.total.atual)}</span></p>
          {d.total.media[emValor ? "valor" : "quantidade"] > 0 && <p className="text-xs text-slate-500" {...dica(`Realizado em ${rot(d.mesAtual)} até agora ÷ previsão de ${rot(d.mesAtual)} (média da base).`)}>{Math.round((d.total.atual[emValor ? "valor" : "quantidade"] / d.total.media[emValor ? "valor" : "quantidade"]) * 100)}% da previsão do mês</p>}</div>
        <div className="card"><p className="text-xs text-slate-500">Previsão {rot(d.mesesPrevisao[0])} a {rot(d.mesesPrevisao.at(-1)!)}</p>
          <p className="text-[15px] font-semibold tabular-nums sm:text-xl"><span {...dica(`Média mensal da base × ${colsPrev} meses de previsão.`)}>{fmt({ valor: d.total.media.valor * colsPrev, quantidade: d.total.media.quantidade * colsPrev })}</span></p></div>
      </div>

      <form className="flex gap-2" action="/vendas/previsao">
        <input type="hidden" name="vendedor" value={d.aba.id} />
        {sp.ver && <input type="hidden" name="ver" value={sp.ver} />}
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Buscar cliente ou produto" className="input max-w-xs" />
        <select name="base" defaultValue={String(d.base)} className="input w-auto" aria-label="Meses da base">
          {[3, 6, 12].map((n) => <option key={n} value={n}>Base {n} meses</option>)}
        </select>
        <button className="btn-sec">Ver</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th rowSpan={2} className={`${fixa} bg-slate-50 px-3 py-1.5 text-left font-semibold`}>Cliente \ Produto</th>
              <th rowSpan={2} className="hidden px-2 py-1.5 text-left font-semibold sm:table-cell">Código</th>
              <th colSpan={colsReal} className="border-l border-slate-200 px-2 py-1 text-center font-bold tracking-wide">REALIZADO</th>
              <th rowSpan={2} className={`${cab} border-l border-slate-200 bg-amber-50`}>{rot(d.mesAtual)}<br /><span className="font-normal">até agora</span></th>
              <th colSpan={colsPrev} className="border-l border-slate-200 bg-blue-50 px-2 py-1 text-center font-bold tracking-wide text-blue-800"><span {...dica(MED)}>PREVISÃO</span></th>
              <th rowSpan={2} className={`${cab} border-l border-slate-200`}><span {...dica("Em quantos meses da base o cliente comprou o produto.")}>Base</span></th>
            </tr>
            <tr>
              {d.mesesReal.map((m, i) => <th key={m} className={`${cab} ${i === 0 ? "border-l border-slate-200" : ""}`}>{rot(m)}</th>)}
              {d.mesesPrevisao.map((m, i) => <th key={m} className={`${cab} bg-blue-50 text-blue-800 ${i === 0 ? "border-l border-slate-200" : ""}`}>{rot(m)}</th>)}
            </tr>
          </thead>
          <tbody>
            {d.lista.length === 0 && (
              <tr><td colSpan={colsReal + colsPrev + 4} className="px-3 py-6 text-center text-slate-500">Nenhum cliente encontrado.</td></tr>
            )}
            {d.lista.map((c) => (
              <Fragment key={c.clienteId}>
                <tr className="border-t-2 border-slate-200 bg-slate-50/60">
                  <td colSpan={colsReal + colsPrev + 4} className="px-3 pb-1 pt-3 font-bold text-slate-900">
                    <span className="sticky left-3">{c.nome}{c.codigo && <span className="ml-2 text-xs font-normal text-slate-400">{c.codigo}</span>}</span>
                  </td>
                </tr>
                {c.produtos.map((p) => {
                  const parado = p.mesesComCompra === 0;
                  return (
                    <tr key={p.produtoId} className={`border-t border-slate-100 ${parado ? "text-slate-400" : ""}`}>
                      <td className={`${fixa} max-w-[16rem] truncate px-3 py-1 pl-5`} title={p.descricao}>{p.descricao}</td>
                      <td className="hidden px-2 py-1 text-xs text-slate-400 sm:table-cell">{p.codigo}</td>
                      {p.realizado.map((r, i) => <td key={i} className={`${cel} ${i === 0 ? "border-l border-slate-100" : ""}`}>{fmt(r)}</td>)}
                      <td className={`${cel} border-l border-slate-100 bg-amber-50/50`}>{fmt(p.atual)}</td>
                      {d.mesesPrevisao.map((m, i) => <td key={m} {...dica(MED, true)} className={`${cel} bg-blue-50/40 font-medium ${i === 0 ? "border-l border-slate-100" : ""}`}>{fmt(p.media)}</td>)}
                      <td className={`${cel} border-l border-slate-100 text-xs text-slate-500`} title="Meses da base com compra">{p.mesesComCompra}/{d.mesesBase.length}</td>
                    </tr>
                  );
                })}
                <tr className="border-t border-slate-200 font-semibold">
                  <td className={`${fixa} px-3 py-1 pl-5 text-xs uppercase text-slate-500`}>Total {c.nome}</td>
                  <td className="hidden sm:table-cell" />
                  {c.realizado.map((r, i) => <td key={i} className={`${cel} ${i === 0 ? "border-l border-slate-100" : ""}`}>{fmt(r)}</td>)}
                  <td className={`${cel} border-l border-slate-100 bg-amber-50/50`}>{fmt(c.atual)}</td>
                  {d.mesesPrevisao.map((m, i) => <td key={m} className={`${cel} bg-blue-50/40 ${i === 0 ? "border-l border-slate-100" : ""}`}>{fmt(c.media)}</td>)}
                  <td />
                </tr>
              </Fragment>
            ))}
          </tbody>
          {d.lista.length > 0 && (
            <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold">
              <tr>
                <td className={`${fixa} bg-slate-50 px-3 py-2`}>Total {d.aba.nome}</td>
                <td className="hidden sm:table-cell" />
                {d.total.realizado.map((r, i) => <td key={i} className={`${cel} ${i === 0 ? "border-l border-slate-200" : ""}`}>{fmt(r)}</td>)}
                <td className={`${cel} border-l border-slate-200 bg-amber-50`}>{fmt(d.total.atual)}</td>
                {d.mesesPrevisao.map((m, i) => <td key={m} className={`${cel} bg-blue-50 ${i === 0 ? "border-l border-slate-200" : ""}`}>{fmt(d.total.media)}</td>)}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Produtos em cinza não foram comprados nos meses da base (previsão zero). A coluna Base mostra em quantos meses da base o cliente comprou o produto.
        O programado (pedidos em aberto) não entra no cálculo.
      </p>
    </div>
  );
}
