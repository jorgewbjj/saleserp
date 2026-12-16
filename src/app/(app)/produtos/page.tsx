import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { deIdx, listaProdutos } from "@/lib/produtos";
import { rotuloMes } from "@/lib/vendas";
import { GraficoSerieMensal } from "@/components/graficos";
import { Mini } from "@/components/mini";
import { lerLinha, textoLinha } from "@/lib/linha-produto";
import { Filtros, qs, textosPeriodo, Variacao } from "./filtros";
import { AbasProdutos } from "./abas";
import { nomeCliente } from "@/lib/nome-curto";
import { dica, EXPLICA } from "@/lib/explicacoes";

const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });


type SP = { de?: string; ate?: string; cliente?: string; vendedor?: string; linha?: string; q?: string };

export default async function Produtos({ searchParams }: { searchParams: Promise<SP> }) {
  const { escopo, permissoes } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const verMargem = permissoes.has("margem.ver");
  const d = await listaProdutos(escopo, { de: sp.de, ate: sp.ate, clienteId: sp.cliente, vendedorId: sp.vendedor, linha: sp.linha, q: sp.q }, verMargem);

  if (!d) {
    return (
      <div className="space-y-3">
        <h1 className="text-xl font-extrabold sm:text-[28px]">Produtos</h1>
        <p className="card text-sm text-slate-600">Ainda não há vendas. Importe o relatório de vendas por produto em <Link className="underline" href="/importar">Importar</Link>.</p>
      </div>
    );
  }
  const { per, lista } = d;
  const tot = lista.reduce((s, p) => ({ valor: s.valor + p.valor, qtd: s.qtd + p.quantidade, ant: s.ant + p.anterior }), { valor: 0, qtd: 0, ant: 0 });
  let mP = 0, mW = 0; for (const p of lista) if (p.mlr !== null) { mP += p.mlr * p.valor; mW += p.valor; }
  const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
  const periodoTxt = per.de === per.ate ? rot(per.de) : `${rot(per.de)} a ${rot(per.ate)}`;
  const tp = textosPeriodo(per);
  const VAR = EXPLICA.variacaoPeriodo(tp.per, tp.ant);
  const DIF = `Valor vendido de ${tp.per} − valor vendido de ${tp.ant}.`;
  const crescem = [...lista].filter((p) => p.anterior > 0).sort((a, b) => (b.valor - b.anterior) - (a.valor - a.anterior)).slice(0, 5);
  const caem = [...lista].filter((p) => p.anterior > 0 && p.valor < p.anterior).sort((a, b) => (a.valor - a.anterior) - (b.valor - b.anterior)).slice(0, 5);

  return (
    <div className="space-y-4 sm:space-y-5">
      <AbasProdutos atual="lista" sp={sp} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Produtos</h1>
          <p className="text-sm text-slate-600">
            {periodoTxt}{d.cliente && <> · cliente <b>{nomeCliente(d.cliente)}</b></>}{lerLinha(sp.linha) && <> · <b>{textoLinha(lerLinha(sp.linha))}</b></>} · comparação com os {per.meses.length} meses anteriores
          </p>
        </div>
        <a className="btn-sec" href={`/produtos/exportar${qs(sp)}`}>Exportar Excel</a>
      </div>

      <Filtros per={per} sp={sp} clientes={d.clientes} vendedores={d.vendedores} acao="/produtos" />

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        <Kpi rotulo="Vendido" d={`Soma do valor vendido de ${tp.per} (Relatório 12, sem IPI), com os filtros aplicados.`} valor={brl(tot.valor)} sub={<>vs anterior: <Variacao explica={VAR} atual={tot.valor} anterior={tot.ant} /></>} />
        <Kpi rotulo="Quantidade" d={`Soma das quantidades vendidas de ${tp.per}.`} valor={num(tot.qtd)} sub={<span {...dica(EXPLICA.precoMedio(tp.per))}>preço médio {tot.qtd ? num(tot.valor / tot.qtd, 2) : "—"}</span>} />
        <Kpi rotulo="Produtos vendidos" d={`Produtos com venda de ${tp.per}.`} valor={String(lista.length)} sub={<span {...dica(`Novos = produtos com venda de ${tp.per} e sem venda de ${tp.ant}.`)}>{lista.filter((p) => p.anterior === 0).length} novos no período</span>} />
        <Kpi rotulo="Top 10 produtos" d={`Soma dos 10 produtos que mais venderam de ${tp.per} ÷ total vendido de ${tp.per}.`} valor={`${num((lista.slice(0, 10).reduce((s, p) => s + p.valor, 0) / (tot.valor || 1)) * 100, 1)}%`} sub="do valor vendido" />
        {verMargem && <Kpi rotulo="MLR médio" d={EXPLICA.mlrPonderado(tp.per)} valor={mW ? `${num(mP / mW, 2)}%` : "—"} sub="ponderado pelo valor" />}
      </div>

      {per.meses.length > 1 && (
        <section className="card">
          <h2 className="mb-2 font-bold"><span {...dica(`Soma do valor vendido em cada mês de ${tp.per} (Relatório 12), com os filtros aplicados.`)}>Vendido por mês</span></h2>
          <GraficoSerieMensal pontos={per.meses.map((i, k) => ({ rotulo: rot(i), valor: d.porMes[k] }))} />
        </section>
      )}

      {(crescem.length > 0 || caem.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Destaques titulo="Mais cresceram" itens={crescem} sp={sp} explica={DIF} />
          <Destaques titulo="Mais caíram" itens={caem} sp={sp} explica={DIF} />
        </div>
      )}

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">Ranking de produtos ({lista.length})</h2>
        <table className="tabela tabela-cards text-sm">
          <thead><tr><th>Produto</th><th className="text-right">Valor</th><th className="text-right"><span {...dica(`Valor do produto de ${tp.per} ÷ total vendido de ${tp.per} (com os filtros).`)}>%</span></th><th className="text-right">Qtd</th><th className="text-right"><span {...dica(EXPLICA.precoMedio(tp.per))}>Preço méd.</span></th><th className="text-right"><span {...dica(`Clientes distintos que compraram o produto de ${tp.per}.`)}>Clientes</span></th><th className="text-right"><span {...dica(VAR)}>vs ant.</span></th><th><span {...dica(`Barras = valor vendido em cada mês de ${tp.per}.`)}>Evolução</span></th>{verMargem && <th className="text-right"><span {...dica(EXPLICA.mlrPonderado(tp.per))}>MLR</span></th>}</tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td className="principal whitespace-nowrap">
                  <Link className="font-medium text-slate-900 underline-offset-2 hover:underline" href={`/produtos/${p.id}${qs(sp)}`}>{p.nome}</Link>
                  {!p.ativo && <span className="ml-1 text-xs text-slate-400">inativo</span>}
                </td>
                <td className="text-right font-medium tabular-nums whitespace-nowrap sm:font-normal">{brl(p.valor)}</td>
                <td data-label="%" {...dica(`Valor do produto de ${tp.per} ÷ total vendido de ${tp.per} (com os filtros).`, true)} className="text-right tabular-nums">{num(p.participacao * 100, 1)}</td>
                <td data-label="Qtd" className="text-right tabular-nums">{num(p.quantidade)}</td>
                <td data-label="Preço" {...dica(EXPLICA.precoMedio(tp.per), true)} className="text-right tabular-nums">{p.quantidade ? num(p.valor / p.quantidade, 2) : "—"}</td>
                <td data-label="Clientes" className="text-right tabular-nums">{p.clientes}</td>
                <td data-label="vs ant." className="text-right tabular-nums"><Variacao explica={VAR} atual={p.valor} anterior={p.anterior} /></td>
                <td className="direita" {...dica(`Barras = valor vendido em cada mês de ${tp.per} (último em azul forte).`, true)}><Mini valores={p.porMes} /></td>
                {verMargem && <td data-label="MLR" {...dica(EXPLICA.mlrPonderado(tp.per), true)} className={`text-right tabular-nums ${p.mlr !== null && p.mlr < 0 ? "text-red-600" : ""}`}>{p.mlr === null ? "—" : num(p.mlr, 2)}</td>}
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={9} className="text-slate-500">Nenhum produto com esses filtros.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Kpi({ rotulo, valor, sub, d }: { rotulo: string; valor: string; sub: React.ReactNode; d?: string }) {
  return (
    <div className="card">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{rotulo}</div>
      <div className="mt-1 text-[15px] leading-tight font-display font-extrabold tracking-tight tabular-nums sm:text-xl">{d ? <span {...dica(d)}>{valor}</span> : valor}</div>
      <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
    </div>
  );
}

function Destaques({ titulo, itens, sp, explica }: { titulo: string; itens: { id: string; nome: string; valor: number; anterior: number }[]; sp: SP; explica: string }) {
  return (
    <section className="card">
      <h2 className="mb-2 font-bold">{titulo}</h2>
      <ul className="divide-y divide-slate-100 text-sm">
        {itens.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
            <Link href={`/produtos/${p.id}${qs(sp)}`} className="truncate hover:underline">{p.nome}</Link>
            <span {...dica(explica, true)} className={`shrink-0 tabular-nums ${p.valor >= p.anterior ? "text-emerald-700" : "text-red-600"}`}>
              {p.valor >= p.anterior ? "+" : "−"}{brl(Math.abs(p.valor - p.anterior))}
            </span>
          </li>
        ))}
        {itens.length === 0 && <li className="py-1.5 text-slate-400">Nenhum.</li>}
      </ul>
    </section>
  );
}
