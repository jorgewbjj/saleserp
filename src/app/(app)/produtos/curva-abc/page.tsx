import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { deIdx, listaProdutos } from "@/lib/produtos";
import { rotuloMes } from "@/lib/vendas";
import { Filtros, qs } from "../filtros";
import { AbasProdutos } from "../abas";
import { nomeCliente } from "@/lib/nome-curto";
import { dica } from "@/lib/explicacoes";

type SP = { de?: string; ate?: string; cliente?: string; vendedor?: string; linha?: string; classe?: string };
type Classe = "A" | "B" | "C";
/** Corte clássico: A até 80% do faturamento acumulado, B até 95%, C o resto. */
const LIMITE: Record<Classe, number> = { A: 0.8, B: 0.95, C: 1 };
const COR: Record<Classe, { barra: string; chip: string }> = {
  A: { barra: "bg-blue-600", chip: "bg-blue-600 text-white" },
  B: { barra: "bg-sky-400", chip: "bg-sky-100 text-sky-800" },
  C: { barra: "bg-slate-300", chip: "bg-slate-100 text-slate-600" },
};
const CLASSES = "A: produtos que somam os primeiros 80% do valor vendido (o que cruza os 80% entra na A).\nB: até 95%. C: os últimos 5%.";
const pct = (v: number, d = 1) => `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

export default async function CurvaABC({ searchParams }: { searchParams: Promise<SP> }) {
  const { escopo } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const d = await listaProdutos(escopo, { de: sp.de, ate: sp.ate, clienteId: sp.cliente, vendedorId: sp.vendedor, linha: sp.linha }, false);
  if (!d) {
    return <p className="card text-sm text-slate-600">Ainda não há vendas. Importe o relatório de vendas por produto em <Link className="underline" href="/importar">Importar</Link>.</p>;
  }
  const { per } = d;
  const lista = d.lista.filter((p) => p.valor > 0);
  const total = lista.reduce((s, p) => s + p.valor, 0) || 1;
  let acum = 0;
  const linhas = lista.map((p, i) => {
    const antes = acum;
    acum += p.valor;
    // O produto que cruza os 80% ainda entra na A (é ele que completa os 80%)
    const classe: Classe = antes / total < LIMITE.A ? "A" : antes / total < LIMITE.B ? "B" : "C";
    return { ...p, pos: i + 1, part: p.valor / total, acum: acum / total, classe };
  });
  const resumo = (["A", "B", "C"] as Classe[]).map((c) => {
    const ls = linhas.filter((l) => l.classe === c);
    const v = ls.reduce((s, l) => s + l.valor, 0);
    return { c, n: ls.length, valor: v, part: v / total, partItens: ls.length / (linhas.length || 1) };
  });
  const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
  const periodoTxt = per.de === per.ate ? rot(per.de) : `${rot(per.de)} a ${rot(per.ate)}`;
  const ACUM = `Soma do valor de ${periodoTxt} deste produto e de todos acima dele no ranking ÷ total vendido de ${periodoTxt}.`;
  const filtro = (["A", "B", "C"] as string[]).includes(sp.classe ?? "") ? (sp.classe as Classe) : null;
  const mostrar = filtro ? linhas.filter((l) => l.classe === filtro) : linhas;
  const link = (c: Classe | null) => `/produtos/curva-abc${qs(sp, c ? { classe: c } : {})}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      <AbasProdutos atual="abc" sp={sp} />
      <div>
        <h1 className="text-xl font-extrabold sm:text-[28px]">Curva ABC</h1>
        <p className="text-sm text-slate-600">{periodoTxt}{d.cliente && <> · cliente <b>{nomeCliente(d.cliente)}</b></>} · {brl(total)} vendidos em {linhas.length} produtos</p>
      </div>

      <Filtros per={per} sp={sp} clientes={d.clientes} vendedores={d.vendedores} acao="/produtos/curva-abc" busca={false} />

      {/* Destaque: quem faz 80% */}
      <section className="card space-y-3">
        <p className="text-sm">
          <b className="font-display text-2xl font-extrabold text-blue-700">{resumo[0].n}</b>{" "}
          {resumo[0].n === 1 ? "produto faz" : "produtos fazem"} <b {...dica(`Soma de ${periodoTxt} dos produtos da classe A ÷ total vendido de ${periodoTxt}.`)}>{pct(resumo[0].part)}</b> do faturamento
          <span className="text-slate-500"> (<span {...dica(`Nº de produtos da classe A ÷ nº de produtos vendidos de ${periodoTxt}.`)}>{pct(resumo[0].partItens)} da lista</span>)</span>.
        </p>
        {/* Barra empilhada: participação no valor */}
        <div className="flex h-4 overflow-hidden rounded-full" aria-hidden>
          {resumo.map((r) => <div key={r.c} className={COR[r.c].barra} style={{ width: `${r.part * 100}%` }} />)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {resumo.map((r) => (
            <Link key={r.c} href={link(filtro === r.c ? null : r.c)} scroll={false}
              className={`rounded-xl border p-2 sm:p-3 ${filtro === r.c ? "border-blue-600 ring-1 ring-blue-600" : "border-slate-200"}`}>
              <div className="flex items-center gap-1.5"><span className={`rounded px-1.5 text-xs font-extrabold ${COR[r.c].chip}`}>{r.c}</span>
                <span className="text-xs text-slate-500">{r.c === "A" ? "até 80%" : r.c === "B" ? "80–95%" : "95–100%"}</span></div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums">{r.n} <span className="text-xs font-normal text-slate-500">{r.n === 1 ? "produto" : "produtos"}</span></div>
              <div className="text-xs tabular-nums text-slate-600"><span {...dica(`Soma de ${periodoTxt} dos produtos da classe ${r.c} ÷ total vendido de ${periodoTxt}.`)}>{pct(r.part)} do valor</span></div>
              <div className="hidden text-xs tabular-nums text-slate-400 sm:block">{brl(r.valor)}</div>
            </Link>
          ))}
        </div>
      </section>

      <section className="card overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 sm:px-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">{filtro ? `Classe ${filtro}` : "Todos os produtos"}</h2>
          {filtro && <Link href={link(null)} scroll={false} className="text-xs font-semibold text-blue-600">ver todos</Link>}
        </div>
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup><col className="w-9" /><col /><col className="w-[108px] sm:w-40" /><col className="w-[60px] sm:w-24" /></colgroup>
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-2 py-2 text-center">#</th><th className="py-2">Produto</th><th className="px-1 py-2 text-right sm:px-2">Valor <span className="sm:hidden">R$</span></th>
              <th className="px-2 py-2 text-right"><span {...dica(ACUM)}>% acum.</span></th>
            </tr>
          </thead>
          <tbody>
            {mostrar.map((l, i) => {
              const corte = !filtro && i > 0 && mostrar[i - 1].classe !== l.classe;
              return (
                <tr key={l.id} className={`border-t ${corte ? "border-t-2 border-slate-300" : "border-slate-100"}`}>
                  <td className="px-2 py-2 text-center"><span {...dica(CLASSES, true)} className={`inline-block w-5 rounded text-center text-[11px] font-extrabold ${COR[l.classe].chip}`}>{l.classe}</span>
                    <span className="block text-[10px] tabular-nums text-slate-400">{l.pos}º</span></td>
                  <td className="truncate py-2 pr-1">
                    <Link href={`/produtos/${l.id}${qs(sp)}`} className="font-semibold hover:underline">{l.nome}</Link>
                    {/* Participação individual como barrinha */}
                    <div className="mt-1 h-1 rounded-full bg-slate-100"><div className={`h-1 rounded-full ${COR[l.classe].barra}`} style={{ width: `${Math.max(2, l.part / (linhas[0]?.part || 1) * 100)}%` }} /></div>
                  </td>
                  <td className="px-1 py-2 text-right text-[13px] tabular-nums sm:px-2 sm:text-sm"><span className="sm:hidden">{l.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><span className="hidden sm:inline">{brl(l.valor)}</span><span className="block text-[11px] text-slate-400" {...dica(`Valor do produto de ${periodoTxt} ÷ total vendido de ${periodoTxt}.`, true)}>{pct(l.part)}</span></td>
                  <td className="py-2 pl-1 pr-2 text-right text-[13px] font-semibold tabular-nums sm:text-sm" {...dica(ACUM, true)}>{pct(l.acum)}</td>
                </tr>
              );
            })}
            {mostrar.length === 0 && <tr><td colSpan={4} className="px-3 py-3 text-slate-500">Nenhum produto vendido no período.</td></tr>}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-slate-500">A = produtos que somam os primeiros 80% do faturamento do período, B = os próximos 15%, C = os últimos 5%. Troque o período nos filtros acima para ver outras épocas.</p>
    </div>
  );
}
