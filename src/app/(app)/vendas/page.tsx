import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { dadosVendas, NOME_MES, rotuloMes } from "@/lib/vendas";
import { AbasVendas } from "./abas";
import { GraficoColunas, Legenda, type Coluna } from "@/components/grafico-colunas";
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
  const emAndamento = !!d.base && d.base.getUTCFullYear() === sel.ano && d.base.getUTCMonth() + 1 === sel.mes;
  const mesSel = rotuloMes(sel.ano, sel.mes);
  const VAR = EXPLICA.variacaoMes(mesSel, rotuloMes(d.ant.ano, d.ant.mes));
  const totalCli = d.rankingClientes.reduce((s, c) => s + c.valor, 0) || 1;
  // Totais (linha "Total" no fim das tabelas): somam TODAS as linhas do mês com os filtros da tela, não só as 20 mostradas
  const soma = <T,>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);
  const tCli = { valor: soma(d.rankingClientes, (c) => c.valor) };
  const tProd = {
    valor: soma(d.rankingProdutos, (p) => p.valor), quantidade: soma(d.rankingProdutos, (p) => p.quantidade),
  };
  const tPararam = soma(d.pararam.slice(0, 20), (c) => c.anterior);
  const tNeg = soma(d.negativos, (n) => n.valor);
  const mlrNeg = tNeg ? soma(d.negativos, (n) => n.mlr * n.valor) / tNeg : null;
  const tDia = soma(d.porDia, (p) => p.dia ?? 0);
  const filtroTxt = linha ? ` Só ${LINHAS[linha].toLowerCase()}.` : "";
  // Gráficos de colunas: 12 meses do ano escolhido (ano anterior em cinza) e um total por ano
  const AZUL = "#2150E8", VERDE = "#0F9F6E", ROXO = "#5B3FD6", LARANJA = "#E07B12", CINZA = "#CBD5E1";
  const doMes = (ano: number, mes: number) => d.meses.find((m) => m.ano === ano && m.mes === mes);
  const fmt = (campo: "valor" | "quantidade", v: number) => (campo === "valor" ? brl(v) : `${num(v)} kg`);
  const colunasMes = (campo: "valor" | "quantidade"): Coluna[] => Array.from({ length: 12 }, (_, i) => {
    const m = doMes(sel.ano, i + 1), a = doMes(sel.ano - 1, i + 1);
    const v = m?.[campo] ?? 0, va = a?.[campo] ?? 0;
    const parc = emAndamento && i + 1 === sel.mes;
    return {
      rotulo: NOME_MES[i + 1], valor: v, comparar: va, destaque: i + 1 === sel.mes, parcial: parc,
      href: m ? `/vendas?m=${sel.ano}-${i + 1}${linha ? `&linha=${linha}` : ""}` : undefined,
      dica: `${rotuloMes(sel.ano, i + 1)}: ${fmt(campo, v)}${parc ? " (parcial)" : ""}\n${rotuloMes(sel.ano - 1, i + 1)}: ${fmt(campo, va)}${va && v ? `\nVariação: ${v >= va ? "+" : "−"}${num(Math.abs((v / va - 1) * 100), 1)}%` : ""}\nRelatório 12, sem IPI.${filtroTxt}${m ? " Toque para abrir o mês." : ""}`,
    };
  });
  const anosLista = [...new Set(d.meses.map((m) => m.ano))].sort((x, y) => x - y);
  const colunasAno = (campo: "valor" | "quantidade"): Coluna[] => anosLista.map((ano) => {
    const ms = d.meses.filter((m) => m.ano === ano);
    const v = soma(ms, (m) => m[campo]);
    const incompleto = ms.length < 12 || (emAndamento && ano === sel.ano);
    return {
      rotulo: String(ano), valor: v, destaque: ano === sel.ano, parcial: incompleto, href: `/vendas/anos?a=${ano}&b=${ano - 1}${linha ? `&linha=${linha}` : ""}`,
      dica: `${ano}: ${fmt(campo, v)} (soma de ${ms.length} ${ms.length === 1 ? "mês" : "meses"}${incompleto ? ", ano incompleto" : ""}).\nRelatório 12, sem IPI.${filtroTxt} Toque para comparar com ${ano - 1}.`,
    };
  });
  const gradeMes = "grid grid-cols-[2.75rem_1fr_auto_auto] items-center gap-2 sm:grid-cols-[3.25rem_1fr_auto_auto] sm:gap-3";
  const tf = "border-t-2 border-slate-300 bg-slate-50 font-bold";
  const todasLinhas = (n: number, nome: string) => n > (sp.todos ? Infinity : 20) ? ` Soma todos os ${n} ${nome} do mês, não só os 20 mostrados.` : "";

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

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-bold">Faturamento por mês · {sel.ano}</h2>
            <span className="flex flex-wrap items-center gap-3">
              <Legenda itens={[{ nome: String(sel.ano), cor: AZUL }, { nome: String(sel.ano - 1), cor: CINZA }]} />
              <Link className="text-sm text-blue-700 hover:underline" href={`/vendas/anos?a=${sel.ano}&b=${sel.ano - 1}${linha ? `&linha=${linha}` : ""}`}>Comparar {sel.ano} × {sel.ano - 1} →</Link>
            </span>
          </div>
          <GraficoColunas colunas={colunasMes("valor")} />
        </div>
        <div className="card">
          <h2 className="mb-5 font-bold">Faturamento por ano</h2>
          <GraficoColunas colunas={colunasAno("valor")} />
        </div>
        <div className="card lg:col-span-2">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-bold">Quilos por mês · {sel.ano}</h2>
            <Legenda itens={[{ nome: String(sel.ano), cor: VERDE }, { nome: String(sel.ano - 1), cor: CINZA }]} />
          </div>
          <GraficoColunas colunas={colunasMes("quantidade")} cor={VERDE} />
        </div>
        <div className="card">
          <h2 className="mb-5 font-bold">Quilos por ano</h2>
          <GraficoColunas colunas={colunasAno("quantidade")} cor={VERDE} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-5 font-bold">Faturamento por cliente · {mesSel}</h2>
          <GraficoColunas rotuloInclinado colunas={d.rankingClientes.slice(0, 8).map((c) => ({
            rotulo: c.nome, valor: c.valor, href: `/clientes/${c.id}`,
            dica: `${c.nome}: ${brl(c.valor)} em ${mesSel} (${num((c.valor / totalCli) * 100, 1)}% do mês). Toque para abrir o cliente.`,
          }))} cor={ROXO} />
        </div>
        <div className="card">
          <h2 className="mb-5 font-bold">Faturamento por produto · {mesSel}</h2>
          <GraficoColunas rotuloInclinado colunas={d.rankingProdutos.slice(0, 8).map((p) => ({
            rotulo: p.nome, valor: p.valor,
            dica: `${p.nome}: ${brl(p.valor)} · ${num(p.quantidade)} kg em ${mesSel}${p.quantidade ? ` · R$ ${num(p.valor / p.quantidade, 2)}/kg` : ""}.`,
          }))} cor={LARANJA} />
        </div>
      </div>

      <div className="card">
        <details>
          <summary className="cursor-pointer font-bold">Tabela mês a mês <span className="text-sm font-normal text-slate-500">(todos os {d.meses.length} meses, valor e kg)</span></summary>
          <div className="mt-3">
        <div className="space-y-1.5">
            {d.meses.map((m) => (
              <div key={`${m.ano}-${m.mes}`} className={`${gradeMes} text-sm`}>
                <span className={m === sel ? "font-semibold" : "text-slate-600"}>{rotuloMes(m.ano, m.mes)}</span>
                <span className="text-xs">{doMes(m.ano - 1, m.mes) ? <>vs {rotuloMes(m.ano - 1, m.mes)}: <Variacao explica={`Variação = ${rotuloMes(m.ano, m.mes)} ÷ ${rotuloMes(m.ano - 1, m.mes)} − 1 (valor).`} atual={m.valor} anterior={doMes(m.ano - 1, m.mes)!.valor} /></> : null}</span>
                <span className="text-right tabular-nums whitespace-nowrap">{brl(m.valor)}</span>
                <span {...dica(`Soma das quantidades (kg) vendidas em ${rotuloMes(m.ano, m.mes)} no Relatório 12.${filtroTxt}`, true)} className="text-right tabular-nums whitespace-nowrap text-slate-600">{num(m.quantidade)} kg</span>
              </div>
            ))}
            <div className={`${gradeMes} border-t-2 border-slate-300 pt-1.5 text-sm font-bold`}>
              <span>Total</span>
              <span className="text-xs font-normal text-slate-500">{d.meses.length} meses<span className="hidden sm:inline"> ({rotuloMes(d.meses[0].ano, d.meses[0].mes)} a {rotuloMes(d.meses.at(-1)!.ano, d.meses.at(-1)!.mes)})</span></span>
              <span {...dica(`Soma do valor de todos os meses da lista (${d.meses.length} meses, Relatório 12, sem IPI).${filtroTxt}${emAndamento ? " O mês em andamento entra parcial." : ""}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(soma(d.meses, (m) => m.valor))}</span>
              <span {...dica(`Soma das quantidades (kg) de todos os meses da lista.${filtroTxt}`, true)} className="text-right tabular-nums whitespace-nowrap">{num(soma(d.meses, (m) => m.quantidade))} kg</span>
            </div>
          </div>
          </div>
        </details>
        {d.porDia.length > 1 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-slate-600">Vendido por dia (diferença entre relatórios)</summary>
            <p className="mt-1 text-xs text-slate-500">No dia = acumulado do mês nesta data base − acumulado na data base anterior do mesmo mês.</p>
            <table className="tabela mt-2"><thead><tr><th>Data base</th><th className="text-right">Acumulado no mês</th><th className="text-right">No dia</th></tr></thead>
              <tbody>{d.porDia.map((p) => <tr key={p.data.toISOString()}><td>{dataBR(p.data)}</td><td className="text-right tabular-nums">{brl(p.acumulado)}</td><td className="text-right tabular-nums">{p.dia === null ? "—" : brl(p.dia)}</td></tr>)}</tbody>
              <tfoot className={tf}><tr><td>Total</td>
                <td {...dica("Acumulado do mês na última data base importada.", true)} className="text-right tabular-nums">{brl(d.porDia.at(-1)!.acumulado)}</td>
                <td {...dica(`Soma da coluna "No dia" = acumulado na última data base − acumulado na primeira data base do mês (${dataBR(d.porDia[0].data)}).`, true)} className="text-right tabular-nums">{brl(tDia)}</td></tr></tfoot>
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
            {d.rankingClientes.length > 0 && (
              <tfoot className={tf}>
                <tr>
                  <td className="principal">Total ({d.rankingClientes.length} clientes)</td>
                  <td {...dica(`Soma do valor de todos os clientes em ${mesSel} (Relatório 12, sem IPI).${filtroTxt}${todasLinhas(d.rankingClientes.length, "clientes")}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(tCli.valor)}</td>
                  <td data-label="%" className="text-right tabular-nums">100,0</td>
                  <td data-label="vs ant." className="text-right tabular-nums"><Variacao explica={`Total: vendido em ${mesSel} ÷ vendido em ${rotuloMes(d.ant.ano, d.ant.mes)} (todos os clientes) − 1. Igual ao cartão do topo.`} atual={tCli.valor} anterior={anterior?.valor ?? 0} /></td>
                  {verMargem && <td data-label="MLR" {...dica(EXPLICA.mlrPonderado(mesSel), true)} className={`text-right tabular-nums ${d.mlrGeral !== null && d.mlrGeral < 0 ? "text-red-600" : ""}`}>{d.mlrGeral === null ? "—" : num(d.mlrGeral, 2)}</td>}
                </tr>
              </tfoot>
            )}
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
            {d.rankingProdutos.length > 0 && (
              <tfoot className={tf}>
                <tr>
                  <td className="principal whitespace-nowrap">Total ({d.rankingProdutos.length} produtos)</td>
                  <td {...dica(`Soma do valor de todos os produtos em ${mesSel} (Relatório 12, sem IPI).${filtroTxt}${todasLinhas(d.rankingProdutos.length, "produtos")}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(tProd.valor)}</td>
                  <td data-label="Qtd" {...dica(`Soma das quantidades de todos os produtos em ${mesSel}.${filtroTxt}`, true)} className="text-right tabular-nums">{num(tProd.quantidade)}</td>
                  <td data-label="Preço" {...dica(`Preço médio geral = valor total ÷ quantidade total em ${mesSel} (mistura produtos diferentes; serve só de referência).`, true)} className="text-right tabular-nums">{tProd.quantidade ? num(tProd.valor / tProd.quantidade, 2) : "—"}</td>
                  <td data-label="Clientes" {...dica(`Clientes distintos que compraram algum produto em ${mesSel} (um cliente que compra vários produtos conta 1 vez; grupo de clientes conta como 1). Por isso não é a soma da coluna.`, true)} className="text-right tabular-nums">{d.rankingClientes.length}</td>
                  <td data-label="vs ant." className="text-right tabular-nums"><Variacao explica={`Total: vendido em ${mesSel} ÷ vendido em ${rotuloMes(d.ant.ano, d.ant.mes)} (todos os produtos) − 1. Igual ao cartão do topo.`} atual={tProd.valor} anterior={anterior?.valor ?? 0} /></td>
                  {verMargem && <td data-label="MLR" {...dica(EXPLICA.mlrPonderado(mesSel), true)} className={`text-right tabular-nums ${d.mlrGeral !== null && d.mlrGeral < 0 ? "text-red-600" : ""}`}>{d.mlrGeral === null ? "—" : num(d.mlrGeral, 2)}</td>}
                </tr>
              </tfoot>
            )}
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
              <tfoot className={tf}><tr><td>Total ({Math.min(d.pararam.length, 20)}{d.pararam.length > 20 ? ` de ${d.pararam.length}` : ""} clientes)</td>
                <td {...dica(`Soma do que os clientes listados compraram em ${rotuloMes(d.ant.ano, d.ant.mes)}.${filtroTxt}${d.pararam.length > 20 ? ` Só os 20 mostrados (todos os ${d.pararam.length}: ${brl(soma(d.pararam, (c) => c.anterior))}).` : ""}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(tPararam)}</td></tr></tfoot>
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
              <tfoot className={tf}><tr><td className="principal">Total ({d.negativos.length} itens)</td>
                <td data-label="Vendido" {...dica(`Soma do vendido em ${mesSel} nos itens listados.${filtroTxt}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(tNeg)}</td>
                <td data-label="Preço" className="text-right">—</td><td data-label="Mín." className="text-right">—</td>
                <td data-label="MLR" {...dica("MLR médio dos itens listados, ponderado pelo valor vendido de cada um.", true)} className="text-right tabular-nums text-red-600">{mlrNeg === null ? "—" : num(mlrNeg, 2)}</td></tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
