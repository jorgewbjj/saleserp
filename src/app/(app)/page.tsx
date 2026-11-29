import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { brl, pctFmt } from "@/lib/indicadores";
import { dadosPainel } from "@/lib/painel";
import { dadosProgramacao } from "@/lib/programacao";
import { DIAS_SEMANA, ddmm, hojeBR, iso, lerDataISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { serieMes, ultimosMeses } from "@/lib/desempenho";
import { BarraMeta, GraficoAcumulado, GraficoMeses } from "@/components/graficos";
import { cancelarProgramado, salvarDolar } from "./acoes-programacao";
import { FormProgramado } from "./formularios-programacao";
import { GradeAgenda } from "./grade-agenda";
import { atualizarDolarSeLiberado, NOME_FONTE_DOLAR } from "@/lib/dolar";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Página inicial: a "foto do dia" ao vivo.
 * Bloco de meta (FATURADO é o atingido; PROG à parte), agenda semanal por pessoa,
 * faturado de cada dia, programado a faturar, dólar e aniversariantes.
 */
export default async function Programacao({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const { usuario, escopo } = await exigir("agenda.ver");
  const hoje = hojeBR();
  const segunda = segundaDaSemana(lerDataISO((await searchParams).semana) ?? hoje);
  const d = await dadosProgramacao(escopo, segunda, hoje);
  // Garantia extra além do agendador de hora em hora: se a cotação estiver velha, atualiza em segundo plano.
  const dolarHoje = !!d.dolar && iso(d.dolar.data) === iso(hoje);
  if (!dolarHoje || Date.now() - d.dolar!.atualizadoEm.getTime() > 70 * 60 * 1000) atualizarDolarSeLiberado();
  const verPainel = pode(usuario, "painel.ver");
  const ano = hoje.getUTCFullYear(), mes = hoje.getUTCMonth() + 1;
  const [painel, serieAtual, serieAnterior, meses] = verPainel
    ? await Promise.all([
        dadosPainel(escopo, ano, mes, hoje).then((r) => r.painel),
        serieMes(escopo, ano, mes, hoje),
        serieMes(escopo, ano - 1, mes, new Date(Date.UTC(ano - 1, mes, 0))),
        ultimosMeses(escopo, hoje, 13),
      ])
    : [null, null, null, null];

  // Comparativo com o mesmo período do ano anterior (mesmo nº de dias úteis)
  let comparativo: { atual: number; anterior: number; variacao: number | null; diaUtil: number } | null = null;
  if (serieAtual && serieAnterior) {
    let k = -1;
    serieAtual.acumulado.forEach((v, i) => { if (v !== null) k = i; });
    const idxAnt = Math.min(k, serieAnterior.acumulado.length - 1);
    const ant = idxAnt >= 0 ? serieAnterior.acumulado[idxAnt] : null;
    if (k >= 0 && ant !== null && ant > 0) {
      const atualV = serieAtual.acumulado[k]!;
      comparativo = { atual: atualV, anterior: ant, variacao: atualV / ant - 1, diaUtil: k + 1 };
    }
  }

  const editaTodos = pode(usuario, "agenda.editar");
  const editaPropria = pode(usuario, "agenda.editar_propria");
  const podeEditar = (pessoaId: string) => editaTodos || (editaPropria && pessoaId === usuario.vendedorId);
  const editaProg = pode(usuario, "programacao.editar");
  const somaProg = d.programado.reduce((s, p) => s + p.valor, 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Programação</h1>
          <p className="text-sm text-slate-500">Semana de {ddmm(segunda)} a {ddmm(somarDias(segunda, 4))}</p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-sec px-3" href={`/?semana=${iso(somarDias(segunda, -7))}`} aria-label="Semana anterior">←<span className="hidden sm:inline">&nbsp;Anterior</span></Link>
          <Link className="btn-sec" href="/">Hoje</Link>
          <Link className="btn-sec px-3" href={`/?semana=${iso(somarDias(segunda, 7))}`} aria-label="Próxima semana"><span className="hidden sm:inline">Próxima&nbsp;</span>→</Link>
        </div>
      </div>

      {/* Bloco do mês, como no topo da foto */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-6">
        {painel && (
          <>
            <Kpi rotulo="Meta do mês" valor={brl(painel.meta)} sub={`${painel.diasUteisDecorridos} de ${painel.diasUteisTotal} dias úteis`} />
            <Kpi rotulo="Faturado" valor={brl(painel.faturado)} sub={`${pctFmt(painel.atingidoPct)} da meta (atingido)`} destaque />
            <Kpi rotulo="Programado" valor={brl(painel.programado)} sub="não conta como atingido" />
            <Kpi rotulo="Total (fat. + prog.)" valor={brl(painel.total)} sub={`${pctFmt(painel.totalPct)} só como visão`} />
            <Kpi rotulo="Forecast" valor={painel.forecast === null ? "—" : brl(painel.forecast)} sub={`${pctFmt(painel.forecastPct)} da meta`} />
          </>
        )}
        <div className={`card ${painel ? "" : "col-span-2 md:col-span-1"}`}>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Dólar</div>
          <div className="mt-1 text-[15px] font-semibold tabular-nums sm:text-lg">
            {d.dolar ? d.dolar.valor.toLocaleString("pt-BR", { minimumFractionDigits: 4 }) : "—"}
          </div>
          <div className="text-xs text-slate-500">
            {!d.dolar
              ? "aguardando a primeira atualização"
              : dolarHoje
                ? `${NOME_FONTE_DOLAR[d.dolar.fonte ?? ""] ?? "atualizado"} às ${d.dolar.atualizadoEm.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`
                : `de ${ddmm(d.dolar.data)} (fonte fora do ar, último valor)`}
          </div>
          {editaTodos && !dolarHoje && (
            <form action={salvarDolar} className="mt-2 flex gap-1">
              <input type="hidden" name="data" value={iso(hoje)} />
              <input name="dolar" inputMode="decimal" placeholder="5,4321" className="input min-h-9 py-1" aria-label="Dólar de hoje" />
              <button className="btn-sec min-h-9 px-2 py-1">OK</button>
            </form>
          )}
        </div>
      </div>

      {painel && serieAtual && serieAnterior && meses && (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1fr_2fr]">
          <section className="card space-y-5">
            <div>
              <h2 className="mb-3 font-bold">Atingimento da meta</h2>
              <BarraMeta atingido={painel.atingidoPct} esperado={painel.diasUteisTotal ? painel.diasUteisDecorridos / painel.diasUteisTotal : 0} />
            </div>
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-600">Mesmo período de {ano - 1}</h3>
              {comparativo ? (
                <>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className={`text-2xl font-semibold tabular-nums ${comparativo.variacao !== null && comparativo.variacao < 0 ? "text-red-600" : "text-green-700"}`}>
                      {comparativo.variacao === null ? "—" : `${comparativo.variacao >= 0 ? "▲ +" : "▼ "}${pctFmt(comparativo.variacao)}`}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    {brl(comparativo.atual)} agora x {brl(comparativo.anterior)} em {MESES[mes - 1]}/{String(ano - 1).slice(2)}, ambos até o {comparativo.diaUtil}º dia útil.
                  </p>
                </>
              ) : <p className="text-sm text-slate-500">Sem dados do ano anterior para comparar.</p>}
            </div>
            <p className="text-xs text-slate-500">
              Atingido = faturado ÷ meta. Programado não conta.
              {painel.fonte === "relatorio" && painel.dataFonte && <> Faturado: relatório de vendas por produto, base {ddmm(painel.dataFonte)}.</>}
              {painel.fonte === "fotos" && painel.dataFonte && <> Fonte: foto diária de {ddmm(painel.dataFonte)} (ainda sem relatório importado no mês).</>}
            </p>
          </section>
          <section className="card">
            <h2 className="mb-2 font-bold">Faturado acumulado no mês</h2>
            <GraficoAcumulado
              rotuloAtual={`${MESES[mes - 1]}/${String(ano).slice(2)}`}
              rotuloAnterior={`${MESES[mes - 1]}/${String(ano - 1).slice(2)}`}
              atual={serieAtual.acumulado}
              anterior={serieAnterior.acumulado}
              meta={painel.meta}
              metaAnterior={serieAnterior.meta}
            />
          </section>
          <section className="card lg:col-span-2">
            <h2 className="mb-2 font-bold">Faturado x meta, últimos 13 meses</h2>
            <GraficoMeses pontos={meses.map((m) => ({ rotulo: `${MESES[m.mes - 1]}/${String(m.ano).slice(2)}`, faturado: m.faturado, meta: m.meta, parcial: m.parcial }))} />
          </section>
        </div>
      )}

      <GradeAgenda
        dias={d.dias.map((x, i) => ({ chave: x.chave, nome: DIAS_SEMANA[i], ddmm: ddmm(x.data), util: x.util, feriado: x.feriado, hoje: x.hoje }))}
        pessoas={d.pessoas.map((x) => ({ id: x.id, nome: x.nome, tipo: x.tipo, editavel: podeEditar(x.id) }))}
        celulas={d.celulas}
        faturadoDia={Object.fromEntries(d.faturadoDia)}
        faturadoSemana={d.faturadoSemana}
        clientes={d.clientes}
      />

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="card">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="font-bold">Programado a faturar</h2>
            <span className="text-sm tabular-nums text-slate-600">{brl(somaProg)}</span>
          </div>
          <table className="tabela tabela-cards">
            <thead><tr><th>Cliente</th><th>Data</th><th>Vendedor</th><th className="text-right">Valor</th>{editaProg && <th />}</tr></thead>
            <tbody>
              {d.programado.map((p) => (
                <tr key={p.id}>
                  <td className="principal">{p.cliente}</td>
                  <td data-label="Data" className={p.data < hoje ? "text-red-600" : ""} title={p.data < hoje ? "Data já passou e ainda não faturou" : undefined}>{ddmm(p.data)}</td>
                  <td data-label="Vend.">{p.vendedor ?? "—"}</td>
                  <td className="direita text-right font-medium tabular-nums sm:font-normal">{brl(p.valor)}</td>
                  {editaProg && (
                    <td className="text-right">
                      <form action={cancelarProgramado}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="text-xs text-slate-400 hover:text-red-600">cancelar</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
              {d.programado.length === 0 && <tr><td colSpan={5} className="text-slate-500">Nada programado.</td></tr>}
            </tbody>
          </table>
          {editaProg && (
            <FormProgramado
              vendedores={d.pessoas.filter((p) => p.tipo === "VENDEDOR")}
              clientes={d.nomesClientes}
              dataPadrao={iso(hoje)}
            />
          )}
        </section>

        <section className="card">
          <h2 className="mb-2 font-bold">Aniversariantes da semana</h2>
          <ul className="space-y-1 text-sm">
            {d.aniversariantes.map((a, i) => (
              <li key={i}><span className="tabular-nums text-slate-500">{ddmm(a.dia)}</span> · {a.nome} <span className="text-slate-500">({a.empresa})</span></li>
            ))}
            {d.aniversariantes.length === 0 && <li className="text-slate-500">Nenhum nesta semana.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Kpi(p: { rotulo: string; valor: string; sub: string; destaque?: boolean }) {
  return (
    <div className={`card ${p.destaque ? "border-blue-600 ring-1 ring-blue-600" : ""}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{p.rotulo}</div>
      <div className="mt-1 text-[15px] leading-tight font-display font-extrabold tracking-tight tabular-nums sm:text-lg">{p.valor}</div>
      <div className="mt-0.5 text-xs leading-snug text-slate-500">{p.sub}</div>
    </div>
  );
}
