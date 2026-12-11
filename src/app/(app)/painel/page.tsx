import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { GestaoEquipe } from "../equipe/gestao";
import { brl, pctFmt } from "@/lib/indicadores";
import { dadosPainel } from "@/lib/painel";
import { hojeBR } from "@/lib/datas";
import { dica, EXPLICA } from "@/lib/explicacoes";

export default async function Painel({ searchParams }: { searchParams: Promise<{ mes?: string; msg?: string }> }) {
  const { escopo, usuario } = await exigir("painel.ver");
  const hoje = hojeBR();
  const sp = await searchParams;
  const [ano, mes] = sp.mes?.match(/^\d{4}-\d{2}$/)
    ? sp.mes.split("-").map(Number)
    : [hoje.getUTCFullYear(), hoje.getUTCMonth() + 1];
  const { painel: p, ranking, programado } = await dadosPainel(escopo, ano, mes, hoje);

  const mesTxt = `${String(mes).padStart(2, "0")}/${ano}`;
  const kpis = [
    { rotulo: "Meta", valor: brl(p.meta), sub: `${p.diasUteisDecorridos} de ${p.diasUteisTotal} dias úteis`, dv: EXPLICA.meta(mesTxt), ds: EXPLICA.diasUteis },
    { rotulo: "Faturado (atingido)", valor: brl(p.faturado), sub: pctFmt(p.atingidoPct) + " da meta", destaque: true, dv: EXPLICA.faturado(mesTxt), ds: EXPLICA.atingido },
    { rotulo: "Programado", valor: brl(p.programado), sub: "não conta como atingido", dv: EXPLICA.programado(mesTxt), ds: null },
    { rotulo: "Forecast", valor: p.forecast === null ? "—" : brl(p.forecast), sub: pctFmt(p.forecastPct) + " da meta", dv: EXPLICA.forecastAuto, ds: EXPLICA.forecastPct },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-xl font-extrabold sm:text-[28px]">Painel de {String(mes).padStart(2, "0")}/{ano}</h1>
        <form className="flex flex-wrap items-center gap-2">
          {pode(usuario, "meta.definir") && <a href={`/metas?ano=${ano}`} className="text-sm font-medium text-blue-600 hover:underline">Editar metas</a>}
          <input type="month" name="mes" defaultValue={`${ano}-${String(mes).padStart(2, "0")}`} className="input w-auto" />
          <button className="btn-sec">Ver</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.rotulo} className={`card ${k.destaque ? "border-slate-900 ring-1 ring-slate-900" : ""}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.rotulo}</div>
            <div className="mt-1 text-[15px] leading-tight font-display font-extrabold tracking-tight tabular-nums sm:text-xl"><span {...dica(k.dv)}>{k.valor}</span></div>
            <div className="text-xs text-slate-500">{k.ds ? <span {...dica(k.ds)}>{k.sub}</span> : k.sub}</div>
          </div>
        ))}
      </div>

      <div className="card text-sm text-slate-700">
        Faltam <b {...dica(EXPLICA.falta)}>{brl(p.faltaParaMeta)}</b> para a meta
        {p.necessarioPorDiaUtil !== null && <> · necessário <b {...dica(EXPLICA.necessario(mesTxt))}>{brl(p.necessarioPorDiaUtil)}</b> por dia útil restante</>}
        {" "}· <span {...dica(EXPLICA.total + "\n" + EXPLICA.totalPct)}>Faturado + programado: {brl(p.total)} ({pctFmt(p.totalPct)})</span>, só como visão.
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-bold">Ranking de vendedores</h2>
          <table className="tabela tabela-cards">
            <thead><tr><th>Vendedor</th><th className="text-right"><span {...dica(`Faturado do vendedor em ${mesTxt}, do dia 1 até a última data base: soma do Relatório 12 da carteira dele.`)}>Faturado</span></th><th className="text-right"><span {...dica(`Meta do vendedor para ${mesTxt} (tela Metas).`)}>Meta</span></th><th className="text-right"><span {...dica(`Faturado do vendedor em ${mesTxt} ÷ meta dele para ${mesTxt}.`)}>%</span></th></tr></thead>
            <tbody>
              {ranking.map((r) => (
                <tr key={r.nome}>
                  <td className="principal">{r.nome}</td>
                  <td data-label="Fat." {...dica(`Faturado do vendedor em ${mesTxt}, do dia 1 até a última data base: soma do Relatório 12 da carteira dele.`, true)} className="text-right tabular-nums">{brl(r.faturado)}</td>
                  <td data-label="Meta" className="text-right tabular-nums">{r.meta ? brl(r.meta) : "—"}</td>
                  <td className="direita text-right font-medium tabular-nums sm:font-normal" {...dica(`Faturado do vendedor em ${mesTxt} ÷ meta dele para ${mesTxt}.`, true)}>{pctFmt(r.pct)}</td>
                </tr>
              ))}
              {ranking.length === 0 && <tr><td colSpan={4} className="text-slate-500">Sem faturamento no mês.</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2 className="mb-2 font-bold">Programado do mês</h2>
          <table className="tabela tabela-cards">
            <thead><tr><th>Cliente</th><th>Data</th><th className="text-right">Valor</th></tr></thead>
            <tbody>
              {programado.map((r, i) => (
                <tr key={i}>
                  <td className="principal">{r.cliente}</td>
                  <td data-label="Data">{r.data.toLocaleDateString("pt-BR", { timeZone: "UTC" })}</td>
                  <td className="direita text-right tabular-nums">{brl(r.valor)}</td>
                </tr>
              ))}
              {programado.length === 0 && <tr><td colSpan={3} className="text-slate-500">Nada programado.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
      {pode(usuario, "equipe.gerenciar") && <GestaoEquipe titulo={false} origem="/painel" msg={sp.msg?.slice(0, 300)} />}
    </div>
  );
}
