import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { rotuloMes } from "@/lib/vendas";
import { deIdx } from "@/lib/produtos";
import { detalheCliente, type ProdutoCliente } from "@/lib/cliente-detalhe";
import { nomeCliente } from "@/lib/nome-curto";
import { normalizarNome } from "@/lib/importacao/texto";
import { GraficoLinhaPreco, GraficoSerieMensal } from "@/components/graficos";
import { Variacao } from "../../produtos/filtros";
import { dica, EXPLICA } from "@/lib/explicacoes";

/** Variação do preço: último mês com compra vs último mês com compra até 12 meses antes. */
const xAno = (ultima: number | null) => ultima === null ? "" : `Preço médio de ${rot(ultima)} (última compra) ÷ preço médio do último mês com compra até ${rot(ultima - 12)} − 1.`;
const PM = "Preço médio de cada mês = valor comprado naquele mês ÷ quantidade daquele mês (Relatório 12, sem IPI).";

const num = (v: number | null | undefined, d = 0) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const ddmmaa = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");
const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export default async function PaginaCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string; todos?: string }> }) {
  const { escopo, permissoes } = await exigir("cliente.ver");
  const { id } = await params;
  const sp = await searchParams;
  const verMargem = permissoes.has("margem.ver");
  const d = await detalheCliente(escopo, id);
  if (!d) notFound();
  const { cliente, produtos, serie, ultimoIdx } = d;
  const nome = nomeCliente(cliente);

  const total12 = produtos.reduce((s, p) => s + p.valor12, 0);
  const ant12 = produtos.reduce((s, p) => s + p.valorAnt12, 0);
  const ativos = produtos.filter((p) => p.valor12 > 0);
  const ultima = produtos.reduce<number | null>((m, p) => (p.ultima !== null && (m === null || p.ultima > m) ? p.ultima : m), null);
  const primeira = produtos.reduce<number | null>((m, p) => (p.primeira !== null && (m === null || p.primeira < m) ? p.primeira : m), null);
  const p12 = `${rot(ultimoIdx - 11)} a ${rot(ultimoIdx)}`, a12 = `${rot(ultimoIdx - 23)} a ${rot(ultimoIdx - 12)}`;
  const X12 = `Compras de ${p12} ÷ compras de ${a12} − 1.`;
  const mostrarTodos = sp.todos === "1";
  const visiveis = mostrarTodos ? produtos : produtos.filter((p) => p.valor12 > 0 || p.valorAnt12 > 0 || (p.atual && !p.atual.inativo && p.ultima === null));
  const ocultos = produtos.length - visiveis.length;
  const sel = produtos.find((p) => p.id === sp.p) ?? visiveis.find((p) => p.ultimoPreco !== null) ?? null;
  const link = (q: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ p: sp.p, todos: sp.todos, ...q }).filter(([, v]) => v) as [string, string][]).toString();
    return `/clientes/${id}${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <Link href="/clientes" className="text-sm text-slate-500 hover:underline">← Clientes</Link>
        <h1 className="text-xl font-extrabold sm:text-[28px]">{nome}</h1>
        <p className="text-sm text-slate-600">
          {cliente.codigo && <span className="tabular-nums">{cliente.codigo} · </span>}
          {normalizarNome(nome) !== normalizarNome(cliente.razaoSocial) && <>{cliente.razaoSocial} · </>}
          {cliente.cidade && <>{cliente.cidade}{cliente.uf ? `/${cliente.uf}` : ""} · </>}
          Vendedor: <strong>{cliente.vendedor?.nome ?? "sem vendedor"}</strong>
          {cliente.prazo && <> · Prazo {cliente.prazo}{cliente.prazoMedio ? ` (${cliente.prazoMedio}d)` : ""}</>}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Kpi rotulo="Comprou em 12 meses" d={`Soma das compras de ${p12} (12 meses até o último mês importado; Relatório 12, sem IPI, inclui Elian).`} valor={brl(total12)} sub={<>vs 12 anteriores: <Variacao atual={total12} anterior={ant12} explica={X12} /></>} />
        <Kpi rotulo="Produtos em 12 meses" d={`Produtos diferentes comprados de ${p12}.`} valor={String(ativos.length)} sub={<span {...dica("Produtos que o cliente já comprou alguma vez nos relatórios importados.")}>{produtos.filter((p) => p.ultima !== null).length} já comprados</span>} />
        <Kpi rotulo="Última compra" d="Último mês com compra nos relatórios. Alerta a partir de 2 meses sem comprar (contando até o último mês importado)." valor={ultima === null ? "—" : rot(ultima)} sub={ultima !== null && ultimoIdx - ultima >= 2 ? `há ${ultimoIdx - ultima} meses` : "em dia"} />
        <Kpi rotulo="Cliente desde" valor={primeira === null ? "—" : rot(primeira)} sub="pelos relatórios importados" />
      </div>

      {serie.length > 0 && (
        <section className="card">
          <h2 className="mb-1 font-bold">Compras por mês</h2>
          <p className="mb-2 text-xs text-slate-500">Relatório 12, sem IPI, inclui a Filial 2 (Elian). Toque numa barra para ver o valor.</p>
          <GraficoSerieMensal pontos={serie.map((s) => ({ rotulo: rot(s.idx), valor: s.valor, quantidade: s.quantidade }))} />
        </section>
      )}

      <section className="card overflow-x-auto">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">Produtos que compra ({visiveis.length})</h2>
          {(ocultos > 0 || mostrarTodos) && (
            <Link href={link({ todos: mostrarTodos ? undefined : "1" })} className="text-sm text-blue-700 hover:underline">
              {mostrarTodos ? "Só os dos últimos 2 anos" : `Mostrar também ${ocultos} antigo(s)`}
            </Link>
          )}
        </div>
        <p className="mb-2 text-xs text-slate-500">Preço médio = valor ÷ quantidade no mês. Toque num produto para ver a evolução do preço.</p>
        <table className="tabela tabela-cards text-sm">
          <thead>
            <tr><th>Produto</th><th className="text-right"><span {...dica(`Valor comprado deste produto de ${p12}.`)}>12 meses</span></th><th className="text-right">Qtd 12m</th><th className="text-right"><span {...dica("Preço médio (valor ÷ quantidade) do último mês em que comprou.")}>Último preço</span></th>
              <th className="text-right"><span {...dica("Preço médio do último mês com compra ÷ preço médio do último mês com compra pelo menos 12 meses antes dele − 1. Pare em cada linha para ver os meses.")}>vs 1 ano antes</span></th><th>Última compra</th><th className="text-right"><span {...dica("Preço atual do cliente na tabela da última data base do relatório.")}>Tabela atual</span></th>
              {verMargem && <th className="text-right"><span {...dica(EXPLICA.mlrItem)}>MLR</span></th>}</tr>
          </thead>
          <tbody>
            {visiveis.map((p) => (
              <tr key={p.id} className={`${p.valor12 === 0 ? "text-slate-400" : ""} ${sel?.id === p.id ? "bg-blue-50/60" : ""}`}>
                <td className="principal">
                  <Link href={`${link({ p: p.id })}#preco`} className="hover:underline">
                    <span className="text-slate-400">{p.codigo}</span> {p.descricao}
                  </Link>
                </td>
                <td data-label="12 meses" className="text-right tabular-nums whitespace-nowrap">{brl(p.valor12)}</td>
                <td data-label="Qtd 12m" className="text-right tabular-nums">{num(p.qtd12)}</td>
                <td data-label="Último preço" {...dica("Preço médio (valor ÷ quantidade) do último mês em que comprou.", true)} className="text-right font-medium tabular-nums">{num(p.ultimoPreco, 2)}</td>
                <td data-label="vs 1 ano" className="text-right tabular-nums">{p.ultimoPreco !== null && p.precoAnoAntes !== null ? <Variacao atual={p.ultimoPreco} anterior={p.precoAnoAntes} explica={xAno(p.ultima)} /> : <span className="text-slate-300">—</span>}</td>
                <td data-label="Última">{p.ultima === null ? "nunca" : rot(p.ultima)}</td>
                <td data-label="Tabela" className="text-right tabular-nums">{p.atual?.preco != null ? num(p.atual.preco, 3) : "—"}{p.atual?.inativo && <span className="ml-1 text-xs text-slate-400">inativo</span>}</td>
                {verMargem && <td data-label="MLR" {...dica(EXPLICA.mlrItem, true)} className={`text-right tabular-nums ${p.atual?.mlr != null && p.atual.mlr < 0 ? "text-red-600" : ""}`}>{num(p.atual?.mlr, 2)}</td>}
              </tr>
            ))}
            {visiveis.length === 0 && <tr><td colSpan={8} className="text-slate-500">Nenhuma compra nos relatórios importados.</td></tr>}
          </tbody>
        </table>
      </section>

      {sel && <DetalheProduto p={sel} verMargem={verMargem} />}
    </div>
  );
}

