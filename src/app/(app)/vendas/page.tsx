import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { dadosVendas, rotuloMes } from "@/lib/vendas";
import { AbasVendas } from "./abas";
import { dica, EXPLICA } from "@/lib/explicacoes";
import { EXPLICA_LINHA, LINHAS, lerLinha, textoLinha } from "@/lib/linha-produto";

const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dataBR = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

function Variacao({ atual, anterior, explica }: { atual: number; anterior: number; explica: string }) {
  if (!anterior) return <span className="text-slate-400" {...dica(explica, true)}>novo</span>;
  const v = (atual / anterior - 1) * 100;
  return (
    <span {...dica(explica, true)} className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${v >= 0 ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
      {v >= 0 ? "▲ +" : "▼ −"}{num(Math.abs(v), 1)}%
    </span>
  );
}

export default async function Vendas({ searchParams }: { searchParams: Promise<{ m?: string; todos?: string; linha?: string }> }) {
  const { escopo, permissoes } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const [ano, mes] = (sp.m ?? "").split("-").map(Number);
  const verMargem = permissoes.has("margem.ver");
  const linha = lerLinha(sp.linha);
  const d = await dadosVendas(escopo, { ano, mes, linha }, verMargem);

  if (!d) {
    return (
      <div className="space-y-3">
        <AbasVendas atual="vendas" />
        <h1 className="text-2xl font-extrabold">Vendas por produto</h1>
        <p className="card text-sm text-slate-600">
          Ainda não há dados. Importe o relatório diário de vendas por produto em <Link className="underline" href="/importar">Importar PDF</Link>.
        </p>
      </div>
    );
  }

  const { sel } = d;
  const qtdClientes = sp.todos ? d.rankingClientes.length : 20;
  const qtdProdutos = sp.todos ? d.rankingProdutos.length : 20;
  const anterior = d.meses.find((m) => m.ano === d.ant.ano && m.mes === d.ant.mes);
  const maxMes = Math.max(...d.meses.map((m) => m.valor));
  const emAndamento = !!d.base && d.base.getUTCFullYear() === sel.ano && d.base.getUTCMonth() + 1 === sel.mes;
  const mesSel = rotuloMes(sel.ano, sel.mes);
  const VAR = EXPLICA.variacaoMes(mesSel, rotuloMes(d.ant.ano, d.ant.mes));
  const totalCli = d.rankingClientes.reduce((s, c) => s + c.valor, 0) || 1;

  return (
    <div className="space-y-5">
      <AbasVendas atual="vendas" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Vendas por produto</h1>
          <p className="text-sm text-slate-600">
            Fonte: relatório diário de vendas por produto{d.base && <> · última data base {dataBR(d.base)}</>}{linha && <> · <b>{textoLinha(linha)}</b></>}
          </p>
        </div>
        <form className="flex gap-2">
          <select name="m" defaultValue={`${sel.ano}-${sel.mes}`} className="input w-auto">
            {d.meses.map((m) => <option key={`${m.ano}-${m.mes}`} value={`${m.ano}-${m.mes}`}>{rotuloMes(m.ano, m.mes)}</option>)}
          </select>
          <select name="linha" defaultValue={linha ?? ""} className="input w-auto" aria-label="Linha de produto">
            <option value="">Todos os produtos</option>
            {Object.entries(LINHAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn-sec">Ver</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <div className="card"><p className="text-xs text-slate-500">Vendido em {rotuloMes(sel.ano, sel.mes)}</p><p className="text-[15px] font-semibold tracking-tight tabular-nums sm:text-xl"><span {...dica(`Soma de ${mesSel} no Relatório 12 (vendas por produto, sem IPI), do dia 1 até a última data base importada. Mês em andamento = parcial.${linha ? ` Só ${LINHAS[linha].toLowerCase()} (${EXPLICA_LINHA}).` : ""}`)}>{brl(sel.valor)}</span></p>
          {anterior && <p className="text-xs">vs {rotuloMes(anterior.ano, anterior.mes)}: <Variacao explica={VAR} atual={sel.valor} anterior={anterior.valor} /></p>}
          {emAndamento && <p className="text-xs text-slate-500">mês em andamento até {dataBR(d.base!)}</p>}</div>
        <div className="card"><p className="text-xs text-slate-500">Quantidade</p><p className="text-[15px] font-semibold tabular-nums sm:text-xl"><span {...dica(`Soma das quantidades vendidas em ${mesSel} (Relatório 12).`)}>{num(sel.quantidade)}</span></p>
          <p className="text-xs text-slate-500"><span {...dica(EXPLICA.precoMedio(mesSel))}>preço médio {sel.quantidade ? num(sel.valor / sel.quantidade, 2) : "—"}</span></p></div>
        <div className="card"><p className="text-xs text-slate-500">Clientes que compraram</p><p className="text-[15px] font-semibold tabular-nums sm:text-xl"><span {...dica(`Clientes distintos com venda em ${mesSel} no Relatório 12 (um grupo de clientes, em Clientes > Grupos, conta como 1).`)}>{d.rankingClientes.length}</span></p>
          <p className="text-xs text-slate-500">{d.rankingProdutos.length} produtos vendidos</p></div>
        {verMargem && (
          <div className="card"><p className="text-xs text-slate-500">MLR médio (ponderado)</p>
            <p className={`text-[15px] font-semibold tabular-nums sm:text-xl ${d.mlrGeral !== null && d.mlrGeral < 0 ? "text-red-600" : ""}`}><span {...dica(EXPLICA.mlrPonderado(mesSel))}>{d.mlrGeral === null ? "—" : `${num(d.mlrGeral, 2)}%`}</span></p>
            <p className="text-xs text-slate-500">{d.negativos.length} itens com margem negativa</p></div>
        )}
      </div>

      <div className="card">
        <h2 className="mb-3 font-bold">Mês a mês</h2>
        <div className="space-y-1.5">
          {d.meses.map((m) => (
            <div key={`${m.ano}-${m.mes}`} className="grid grid-cols-[3.25rem_1fr_auto] items-center gap-2 text-sm">
              <span className={m === sel ? "font-semibold" : "text-slate-600"}>{rotuloMes(m.ano, m.mes)}</span>
              <div className="h-4 rounded bg-slate-100"><div className="h-4 rounded" style={{ width: `${(m.valor / maxMes) * 100}%`, background: "#2150E8" }} /></div>
              <span className="text-right tabular-nums whitespace-nowrap">{brl(m.valor)}</span>
            </div>
          ))}
        </div>
        {d.porDia.length > 1 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-slate-600">Vendido por dia (diferença entre relatórios)</summary>
            <p className="mt-1 text-xs text-slate-500">No dia = acumulado do mês nesta data base − acumulado na data base anterior do mesmo mês.</p>
            <table className="tabela mt-2"><thead><tr><th>Data base</th><th className="text-right">Acumulado no mês</th><th className="text-right">No dia</th></tr></thead>
              <tbody>{d.porDia.map((p) => <tr key={p.data.toISOString()}><td>{dataBR(p.data)}</td><td className="text-right tabular-nums">{brl(p.acumulado)}</td><td className="text-right tabular-nums">{p.dia === null ? "—" : brl(p.dia)}</td></tr>)}</tbody>
            </table>
          </details>
        )}
      </div>

      <div className="space-y-5">
        <div className="card overflow-x-auto">
          <h2 className="mb-2 font-bold">Clientes em {rotuloMes(sel.ano, sel.mes)}</h2>
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Cliente</th><th className="text-right">Valor</th><th className="text-right"><span {...dica(`Valor do cliente em ${mesSel} ÷ total vendido a todos os clientes em ${mesSel}.`)}>%</span></th><th className="text-right"><span {...dica(VAR)}>vs mês ant.</span></th>{verMargem && <th className="text-right"><span {...dica(EXPLICA.mlrPonderado(mesSel))}>MLR</span></th>}</tr></thead>
            <tbody>
              {d.rankingClientes.slice(0, qtdClientes).map((c) => (
                <tr key={c.id}>
                  <td className="principal"><span className="text-slate-400">{c.codigo}</span> {c.nome}{c.vendedor && <span className="text-xs text-slate-500"> · {c.vendedor}</span>}</td>
                  <td className="text-right font-medium tabular-nums whitespace-nowrap sm:font-normal">{brl(c.valor)}</td>
                  <td data-label="%" {...dica(`Valor do cliente em ${mesSel} ÷ total vendido a todos os clientes em ${mesSel}.`, true)} className="text-right tabular-nums">{num((c.valor / totalCli) * 100, 1)}</td>
                  <td data-label="vs ant." className="text-right tabular-nums"><Variacao explica={VAR} atual={c.valor} anterior={c.anterior} /></td>
                  {verMargem && <td data-label="MLR" {...dica(EXPLICA.mlrPonderado(mesSel), true)} className={`text-right tabular-nums ${c.mlr !== null && c.mlr !== undefined && c.mlr < 0 ? "text-red-600" : ""}`}>{c.mlr === null || c.mlr === undefined ? "—" : num(c.mlr, 2)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="mb-2 font-bold">Produtos em {rotuloMes(sel.ano, sel.mes)}</h2>
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Produto</th><th className="text-right">Valor</th><th className="text-right">Qtd</th><th className="text-right"><span {...dica(EXPLICA.precoMedio(mesSel))}>Preço méd.</span></th><th className="text-right"><span {...dica(`Clientes distintos que compraram o produto em ${mesSel}.`)}>Clientes</span></th><th className="text-right"><span {...dica(VAR)}>vs mês ant.</span></th>{verMargem && <th className="text-right"><span {...dica(EXPLICA.mlrPonderado(mesSel))}>MLR</span></th>}</tr></thead>
            <tbody>
              {d.rankingProdutos.slice(0, qtdProdutos).map((p) => (
                <tr key={p.id}>
                  <td className="principal whitespace-nowrap">{p.nome}</td>
                  <td className="text-right font-medium tabular-nums whitespace-nowrap sm:font-normal">{brl(p.valor)}</td>
                  <td data-label="Qtd" className="text-right tabular-nums">{num(p.quantidade)}</td>
                  <td data-label="Preço" {...dica(EXPLICA.precoMedio(mesSel), true)} className="text-right tabular-nums">{p.quantidade ? num(p.valor / p.quantidade, 2) : "—"}</td>
                  <td data-label="Clientes" className="text-right tabular-nums">{p.clientes}</td>
                  <td data-label="vs ant." className="text-right tabular-nums"><Variacao explica={VAR} atual={p.valor} anterior={p.anterior} /></td>
                  {verMargem && <td data-label="MLR" {...dica(EXPLICA.mlrPonderado(mesSel), true)} className={`text-right tabular-nums ${p.mlr !== null && p.mlr !== undefined && p.mlr < 0 ? "text-red-600" : ""}`}>{p.mlr === null || p.mlr === undefined ? "—" : num(p.mlr, 2)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {!sp.todos && (d.rankingClientes.length > 20 || d.rankingProdutos.length > 20) && (
        <Link className="text-sm underline" href={`/vendas?m=${sel.ano}-${sel.mes}&todos=1${linha ? `&linha=${linha}` : ""}`}>Ver todos os clientes e produtos</Link>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {d.pararam.length > 0 && (
          <div className="card overflow-x-auto">
            <h2 className="mb-1 font-bold">Compraram em {rotuloMes(d.ant.ano, d.ant.mes)} e ainda não em {rotuloMes(sel.ano, sel.mes)}</h2>
            <p className="mb-2 text-xs text-slate-500">Candidatos a contato do vendedor.</p>
            <table className="tabela text-sm"><thead><tr><th>Cliente</th><th className="text-right">Mês anterior</th></tr></thead>
              <tbody>{d.pararam.slice(0, 20).map((c) => <tr key={c.nome}><td>{c.nome}</td><td className="text-right align-top tabular-nums whitespace-nowrap">{brl(c.anterior)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {verMargem && d.negativos.length > 0 && (
          <div className="card overflow-x-auto">
            <h2 className="mb-1 font-bold">Vendas com margem negativa</h2>
            <p className="mb-2 text-xs text-slate-500">MLR abaixo de zero na última data base, pelo valor vendido no mês.</p>
            <table className="tabela tabela-cards text-sm"><thead><tr><th>Cliente / produto</th><th className="text-right">Vendido</th><th className="text-right">Preço</th><th className="text-right">Mínimo</th><th className="text-right">MLR</th></tr></thead>
              <tbody>{d.negativos.map((n, i) => (
                <tr key={i}><td className="principal">{n.cliente}<br className="hidden sm:block" /><span className="text-xs font-normal text-slate-500"> {n.produto}</span></td>
                  <td data-label="Vendido" className="text-right tabular-nums whitespace-nowrap">{brl(n.valor)}</td>
                  <td data-label="Preço" className="text-right tabular-nums">{n.preco === null ? "—" : num(n.preco, 3)}</td>
                  <td data-label="Mín." className="text-right tabular-nums">{n.minimo === null ? "—" : num(n.minimo, 2)}</td>
                  <td data-label="MLR" {...dica(EXPLICA.mlrItem, true)} className="text-right tabular-nums text-red-600">{num(n.mlr, 2)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
