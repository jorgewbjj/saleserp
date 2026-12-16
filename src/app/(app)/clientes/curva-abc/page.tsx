import Link from "next/link";
import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { nomeCliente } from "@/lib/nome-curto";
import { dica, EXPLICA } from "@/lib/explicacoes";
import { chaveCliente } from "@/lib/grupos-cliente";
import { classificarABC, crescimento, periodosABC, somaPorCliente, textoAnterior, textoPeriodo, type Classe } from "@/lib/clientes-abc";
import { SetaCrescimento } from "@/components/seta-crescimento";
import { AbasClientes } from "../abas";
import { EXPLICA_LINHA, LINHAS, lerLinha, textoLinha, type Linha } from "@/lib/linha-produto";

type SP = { per?: string; classe?: string; linha?: string };
const COR: Record<Classe, { barra: string; chip: string }> = {
  A: { barra: "bg-blue-600", chip: "bg-blue-600 text-white" },
  B: { barra: "bg-sky-400", chip: "bg-sky-100 text-sky-800" },
  C: { barra: "bg-slate-300", chip: "bg-slate-100 text-slate-600" },
};
const pct = (v: number, d = 1) => `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

/** Curva ABC de clientes: quem faz 80% do faturamento (Relatório 12, matriz + Filial 2; grupo = 1 cliente). */
export default async function CurvaABCClientes({ searchParams }: { searchParams: Promise<SP> }) {
  const { escopo } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const hoje = new Date();
  const linha = lerLinha(sp.linha);

  const dados = await comEscopo(escopo, async (tx) => {
    const anos = (await tx.vendaMensal.groupBy({ by: ["ano"] })).map((r) => r.ano);
    const periodos = periodosABC(hoje, anos);
    const per = periodos.find((p) => p.chave === sp.per) ?? periodos[0];
    const [atual, ant] = await Promise.all([somaPorCliente(tx, per.de, per.ate, linha), somaPorCliente(tx, per.antDe, per.antAte, linha)]);
    const ids = [...new Set([...atual.keys(), ...ant.keys()])];
    const clientes = await tx.cliente.findMany({
      where: { id: { in: ids } },
      select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, grupo: true, vendedor: { select: { nome: true } } },
    });
    // Grupo de clientes vira uma linha só; abre no membro que mais comprou no período
    const porChave = new Map<string, { chave: string; membros: typeof clientes; valor: number; ant: number }>();
    for (const c of clientes) {
      const k = chaveCliente(c);
      const g = porChave.get(k) ?? { chave: k, membros: [], valor: 0, ant: 0 };
      g.membros.push(c);
      g.valor += atual.get(c.id) ?? 0;
      g.ant += ant.get(c.id) ?? 0;
      porChave.set(k, g);
    }
    const linhas = [...porChave.values()].map((g) => {
      const principal = [...g.membros].sort((a, b) => (atual.get(b.id) ?? 0) - (atual.get(a.id) ?? 0))[0];
      return { ...g, principal, grupo: g.membros.length > 1 || !!principal.grupo ? principal.grupo : null };
    });
    return { periodos, per, abc: classificarABC(linhas) };
  });

  const { periodos, per, abc } = dados;
  const perTxt = textoPeriodo(per), antTxt = textoAnterior(per);
  if (abc.linhas.length === 0) {
    return (
      <div className="space-y-4">
        <AbasClientes atual="abc" />
        <p className="card text-sm text-slate-600">Sem vendas{linha && <> de {LINHAS[linha].toLowerCase()} (<Link className="underline" href="/clientes/curva-abc">ver todos os produtos</Link>)</>} em {perTxt}. Importe o Relatório 12 em <Link className="underline" href="/importar">Importar</Link>.</p>
      </div>
    );
  }
  const { total, linhas } = abc;
  const resumo = (["A", "B", "C"] as Classe[]).map((c) => {
    const ls = linhas.filter((l) => l.classe === c);
    const v = ls.reduce((s, l) => s + l.valor, 0);
    return { c, n: ls.length, valor: v, part: v / total, partItens: ls.length / linhas.length };
  });
  const totalAnt = linhas.reduce((s, l) => s + l.ant, 0);
  const filtro = (["A", "B", "C"] as string[]).includes(sp.classe ?? "") ? (sp.classe as Classe) : null;
  const mostrar = filtro ? linhas.filter((l) => l.classe === filtro) : linhas;
  const link = (o: { per?: string; classe?: Classe | null; linha?: Linha | null }) => {
    const q = new URLSearchParams();
    const li = o.linha === undefined ? linha : o.linha;
    if (li) q.set("linha", li);
    const p = o.per ?? per.chave;
    if (p !== periodos[0].chave) q.set("per", p);
    const c = o.classe === undefined ? filtro : o.classe;
    if (c) q.set("classe", c);
    const s = q.toString();
    return `/clientes/curva-abc${s ? `?${s}` : ""}`;
  };
  const CRESC = EXPLICA.abcCresc(perTxt, antTxt);

  return (
    <div className="space-y-4 sm:space-y-5">
      <AbasClientes atual="abc" />
      <div>
        <h1 className="text-xl font-extrabold sm:text-[28px]">Curva ABC de clientes</h1>
        <p className="text-sm text-slate-600">
          {perTxt}{linha && <> · <b>{textoLinha(linha)}</b></>} · <span {...dica(EXPLICA.abcValor(perTxt) + (linha ? ` Só ${LINHAS[linha].toLowerCase()}: ${EXPLICA_LINHA}.` : ""))}>{brl(total)}</span> faturados em {linhas.length} clientes ·{" "}
          <SetaCrescimento c={crescimento(total, totalAnt)} dica={dica(`Faturado de todos os clientes em ${perTxt} ÷ faturado em ${antTxt} − 1 (Relatório 12, sem IPI, matriz + Filial 2).`)} /> vs {antTxt}
        </p>
      </div>

      <nav className="flex flex-wrap gap-1.5" aria-label="Período">
        {periodos.map((p) => (
          <Link key={p.chave} href={link({ per: p.chave, classe: null })} scroll={false} aria-current={p.chave === per.chave ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${p.chave === per.chave ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600 hover:border-slate-400"}`}>{p.nome}</Link>
        ))}
      </nav>
      <nav className="flex flex-wrap items-center gap-1.5" aria-label="Linha de produto">
        <span className="text-xs text-slate-500" {...dica(`Linha de produto: ${EXPLICA_LINHA}.`)}>Linha:</span>
        {([null, "corantes", "auxiliares"] as (Linha | null)[]).map((li) => (
          <Link key={li ?? "todos"} href={link({ linha: li, classe: null })} scroll={false} aria-current={li === linha ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${li === linha ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600 hover:border-slate-400"}`}>{li ? LINHAS[li] : "Todos os produtos"}</Link>
        ))}
      </nav>

      <section className="card space-y-3">
        <p className="text-sm">
          <b className="font-display text-2xl font-extrabold text-blue-700">{resumo[0].n}</b>{" "}
          {resumo[0].n === 1 ? "cliente faz" : "clientes fazem"} <b {...dica(EXPLICA.abcClassePart("A", perTxt))}>{pct(resumo[0].part)}</b> do faturamento
          <span className="text-slate-500"> (<span {...dica(EXPLICA.abcClasseQtd(perTxt))}>{pct(resumo[0].partItens)} dos clientes</span>)</span>.
        </p>
        <div className="flex h-4 overflow-hidden rounded-full" aria-hidden>
          {resumo.map((r) => <div key={r.c} className={COR[r.c].barra} style={{ width: `${r.part * 100}%` }} />)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {resumo.map((r) => (
            <Link key={r.c} href={link({ classe: filtro === r.c ? null : r.c })} scroll={false}
              className={`rounded-xl border p-2 sm:p-3 ${filtro === r.c ? "border-blue-600 ring-1 ring-blue-600" : "border-slate-200"}`}>
              <div className="flex items-center gap-1.5"><span className={`rounded px-1.5 text-xs font-extrabold ${COR[r.c].chip}`}>{r.c}</span>
                <span className="text-xs text-slate-500">{r.c === "A" ? "até 80%" : r.c === "B" ? "80–95%" : "95–100%"}</span></div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums">{r.n} <span className="text-xs font-normal text-slate-500">{r.n === 1 ? "cliente" : "clientes"}</span></div>
              <div className="text-xs tabular-nums text-slate-600"><span {...dica(EXPLICA.abcClassePart(r.c, perTxt))}>{pct(r.part)} do valor</span></div>
              <div className="hidden text-xs tabular-nums text-slate-400 sm:block">{brl(r.valor)}</div>
            </Link>
          ))}
        </div>
      </section>

      <section className="card overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 sm:px-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">{filtro ? `Classe ${filtro}` : "Todos os clientes"}</h2>
          {filtro && <Link href={link({ classe: null })} scroll={false} className="text-xs font-semibold text-blue-600">ver todos</Link>}
        </div>
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup><col className="w-9" /><col /><col className="w-[104px] sm:w-40" /><col className="w-[70px] sm:w-24" /><col className="hidden sm:table-column sm:w-20" /></colgroup>
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-2 py-2 text-center">#</th><th className="py-2">Cliente</th>
              <th className="px-1 py-2 text-right sm:px-2"><span {...dica(EXPLICA.abcValor(perTxt))}>Valor</span></th>
              <th className="px-2 py-2 text-right"><span {...dica(CRESC)}>Cresc.</span></th>
              <th className="hidden px-2 py-2 text-right sm:table-cell"><span {...dica(EXPLICA.abcAcum(perTxt))}>% acum.</span></th>
            </tr>
          </thead>
          <tbody>
            {mostrar.map((l, i) => {
              const corte = !filtro && i > 0 && mostrar[i - 1].classe !== l.classe;
              return (
                <tr key={l.chave} className={`border-t ${corte ? "border-t-2 border-slate-300" : "border-slate-100"}`}>
                  <td className="px-2 py-2 text-center align-top"><span {...dica(EXPLICA.abcClasses, true)} className={`inline-block w-5 rounded text-center text-[11px] font-extrabold ${COR[l.classe].chip}`}>{l.classe}</span>
                    <span className="block text-[10px] tabular-nums text-slate-400">{l.pos}º</span></td>
                  <td className="truncate py-2 pr-1">
                    <Link href={`/clientes/${l.principal.id}`} className="font-semibold hover:underline">{l.grupo ? `Grupo ${l.grupo}` : nomeCliente(l.principal)}</Link>
                    <span className="block truncate text-[11px] text-slate-400">
                      {l.grupo ? `${l.membros.length} ${l.membros.length === 1 ? "razão social" : "razões sociais"}` : l.principal.codigo ?? ""}
                      {l.principal.vendedor?.nome ? ` · ${l.principal.vendedor.nome}` : ""}
                    </span>
                    <div className="mt-1 h-1 rounded-full bg-slate-100"><div className={`h-1 rounded-full ${COR[l.classe].barra}`} style={{ width: `${Math.max(2, l.part / (linhas[0]?.part || 1) * 100)}%` }} /></div>
                  </td>
                  <td className="px-1 py-2 text-right align-top text-[13px] tabular-nums sm:px-2 sm:text-sm">
                    <span {...dica(EXPLICA.abcValor(perTxt), true)}><span className="sm:hidden">{l.valor.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</span><span className="hidden sm:inline">{brl(l.valor)}</span></span>
                    <span className="block text-[11px] text-slate-400" {...dica(EXPLICA.abcPart(perTxt), true)}>{pct(l.part)}<span className="sm:hidden" {...dica(EXPLICA.abcAcum(perTxt), true)}> · {pct(l.acum, 0)} ac.</span></span>
                  </td>
                  <td className="px-2 py-2 text-right align-top text-[13px] sm:text-sm"><SetaCrescimento c={crescimento(l.valor, l.ant)} dica={dica(CRESC, true)} /></td>
                  <td className="hidden py-2 pl-1 pr-2 text-right align-top font-semibold tabular-nums sm:table-cell" {...dica(EXPLICA.abcAcum(perTxt), true)}>{pct(l.acum)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-slate-500">A = clientes que somam os primeiros 80% do faturamento do período, B = os próximos 15%, C = os últimos 5%. Relatório 12 (sem IPI) com a Filial 2; clientes do mesmo grupo (Clientes &gt; Grupos) contam como um só. Cresc. compara com os mesmos meses do ano anterior.</p>
    </div>
  );
}
