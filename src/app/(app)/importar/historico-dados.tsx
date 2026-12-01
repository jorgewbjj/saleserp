import type { DiaDados, MesDados } from "@/lib/historico-dados";

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const mi = (v: number) => `R$ ${(v / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`;

/** Cor do dia: relatório (azul) vence foto (cinza escuro); notas em verde. */
function cor(d: DiaDados | undefined, fimDeSemana: boolean) {
  if (d?.relatorio && d.foto) return "bg-blue-600 ring-2 ring-inset ring-slate-500";
  if (d?.relatorio) return "bg-blue-600";
  if (d?.foto) return "bg-slate-500";
  if (d?.notas) return "bg-emerald-500";
  return fimDeSemana ? "bg-transparent" : "bg-slate-200";
}
const rotulo = (d: DiaDados | undefined) =>
  [d?.foto && "foto", d?.relatorio && "relatório", d?.notas && "notas"].filter(Boolean).join(" + ") || "sem dado";

function Legenda() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
      <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-blue-600" /> relatório de vendas</span>
      <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-slate-500" /> foto diária</span>
      <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-emerald-500" /> notas</span>
      <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-slate-200" /> dia útil sem dado</span>
    </div>
  );
}

function Mes({ m }: { m: MesDados }) {
  const ultimo = new Date(Date.UTC(m.ano, m.mes, 0)).getUTCDate();
  const dias = Array.from({ length: ultimo }, (_, i) => i + 1);
  const fds = (d: number) => [0, 6].includes(new Date(Date.UTC(m.ano, m.mes - 1, d)).getUTCDay());
  const comDado = dias.filter((d) => m.dias[d]).length;
  const inicio = new Date(Date.UTC(m.ano, m.mes - 1, 1)).getUTCDay();
  return (
    <details className="group border-b border-slate-100 last:border-0">
      <summary className="flex cursor-pointer list-none flex-col gap-1.5 px-3 py-2.5 active:bg-slate-50 sm:px-4 [&::-webkit-details-marker]:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-bold"><span className="capitalize">{MES[m.mes - 1]}</span>/{String(m.ano).slice(2)}
            <span className="ml-2 text-xs font-normal text-slate-500">{comDado} {comDado === 1 ? "dia" : "dias"} com dado</span>
          </span>
          <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
        </div>
        <div className="flex gap-[2px]" aria-hidden>
          {dias.map((d) => <i key={d} className={`h-2.5 min-w-0 flex-1 rounded-[2px] ${cor(m.dias[d], fds(d))}`} />)}
        </div>
        <div className="flex flex-wrap gap-1 text-[11px]">
          {m.meta !== null && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">meta {mi(m.meta)}</span>}
          {m.vendasRelatorio !== null && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">relatório {mi(m.vendasRelatorio)}</span>}
          {m.fechamento !== null && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">fechado {mi(m.fechamento)}</span>}
        </div>
      </summary>
      <div className="px-3 pb-3 sm:px-4">
        <div className="grid max-w-xs grid-cols-7 gap-1 text-center text-xs">
          {SEMANA.map((s, i) => <span key={i} className="text-[10px] font-semibold text-slate-400">{s}</span>)}
          {Array.from({ length: inicio }, (_, i) => <span key={`v${i}`} />)}
          {dias.map((d) => {
            const x = m.dias[d];
            const forte = x?.relatorio || x?.foto || x?.notas;
            return (
              <span key={d} title={rotulo(x)}
                className={`rounded py-1 tabular-nums ${forte ? `${cor(x, false)} font-semibold text-white` : fds(d) ? "text-slate-300" : "bg-slate-100 text-slate-500"}`}>
                {d}
              </span>
            );
          })}
        </div>
      </div>
    </details>
  );
}

/** Histórico dos meses e dias com informação no sistema, agrupado por ano. */
export function HistoricoDados({ meses }: { meses: MesDados[] }) {
  const anos = [...new Set(meses.map((m) => m.ano))];
  return (
    <section className="card overflow-hidden p-0">
      <div className="space-y-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:px-4">
        <h2 className="font-bold">Histórico de dados no sistema</h2>
        <Legenda />
      </div>
      {anos.map((ano, i) => {
        const doAno = meses.filter((m) => m.ano === ano);
        const dias = doAno.reduce((s, m) => s + Object.keys(m.dias).length, 0);
        return (
          <details key={ano} open={i === 0} className="border-b border-slate-200 last:border-0">
            <summary className="flex cursor-pointer items-baseline justify-between bg-white px-3 py-2 sm:px-4">
              <span className="font-display text-lg font-extrabold">{ano}</span>
              <span className="text-xs text-slate-500">{doAno.length} {doAno.length === 1 ? "mês" : "meses"} · {dias} dias</span>
            </summary>
            <div className="border-t border-slate-100">{doAno.map((m) => <Mes key={m.mes} m={m} />)}</div>
          </details>
        );
      })}
      {meses.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">Nenhum dado ainda.</p>}
    </section>
  );
}
