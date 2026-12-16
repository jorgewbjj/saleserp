import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/sessao";
import { comEscopo } from "@/lib/db";
import { brl } from "@/lib/indicadores";
import { deIdx, detalheProduto } from "@/lib/produtos";
import { rotuloMes } from "@/lib/vendas";
import { GraficoLinhaPreco, GraficoSerieMensal } from "@/components/graficos";
import { corCalor, Mini } from "@/components/mini";
import { Filtros, qs, textosPeriodo, Variacao } from "../filtros";
import { dica, EXPLICA } from "@/lib/explicacoes";

const num = (v: number | null | undefined, d = 0) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const ddmmaa = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

type SP = { de?: string; ate?: string; cliente?: string; vendedor?: string; linha?: string; q?: string };

export default async function DetalheProduto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { escopo, permissoes } = await exigir("faturamento.ver");
  const { id } = await params;
  const sp = await searchParams;
  const verMargem = permissoes.has("margem.ver");
  const d = await detalheProduto(escopo, id, { de: sp.de, ate: sp.ate, clienteId: sp.cliente, vendedorId: sp.vendedor }, verMargem);
  if (!d) notFound();
  const vendedores = escopo.tudo
    ? await comEscopo(escopo, (tx) => tx.vendedor.findMany({ where: { tipo: "VENDEDOR" }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }))
    : [];
  const voltar = `/produtos${qs(sp)}`;

  if (!d.per) {
    return <div className="space-y-3"><Link href={voltar} className="text-sm underline">← Produtos</Link><h1 className="text-xl font-extrabold">{d.produto.descricao}</h1><p className="card text-sm text-slate-500">Sem vendas.</p></div>;
  }
  const { per, tot, linhas } = d;
  const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
  const noPer = new Set(per.meses);
  const compradores = linhas.filter((l) => l.valor > 0);
  const maxCel = Math.max(...compradores.flatMap((l) => l.porMes), 1);
  const periodoTxt = per.de === per.ate ? rot(per.de) : `${rot(per.de)} a ${rot(per.ate)}`;
  const tp = textosPeriodo(per);
  const VAR = EXPLICA.variacaoPeriodo(tp.per, tp.ant);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={voltar} className="text-sm text-slate-500 hover:underline">← Produtos</Link>
          <h1 className="text-xl font-extrabold sm:text-[28px]">{d.produto.descricao}{!d.produto.ativo && <span className="ml-2 align-middle text-sm font-normal text-slate-400">inativo</span>}</h1>
          <p className="text-sm text-slate-600">{periodoTxt} · comparação com os {per.meses.length} meses anteriores</p>
        </div>
        <a className="btn-sec" href={`/produtos/exportar${qs(sp, { produto: id })}`}>Exportar Excel</a>
      </div>

      <Filtros per={per} sp={sp} clientes={[]} vendedores={vendedores} acao={`/produtos/${id}`} busca={false} mostrarCliente={false} />

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        <Kpi rotulo="Vendido" d={`Soma do valor vendido deste produto de ${tp.per} (Relatório 12, sem IPI).`} valor={brl(tot.valor)} sub={<>vs anterior: <Variacao explica={VAR} atual={tot.valor} anterior={tot.anterior} /></>} />
        <Kpi rotulo="Quantidade" d={`Soma das quantidades vendidas de ${tp.per}.`} valor={num(tot.quantidade)} sub={<span {...dica(EXPLICA.precoMedio(tp.per))}>preço médio {tot.quantidade ? num(tot.valor / tot.quantidade, 2) : "—"}</span>} />
        <Kpi rotulo="Clientes que compraram" d={`Clientes com venda deste produto de ${tp.per}.`} valor={String(compradores.length)} sub={<span {...dica(`Compraram de ${tp.ant} e não compraram de ${tp.per}.`)}>{d.perdidos.length} pararam de comprar</span>} />
        <Kpi rotulo="Maior cliente" d={`Valor do maior cliente de ${tp.per} ÷ total vendido do produto de ${tp.per}.`} valor={compradores[0] ? `${num((compradores[0].valor / (tot.valor || 1)) * 100, 1)}%` : "—"} sub={compradores[0]?.nome ?? "—"} />
        {verMargem && <Kpi rotulo="MLR médio" d={EXPLICA.mlrPonderado(tp.per)} valor={d.mlr === null ? "—" : `${num(d.mlr, 2)}%`} sub={d.base ? `preços de ${ddmmaa(d.base)}` : "sem preço"} />}
      </div>

      <div className={`grid gap-4 sm:gap-5 ${verMargem && d.histPreco.length > 1 ? "lg:grid-cols-[2fr_1fr]" : ""}`}>
        <section className="card">
          <h2 className="mb-1 font-bold">Vendido por mês (toda a história)</h2>
          <p className="mb-2 text-xs text-slate-500">Azul forte = período escolhido. Toque numa barra para ver quantidade e preço médio.</p>
          <GraficoSerieMensal pontos={d.serie.map((s) => ({ rotulo: s.rotulo, valor: s.valor, quantidade: s.quantidade }))} destaque={d.serie.map((s) => noPer.has(s.idx))} />
        </section>
        {verMargem && d.histPreco.length > 1 && (
          <section className="card">
            <h2 className="mb-1 font-bold">Preço atual médio</h2>
            <p className="mb-2 text-xs text-slate-500">Média entre os clientes em cada relatório diário.</p>
            <GraficoLinhaPreco pontos={d.histPreco.map((h) => ({ rotulo: ddmmaa(h.data).slice(0, 5), valor: h.preco }))} />
          </section>
        )}
      </div>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">Clientes deste produto ({linhas.length})</h2>
        <table className="tabela tabela-cards text-sm">
          <thead>
            <tr><th>Cliente</th><th className="text-right">Valor</th><th className="text-right">Qtd</th><th className="text-right"><span {...dica(EXPLICA.precoMedio(tp.per))}>Preço méd.</span></th><th className="text-right"><span {...dica(VAR)}>vs ant.</span></th><th>Última compra</th><th><span {...dica(`Barras = valor vendido em cada mês de ${tp.per}.`)}>Evolução</span></th>
              {verMargem && <><th className="text-right"><span {...dica("Preço atual do cliente na última data base do relatório.")}>Preço atual</span></th><th className="text-right"><span {...dica(EXPLICA.mlrItem)}>MLR</span></th><th className="text-right">Mín.</th><th className="text-right">Ideal</th><th>Mudou em</th></>}</tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={l.valor === 0 ? "text-slate-400" : ""}>
                <td className="principal">
                  <Link href={`/produtos${qs({ ...sp, cliente: l.id })}`} className="hover:underline" title="Ver todos os produtos deste cliente">
                    <span className="text-slate-400">{l.codigo}</span> {l.nome}
                  </Link>
                  {l.vendedor && <span className="text-xs font-normal text-slate-500"> · {l.vendedor}</span>}
                </td>
                <td className="text-right font-medium tabular-nums whitespace-nowrap sm:font-normal">{brl(l.valor)}</td>
                <td data-label="Qtd" className="text-right tabular-nums">{num(l.quantidade)}</td>
                <td data-label="Preço" {...dica(EXPLICA.precoMedio(tp.per), true)} className="text-right tabular-nums">{l.quantidade ? num(l.valor / l.quantidade, 2) : "—"}</td>
                <td data-label="vs ant." className="text-right tabular-nums"><Variacao explica={VAR} atual={l.valor} anterior={l.anterior} /></td>
                <td data-label="Última">{l.ultima === null ? "—" : rot(l.ultima)}</td>
                <td className="direita"><Mini valores={l.porMes} /></td>
                {verMargem && <>
                  <td data-label="Preço atual" className="text-right tabular-nums">{num(l.preco?.preco, 3)}</td>
                  <td data-label="MLR" {...dica(EXPLICA.mlrItem, true)} className={`text-right tabular-nums ${l.preco?.mlr != null && l.preco.mlr < 0 ? "text-red-600" : ""}`}>{num(l.preco?.mlr, 2)}</td>
                  <td data-label="Mín." className="text-right tabular-nums">{num(l.preco?.minimo, 2)}</td>
                  <td data-label="Ideal" className="text-right tabular-nums">{num(l.preco?.ideal, 2)}</td>
                  <td data-label="Mudou em">{l.preco?.dataRef ? ddmmaa(l.preco.dataRef) : "—"}</td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {per.meses.length > 1 && compradores.length > 0 && (
        <section className="card">
          <h2 className="mb-1 font-bold">Mapa cliente × mês</h2>
          <p className="mb-2 text-xs text-slate-500">Quanto mais escuro, maior o valor. Arraste para o lado no celular.</p>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0.5 text-xs">
              <thead><tr><th className="sticky left-0 z-10 bg-white px-2 py-1 text-left font-medium text-slate-500">Cliente</th>
                {per.meses.map((i) => <th key={i} className="px-1 py-1 text-right font-medium whitespace-nowrap text-slate-500">{rot(i)}</th>)}</tr></thead>
              <tbody>
                {compradores.map((l) => (
                  <tr key={l.id}>
                    <td className="sticky left-0 z-10 max-w-40 truncate bg-white px-2 py-1 sm:max-w-64" title={l.nome}>{l.nome}</td>
                    {l.porMes.map((v, k) => (
                      <td key={k} className="rounded px-1.5 py-1 text-right tabular-nums whitespace-nowrap"
                        style={{ background: corCalor(v / maxCel), color: v / maxCel > 0.55 ? "#fff" : undefined }}
                        title={`${l.nome} · ${rot(per.meses[k])}: ${brl(v)} · ${num(l.qtdMes[k])}`}>
                        {v ? num(v / 1000, 0) + " mil" : ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {d.perdidos.length > 0 && (
        <section className="card">
          <h2 className="mb-1 font-bold">Compravam e pararam</h2>
          <p className="mb-2 text-xs text-slate-500">Compraram no período anterior e não compraram neste.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {d.perdidos.map((l) => (
              <li key={l.id} className="flex justify-between gap-2 py-1.5"><span className="truncate">{l.nome}</span><span className="shrink-0 tabular-nums">{brl(l.anterior)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Kpi({ rotulo, valor, sub, d }: { rotulo: string; valor: string; sub: React.ReactNode; d?: string }) {
  return (
    <div className="card">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{rotulo}</div>
      <div className="mt-1 text-[15px] leading-tight font-display font-extrabold tracking-tight tabular-nums sm:text-xl">{d ? <span {...dica(d)}>{valor}</span> : valor}</div>
      <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>
    </div>
  );
}