function DetalheProduto({ p, verMargem }: { p: ProdutoCliente; verMargem: boolean }) {
  const pontos = p.meses.filter((m) => m.preco !== null).map((m) => ({ rotulo: rot(m.idx), valor: m.preco }));
  const variacaoTotal = p.ultimoPreco !== null && p.primeiroPreco ? (p.ultimoPreco / p.primeiroPreco - 1) * 100 : null;
  return (
    <section id="preco" className="card scroll-mt-20 space-y-3">
      <div>
        <h2 className="font-bold"><span className="font-normal text-slate-400">{p.codigo}</span> {p.descricao}</h2>
        <p className="text-sm text-slate-600">
          Último preço <strong className="tabular-nums" {...dica(PM)}>{num(p.ultimoPreco, 2)}</strong>
          {p.ultima !== null && <> em {rot(p.ultima)}</>}
          {p.precoAnoAntes !== null && p.ultimoPreco !== null && <> · vs 1 ano antes <Variacao atual={p.ultimoPreco} anterior={p.precoAnoAntes} explica={xAno(p.ultima)} /></>}
          {variacaoTotal !== null && p.primeira !== p.ultima && p.primeira !== null && <> · <span {...dica("Último preço médio ÷ preço médio da primeira compra − 1.")}>desde {rot(p.primeira)}: {variacaoTotal >= 0 ? "+" : "−"}{num(Math.abs(variacaoTotal), 1)}%</span></>}
        </p>
        {p.atual && (
          <p className="text-xs text-slate-500">
            Tabela em {ddmmaa(p.atual.data)}: <strong>{num(p.atual.preco, 3)}</strong>
            {verMargem && <> · MLR {num(p.atual.mlr, 2)}% · mín. {num(p.atual.minimo, 2)} · ideal {num(p.atual.ideal, 2)}</>}
            {p.atual.dataRef && <> · mudou em {ddmmaa(p.atual.dataRef)}</>}
          </p>
        )}
      </div>

      {pontos.length > 1 ? (
        <div>
          <h3 className="mb-1 text-sm font-semibold"><span {...dica(PM)}>Preço médio por mês</span></h3>
          <GraficoLinhaPreco pontos={pontos} />
        </div>
      ) : pontos.length === 0 ? <p className="text-sm text-slate-500">Sem compras deste produto nos relatórios importados.</p> : null}

      {p.anos.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">Preço médio mês a mês, por ano</h3>
          <p className="mb-1 text-xs text-slate-500">Embaixo do preço, a quantidade. Arraste para o lado no celular.</p>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="text-slate-500">
                  <th className="sticky left-0 z-10 bg-white px-2 py-1 text-left font-medium">Ano</th>
                  <th className="px-2 py-1 text-right font-medium"><span {...dica("Preço médio do ano = valor comprado de jan a dez daquele ano ÷ quantidade de jan a dez.")}>Média</span></th>
                  <th className="px-2 py-1 text-right font-medium"><span {...dica("Preço médio do ano ÷ preço médio do ano anterior − 1.")}>vs ano ant.</span></th>
                  {MESES.map((m) => <th key={m} className="px-2 py-1 text-right font-medium">{m}</th>)}
                </tr>
              </thead>
              <tbody>
                {p.anos.map((a, k) => {
                  const ant = p.anos[k + 1];
                  return (
                    <tr key={a.ano} className="border-t border-slate-100">
                      <td className="sticky left-0 z-10 bg-white px-2 py-1.5 font-semibold">{a.ano}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{num(a.preco, 2)}</td>
                      <td className="px-2 py-1.5 text-right">{a.preco !== null && ant?.preco ? <Variacao atual={a.preco} anterior={ant.preco} explica={`Preço médio de ${a.ano} (jan–dez: valor ÷ quantidade) ÷ preço médio de ${ant.ano} − 1.`} /> : <span className="text-slate-300">—</span>}</td>
                      {a.meses.map((m, i) => (
                        <td key={i} className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                          {m && m.preco !== null ? <>{num(m.preco, 2)}<span className="block text-[10px] text-slate-400">{num(m.quantidade)}</span></> : <span className="text-slate-300">·</span>}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {p.mudancas.length > 1 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">Mudanças na tabela de preço</h3>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600">
            {p.mudancas.map((m, i) => <li key={i}>{ddmmaa(m.data)}: <strong>{num(m.preco, 3)}</strong></li>)}
          </ul>
        </div>
      )}
    </section>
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
