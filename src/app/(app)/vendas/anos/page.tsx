import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { NOME_MES } from "@/lib/vendas";
import { dadosAnos, variacao, type LinhaComparada, type Soma } from "@/lib/vendas-anos";
import { AbasVendas } from "../abas";
import { dica } from "@/lib/explicacoes";
import { EXPLICA_LINHA, LINHAS, lerLinha } from "@/lib/linha-produto";

type SP = { a?: string; b?: string; ate?: string; linha?: string; vendedor?: string; g?: string; cl?: string; pr?: string };

const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const kg = (v: number) => `${num(v)} kg`;
const pm = (s: Soma) => (s.kg ? num(s.valor / s.kg, 2) : "—");
const COR_A = "#2150E8", COR_B = "#94A3B8";
const MES = (m: number) => NOME_MES[m].charAt(0).toUpperCase() + NOME_MES[m].slice(1);

function Var({ a, b, texto }: { a: number; b: number; texto: string }) {
  const v = variacao(a, b);
  if (v === null) return <span className="text-slate-400" {...dica(texto, true)}>{a ? "novo" : "—"}</span>;
  return (
    <span {...dica(texto, true)} className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap ${v >= 0 ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
      {v >= 0 ? "▲ +" : "▼ −"}{num(Math.abs(v), 1)}%
    </span>
  );
}

const Dif = ({ v, sufixo = "" }: { v: number; sufixo?: string }) => (
  <span className={`tabular-nums whitespace-nowrap ${v > 0 ? "text-green-700" : v < 0 ? "text-red-600" : "text-slate-500"}`}>
    {v > 0 ? "+" : v < 0 ? "−" : ""}{sufixo ? `${num(Math.abs(v))}${sufixo}` : brl(Math.abs(v))}
  </span>
);

export default async function CompararAnos({ searchParams }: { searchParams: Promise<SP> }) {
  const { escopo } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const linha = lerLinha(sp.linha);
  const d = await dadosAnos(escopo, { a: Number(sp.a) || undefined, b: Number(sp.b) || undefined, ate: sp.ate, linha, vendedorId: sp.vendedor || undefined });

  if (!d) {
    return (
      <div className="space-y-3">
        <AbasVendas atual="anos" />
        <h1 className="text-2xl font-extrabold">Comparar anos</h1>
        <p className="card text-sm text-slate-600">Ainda não há vendas para comparar. Importe o Relatório 12 em <Link className="underline" href="/importar">Importar</Link>.</p>
      </div>
    );
  }

  const { anoA: A, anoB: B, limite } = d;
  const grafKg = sp.g === "kg";
  const per = limite === 1 ? "jan" : `jan–${NOME_MES[limite]}`;
  const perA = `${per}/${A}`, perB = `${per}/${B}`;
  const filtros = [linha && `só ${LINHAS[linha].toLowerCase()}`, sp.vendedor && (d.vendedores.find((v) => v.id === sp.vendedor)?.nome ?? (sp.vendedor === "sem" ? "sem vendedor" : ""))].filter(Boolean).join(" · ");
  const filtroTxt = `${linha ? ` Só ${LINHAS[linha].toLowerCase()} (${EXPLICA_LINHA}).` : ""}${sp.vendedor ? " Só a carteira do vendedor escolhido." : ""}`;
  const FONTE = `Relatório 12 (vendas por produto, sem IPI, matriz + Filial 2).${filtroTxt}`;
  const VAR = (o: string) => `Variação = ${o} em ${perA} ÷ ${o} em ${perB} − 1.\n"novo" = nada em ${perB}.`;
  const parcial = A === d.anos[0] && d.ultimoMesA < 12 && limite >= d.ultimoMesA;
  const url = (over: Partial<SP>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, a: String(A), b: String(B), ...over })) if (v) q.set(k, v);
    return `/vendas/anos?${q}`;
  };
  const tf = "border-t-2 border-slate-300 bg-slate-50 font-bold";
  const precoA = d.totalA.kg ? d.totalA.valor / d.totalA.kg : 0, precoB = d.totalB.kg ? d.totalB.valor / d.totalB.kg : 0;
  const maxG = Math.max(1, ...d.meses.flatMap((m) => grafKg ? [m.a.kg, m.b.kg] : [m.a.valor, m.b.valor]));

  const ABAS_LISTA = [["cresceram", "Mais cresceram"], ["cairam", "Mais caíram"], ["novos", "Novos"], ["perdidos", "Pararam"]] as const;
  type Aba = (typeof ABAS_LISTA)[number][0];
  const lerAba = (s?: string): Aba => (ABAS_LISTA.some(([k]) => k === s) ? (s as Aba) : "cresceram");
  const EXPLICA_ABA: Record<Aba, string> = {
    cresceram: `Compraram nos dois períodos e compraram mais em ${perA} do que em ${perB}. Ordem: maior aumento em R$.`,
    cairam: `Compraram nos dois períodos e compraram menos em ${perA} do que em ${perB}. Ordem: maior queda em R$.`,
    novos: `Compraram em ${perA} e nada em ${perB}.`,
    perdidos: `Compraram em ${perB} e nada em ${perA}. Candidatos a recuperar.`,
  };

  function Comparativo({ titulo, nome, listas, aba, param, link, preco }: {
    titulo: string; nome: string; listas: Record<Aba, (LinhaComparada & { id?: string })[]>; aba: Aba; param: "cl" | "pr";
    link?: boolean; preco?: boolean;
  }) {
    const lista = listas[aba];
    const mostrar = lista.slice(0, 25);
    const t = lista.reduce((s, l) => ({ a: s.a + l.a.valor, b: s.b + l.b.valor, ka: s.ka + l.a.kg, kb: s.kb + l.b.kg }), { a: 0, b: 0, ka: 0, kb: 0 });
    return (
      <div className="card overflow-x-auto">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">{titulo} · {A} × {B}</h2>
          <nav className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
            {ABAS_LISTA.map(([k, rot]) => (
              <Link key={k} scroll={false} href={url({ [param]: k })} aria-current={k === aba ? "page" : undefined}
                className={`rounded-lg px-2 py-1 text-xs font-semibold sm:text-sm ${k === aba ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                {rot} <span className="font-normal text-slate-400">{listas[k].length}</span>
              </Link>
            ))}
          </nav>
        </div>
        <p className="mb-2 text-xs text-slate-500">{EXPLICA_ABA[aba]}</p>
        {lista.length === 0 ? <p className="text-sm text-slate-500">Nenhum.</p> : (
          <table className="tabela tabela-cards text-sm">
            <thead><tr>
              <th>{nome}</th><th className="text-right">{A}</th><th className="text-right">{B}</th>
              <th className="text-right"><span {...dica(`Diferença = valor em ${perA} − valor em ${perB}.`)}>Diferença</span></th>
              <th className="text-right"><span {...dica(VAR("o valor"))}>Var.</span></th>
              <th className="text-right">kg {A}</th><th className="text-right">kg {B}</th>
              {preco && <th className="text-right"><span {...dica(`Preço médio = valor ÷ kg, em ${perA} e em ${perB}.`)}>R$/kg {A} · {B}</span></th>}
            </tr></thead>
            <tbody>
              {mostrar.map((l) => (
                <tr key={l.chave}>
                  <td className="principal">
                    {link && l.id ? <Link className="hover:underline" href={`/clientes/${l.id}`}>{l.nome}</Link> : l.nome}
                    {l.extra && <span className="text-xs font-normal text-slate-500"> · {l.extra}</span>}
                  </td>
                  <td data-label={String(A)} className="text-right tabular-nums whitespace-nowrap">{brl(l.a.valor)}</td>
                  <td data-label={String(B)} className="text-right tabular-nums whitespace-nowrap text-slate-600">{brl(l.b.valor)}</td>
                  <td data-label="Diferença" className="text-right"><Dif v={l.dif} /></td>
                  <td data-label="Var." className="text-right"><Var a={l.a.valor} b={l.b.valor} texto={VAR("o valor")} /></td>
                  <td data-label={`kg ${A}`} className="text-right tabular-nums whitespace-nowrap">{num(l.a.kg)}</td>
                  <td data-label={`kg ${B}`} className="text-right tabular-nums whitespace-nowrap text-slate-600">{num(l.b.kg)}</td>
                  {preco && <td data-label="R$/kg" className="text-right tabular-nums whitespace-nowrap">{pm(l.a)} · <span className="text-slate-500">{pm(l.b)}</span></td>}
                </tr>
              ))}
            </tbody>
            <tfoot className={tf}><tr>
              <td className="principal">Total ({lista.length}{lista.length > mostrar.length ? `, ${mostrar.length} mostrados` : ""})</td>
              <td data-label={String(A)} {...dica(`Soma de ${perA} de todos os ${lista.length} da lista, não só os mostrados. ${FONTE}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(t.a)}</td>
              <td data-label={String(B)} {...dica(`Soma de ${perB} de todos os ${lista.length} da lista. ${FONTE}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(t.b)}</td>
              <td data-label="Diferença" className="text-right"><Dif v={t.a - t.b} /></td>
              <td data-label="Var." className="text-right"><Var a={t.a} b={t.b} texto={VAR("o valor")} /></td>
              <td data-label={`kg ${A}`} className="text-right tabular-nums whitespace-nowrap">{num(t.ka)}</td>
              <td data-label={`kg ${B}`} className="text-right tabular-nums whitespace-nowrap">{num(t.kb)}</td>
              {preco && <td data-label="R$/kg" className="text-right">—</td>}
            </tr></tfoot>
          </table>
        )}
      </div>
    );
  }

  const cartao = (titulo: string, va: string, vb: string, a: number, b: number, explica: string, varTexto: string) => (
    <div className="card">
      <p className="text-xs text-slate-500">{titulo}</p>
      <p className="text-[15px] font-semibold tracking-tight tabular-nums sm:text-xl"><span {...dica(explica)}>{va}</span></p>
      <p className="text-xs text-slate-500">{B}: <span className="tabular-nums">{vb}</span> <Var a={a} b={b} texto={varTexto} /></p>
    </div>
  );

  return (
    <div className="space-y-5">
      <AbasVendas atual="anos" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Comparar anos</h1>
          <p className="text-sm text-slate-600">
            {A} × {B} · <b>{limite === 12 ? "ano inteiro" : per}</b> nos dois anos{filtros && <> · <b>{filtros}</b></>}
            {parcial && <span {...dica(`${A} ainda não fechou: os dois anos vão até ${NOME_MES[limite]} para a comparação ser justa (${NOME_MES[limite]}/${A} pode estar parcial, até a última data base importada). Escolha "Ano inteiro" em Período para ver ${B} completo.`)}> · {NOME_MES[limite]}/{A} parcial</span>}
          </p>
        </div>
        <form className="flex flex-wrap gap-2" action="/vendas/anos">
          <select name="a" defaultValue={A} className="input w-auto" aria-label="Ano">
            {d.anos.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <span className="self-center text-sm text-slate-500">×</span>
          <select name="b" defaultValue={B} className="input w-auto" aria-label="Comparar com o ano">
            {d.anos.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <select name="ate" defaultValue={sp.ate ?? ""} className="input w-auto" aria-label="Período">
            <option value="">Mesmo período</option>
            <option value="ano">Ano inteiro</option>
            {Array.from({ length: 11 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>Jan até {NOME_MES[m]}</option>)}
          </select>
          <select name="linha" defaultValue={linha ?? ""} className="input w-auto" aria-label="Linha de produto">
            <option value="">Todos os produtos</option>
            {Object.entries(LINHAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {d.vendedores.length > 0 && (
            <select name="vendedor" defaultValue={sp.vendedor ?? ""} className="input w-auto" aria-label="Vendedor">
              <option value="">Todos os vendedores</option>
              {d.vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              <option value="sem">Sem vendedor</option>
            </select>
          )}
          {grafKg && <input type="hidden" name="g" value="kg" />}
          <button className="btn-sec">Ver</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {cartao(`Faturamento ${A}`, brl(d.totalA.valor), brl(d.totalB.valor), d.totalA.valor, d.totalB.valor, `Soma de ${perA}. ${FONTE}`, VAR("o faturamento"))}
        {cartao(`Quilos ${A}`, kg(d.totalA.kg), kg(d.totalB.kg), d.totalA.kg, d.totalB.kg, `Soma das quantidades (kg) de ${perA}. ${FONTE}`, VAR("os kg"))}
        {cartao(`Preço médio ${A}`, precoA ? `R$ ${num(precoA, 2)}/kg` : "—", precoB ? `R$ ${num(precoB, 2)}` : "—", precoA, precoB,
          `Preço médio = faturamento ÷ kg em ${perA}. Mistura produtos diferentes: sobe também quando se vende mais produto caro (mix).`, VAR("o preço médio"))}
        {cartao(`Clientes que compraram em ${A}`, String(d.clientesA), String(d.clientesB), d.clientesA, d.clientesB,
          `Clientes distintos com compra em ${perA} (um grupo de clientes, em Clientes > Grupos, conta 1). ${d.produtosA} produtos vendidos (${d.produtosB} em ${B}).`, VAR("o nº de clientes"))}
      </div>

      <div className="card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Mês a mês · {grafKg ? "kg" : "faturamento"}</h2>
          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COR_A }} />{A}</span>
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COR_B }} />{B}</span>
            <nav className="inline-flex gap-1 rounded-lg bg-slate-100 p-0.5">
              <Link scroll={false} href={url({ g: "" })} className={`rounded-md px-2 py-0.5 font-semibold ${!grafKg ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>R$</Link>
              <Link scroll={false} href={url({ g: "kg" })} className={`rounded-md px-2 py-0.5 font-semibold ${grafKg ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>kg</Link>
            </nav>
          </div>
        </div>
        <div className="flex h-44 items-end gap-1 sm:gap-2" role="img" aria-label={`Gráfico mês a mês ${A} × ${B}`}>
          {d.meses.map((m) => {
            const va = grafKg ? m.a.kg : m.a.valor, vb = grafKg ? m.b.kg : m.b.valor;
            const fmt = (v: number) => (grafKg ? kg(v) : brl(v));
            return (
              <div key={m.mes} className="flex h-full flex-1 flex-col justify-end">
                <div className="flex h-full items-end justify-center gap-0.5" {...dica(`${MES(m.mes)}: ${A} ${fmt(va)} · ${B} ${fmt(vb)}`, true)}>
                  <div className="w-1/2 max-w-6 rounded-t" style={{ height: `${(va / maxG) * 100}%`, background: COR_A }} />
                  <div className="w-1/2 max-w-6 rounded-t" style={{ height: `${(vb / maxG) * 100}%`, background: COR_B }} />
                </div>
                <span className="mt-1 text-center text-[10px] text-slate-500 sm:text-xs">{NOME_MES[m.mes]}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="tabela tabela-cards text-sm">
            <thead><tr>
              <th>Mês</th><th className="text-right">{A}</th><th className="text-right">{B}</th><th className="text-right">Var.</th>
              <th className="text-right">kg {A}</th><th className="text-right">kg {B}</th><th className="text-right">Var. kg</th>
              <th className="text-right"><span {...dica(`Acumulado = soma de janeiro até o mês da linha, em cada ano.`)}>Acum. {A}</span></th>
              <th className="text-right">Acum. {B}</th><th className="text-right">Var. acum.</th>
            </tr></thead>
            <tbody>
              {d.meses.map((m) => (
                <tr key={m.mes}>
                  <td className="principal">{MES(m.mes)}</td>
                  <td data-label={String(A)} className="text-right tabular-nums whitespace-nowrap">{brl(m.a.valor)}</td>
                  <td data-label={String(B)} className="text-right tabular-nums whitespace-nowrap text-slate-600">{brl(m.b.valor)}</td>
                  <td data-label="Var." className="text-right"><Var a={m.a.valor} b={m.b.valor} texto={`Variação = ${NOME_MES[m.mes]}/${A} ÷ ${NOME_MES[m.mes]}/${B} − 1 (valor).`} /></td>
                  <td data-label={`kg ${A}`} className="text-right tabular-nums whitespace-nowrap">{num(m.a.kg)}</td>
                  <td data-label={`kg ${B}`} className="text-right tabular-nums whitespace-nowrap text-slate-600">{num(m.b.kg)}</td>
                  <td data-label="Var. kg" className="text-right"><Var a={m.a.kg} b={m.b.kg} texto={`Variação = kg de ${NOME_MES[m.mes]}/${A} ÷ kg de ${NOME_MES[m.mes]}/${B} − 1.`} /></td>
                  <td data-label={`Acum. ${A}`} className="text-right tabular-nums whitespace-nowrap">{brl(m.acA.valor)}</td>
                  <td data-label={`Acum. ${B}`} className="text-right tabular-nums whitespace-nowrap text-slate-600">{brl(m.acB.valor)}</td>
                  <td data-label="Var. acum." className="text-right"><Var a={m.acA.valor} b={m.acB.valor} texto={`Variação = acumulado jan–${NOME_MES[m.mes]}/${A} ÷ acumulado jan–${NOME_MES[m.mes]}/${B} − 1.`} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className={tf}><tr>
              <td className="principal">Total {limite === 12 ? "do ano" : per}</td>
              <td data-label={String(A)} {...dica(`Soma de ${perA}. ${FONTE}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(d.totalA.valor)}</td>
              <td data-label={String(B)} {...dica(`Soma de ${perB}. ${FONTE}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(d.totalB.valor)}</td>
              <td data-label="Var." className="text-right"><Var a={d.totalA.valor} b={d.totalB.valor} texto={VAR("o faturamento")} /></td>
              <td data-label={`kg ${A}`} className="text-right tabular-nums whitespace-nowrap">{num(d.totalA.kg)}</td>
              <td data-label={`kg ${B}`} className="text-right tabular-nums whitespace-nowrap">{num(d.totalB.kg)}</td>
              <td data-label="Var. kg" className="text-right"><Var a={d.totalA.kg} b={d.totalB.kg} texto={VAR("os kg")} /></td>
              <td className="hidden sm:table-cell" /><td className="hidden sm:table-cell" /><td className="hidden sm:table-cell" />
            </tr></tfoot>
          </table>
        </div>
      </div>

      {d.resumo.length > 1 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-1 font-bold">Todos os anos · {per}</h2>
          <p className="mb-2 text-xs text-slate-500">Cada ano somando só {limite === 12 ? "jan a dez" : `jan a ${NOME_MES[limite]}`}, para comparar o mesmo período. Toque num ano para compará-lo.</p>
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Ano</th><th className="text-right">Faturamento</th><th className="text-right">vs ano ant.</th><th className="text-right">kg</th><th className="text-right">vs ano ant.</th><th className="text-right"><span {...dica("Preço médio = faturamento ÷ kg do ano (mistura produtos).")}>R$/kg</span></th></tr></thead>
            <tbody>
              {d.resumo.slice().reverse().map((r) => {
                const ant = d.resumo.find((x) => x.ano === r.ano - 1);
                const incompleto = r.meses < limite;
                return (
                  <tr key={r.ano} className={r.ano === A || r.ano === B ? "bg-blue-50/50" : ""}>
                    <td className="principal"><Link className="hover:underline" href={url({ a: String(r.ano), b: String(r.ano - 1) })}>{r.ano}</Link>
                      {incompleto && <span className="text-xs font-normal text-slate-500" {...dica(`${r.ano} tem só ${r.meses} dos ${limite} meses do período no sistema (importação começou depois ou o ano ainda não chegou lá).`)}> · {r.meses} meses</span>}</td>
                    <td data-label="Faturamento" {...dica(`Soma de ${per}/${r.ano}. ${FONTE}`, true)} className="text-right tabular-nums whitespace-nowrap">{brl(r.valor)}</td>
                    <td data-label="vs ant." className="text-right">{ant ? <Var a={r.valor} b={ant.valor} texto={`Variação = ${per}/${r.ano} ÷ ${per}/${r.ano - 1} − 1 (valor).`} /> : <span className="text-slate-400">—</span>}</td>
                    <td data-label="kg" className="text-right tabular-nums whitespace-nowrap">{num(r.kg)}</td>
                    <td data-label="vs ant. kg" className="text-right">{ant ? <Var a={r.kg} b={ant.kg} texto={`Variação = kg de ${per}/${r.ano} ÷ kg de ${per}/${r.ano - 1} − 1.`} /> : <span className="text-slate-400">—</span>}</td>
                    <td data-label="R$/kg" className="text-right tabular-nums">{pm(r)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {d.vendedoresComp.length > 0 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-1 font-bold">Por vendedor · {A} × {B}</h2>
          <p className="mb-2 text-xs text-slate-500">Pela carteira gravada em cada venda (a de hoje, se o cliente mudou de vendedor).</p>
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Vendedor</th><th className="text-right">{A}</th><th className="text-right">{B}</th><th className="text-right">Diferença</th><th className="text-right">Var.</th><th className="text-right">kg {A}</th><th className="text-right">kg {B}</th></tr></thead>
            <tbody>
              {d.vendedoresComp.map((v) => (
                <tr key={v.chave}>
                  <td className="principal">{v.chave === "sem" ? v.nome : <Link className="hover:underline" href={url({ vendedor: v.chave })}>{v.nome}</Link>}</td>
                  <td data-label={String(A)} className="text-right tabular-nums whitespace-nowrap">{brl(v.a.valor)}</td>
                  <td data-label={String(B)} className="text-right tabular-nums whitespace-nowrap text-slate-600">{brl(v.b.valor)}</td>
                  <td data-label="Diferença" className="text-right"><Dif v={v.dif} /></td>
                  <td data-label="Var." className="text-right"><Var a={v.a.valor} b={v.b.valor} texto={VAR("o valor")} /></td>
                  <td data-label={`kg ${A}`} className="text-right tabular-nums whitespace-nowrap">{num(v.a.kg)}</td>
                  <td data-label={`kg ${B}`} className="text-right tabular-nums whitespace-nowrap text-slate-600">{num(v.b.kg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Comparativo titulo="Clientes" nome="Cliente" listas={d.clientes} aba={lerAba(sp.cl)} param="cl" link />
      <Comparativo titulo="Produtos" nome="Produto" listas={d.produtos} aba={lerAba(sp.pr)} param="pr" preco />
    </div>
  );
}
