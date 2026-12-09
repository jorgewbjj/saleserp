import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { brl, pctFmt } from "@/lib/indicadores";
import { dadosPainel } from "@/lib/painel";
import { dadosProgramacao } from "@/lib/programacao";
import { DIAS_SEMANA, ddmm, hojeBR, iso, lerDataISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { serieMes, ultimosMeses } from "@/lib/desempenho";
import { BarraMeta, GraficoAcumulado, GraficoMeses } from "@/components/graficos";
import { salvarDolar } from "./acoes-programacao";
import { ListaProgramado } from "./formularios-programacao";
import { GradeAgenda } from "./grade-agenda";
import { DicaForecast } from "@/components/dica-forecast";
import { atualizarDolarSeLiberado, NOME_FONTE_DOLAR } from "@/lib/dolar";
import { comEscopo } from "@/lib/db";

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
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
  const amostrasCobrar = pode(usuario, "cliente.ver")
    ? await comEscopo(escopo, (tx) => tx.amostra.count({ where: { status: { in: ["ENVIADA", "EM_TESTE"] }, cobrarEm: { lte: hoje } } }))
    : 0;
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

  const horaDolar = d.dolar?.atualizadoEm.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Programação</h1>
          <p className="text-sm text-slate-500">Semana de {ddmm(segunda)} a {ddmm(somarDias(segunda, 4))}</p>
        </div>
        <div className="flex gap-1.5 sm:gap-2">
          <Link className="btn-sec px-3" href={`/?semana=${iso(somarDias(segunda, -7))}`} aria-label="Semana anterior">←<span className="hidden sm:inline">&nbsp;Anterior</span></Link>
          <Link className="btn-sec px-3" href="/">Hoje</Link>
          <Link className="btn-sec px-3" href={`/?semana=${iso(somarDias(segunda, 7))}`} aria-label="Próxima semana"><span className="hidden sm:inline">Próxima&nbsp;</span>→</Link>
        </div>
      </div>

      {d.aniversariantesHoje.length > 0 && (
        <section className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-3 py-3 sm:px-4">
          <span className="text-2xl leading-none" aria-hidden>🎂</span>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-blue-800">Aniversariantes de hoje</h2>
            <ul className="mt-1 space-y-0.5 text-sm">
              {d.aniversariantesHoje.map((a, i) => (
                <li key={i}><b>{a.nome}</b>{a.cargo && <span className="text-slate-500"> · {a.cargo}</span>} <span className="text-xs font-semibold uppercase text-slate-600">({a.empresa})</span></li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {amostrasCobrar > 0 && (
        <Link href="/clientes/amostras?f=cobrar" className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm sm:px-4">
          <span><span aria-hidden>🧪 </span><b className="text-amber-900">{amostrasCobrar} {amostrasCobrar === 1 ? "amostra" : "amostras"} para cobrar retorno do teste</b></span>
          <span className="shrink-0 font-semibold text-amber-900">Ver →</span>
        </Link>
      )}

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
        {/* Bloco do mês no formato da foto diária. Atingido = só o faturado. */}
        <section className="card overflow-hidden p-0">
          {painel ? (
            <table className="w-full border-collapse text-sm">
              <tbody>
                <tr className="bg-[#0B1B33] text-white">
                  <th className="px-3 py-2.5 text-left text-xs font-extrabold uppercase tracking-wide sm:px-4">Meta · {NOMES_MES[mes - 1]}</th>
                  <td className="px-2 py-2.5 text-right font-display text-base font-extrabold tabular-nums">{brl(painel.meta)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs text-slate-300 sm:px-4">{painel.diasUteisDecorridos}/{painel.diasUteisTotal} d.u.</td>
                </tr>
                <tr className="border-b border-blue-100 bg-blue-50">
                  <th className="px-3 py-2.5 text-left text-xs font-extrabold uppercase tracking-wide text-blue-800 sm:px-4">Faturado</th>
                  <td className="px-2 py-2.5 text-right font-display text-base font-extrabold tabular-nums text-blue-700">{brl(painel.faturado)}</td>
                  <td className="px-3 py-2.5 text-right font-display font-extrabold tabular-nums text-blue-700 sm:px-4">{pctFmt(painel.atingidoPct)}</td>
                </tr>
                {painel.separado.length > 0 && (() => {
                  const parte = painel.separado.reduce((s, x) => s + x.valor, 0);
                  return (
                    <tr className="border-b border-blue-100 bg-blue-50/40 text-xs text-blue-900">
                      <th className="px-3 py-1.5 pl-6 text-left font-semibold sm:px-4 sm:pl-8">
                        dos quais {painel.separado.map((x) => x.nome).join(", ")}
                        <span className="block font-normal text-slate-500">sem: {brl(painel.faturado - parte)}{painel.meta > 0 ? ` (${pctFmt((painel.faturado - parte) / painel.meta)})` : ""}</span>
                      </th>
                      <td className="px-2 py-1.5 text-right align-top font-semibold tabular-nums">{brl(parte)}</td>
                      <td className="px-3 py-1.5 text-right align-top tabular-nums sm:px-4">{painel.meta > 0 ? pctFmt(parte / painel.meta) : ""}</td>
                    </tr>
                  );
                })()}
                <tr className="border-b border-slate-100">
                  <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600 sm:px-4">Prog.</th>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{brl(painel.programado)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs text-slate-400 sm:px-4">não conta</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600 sm:px-4">Total <span className="font-normal normal-case text-slate-400">(fat. + prog.)</span></th>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{brl(painel.total)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600 sm:px-4">{pctFmt(painel.totalPct)}</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600 sm:px-4">Forecast <span className="rounded bg-emerald-100 px-1 text-[10px] font-bold normal-case tracking-normal text-emerald-800">auto</span></th>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{painel.forecast === null ? "—" : <DicaForecast texto={brl(painel.forecast)} faturado={painel.faturado} decorridos={painel.diasUteisDecorridos} total={painel.diasUteisTotal} meta={painel.meta} />}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600 sm:px-4">{pctFmt(painel.forecastPct)}</td>
                </tr>
                {painel.forecastManual !== null && (
                  <>
                    <tr className="border-b border-slate-100">
                      <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600 sm:px-4">Forecast <span className="font-normal normal-case text-slate-400">manual{painel.forecastManualData && ` ${ddmm(painel.forecastManualData)}`}</span></th>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{brl(painel.forecastManual)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600 sm:px-4">{pctFmt(painel.forecastManualPct)}</td>
                    </tr>
                    <tr className="border-b border-emerald-100 bg-emerald-50">
                      <th className="px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wide text-emerald-800 sm:px-4">Estimativa <span className="font-normal normal-case">(média)</span></th>
                      <td className="px-2 py-2 text-right font-extrabold tabular-nums text-emerald-800">{painel.forecastMelhor === null ? "—" : brl(painel.forecastMelhor)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-800 sm:px-4">{pctFmt(painel.forecastMelhorPct)}</td>
                    </tr>
                  </>
                )}
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600 sm:px-4">Dólar</th>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{d.dolar ? `R$ ${d.dolar.valor.toLocaleString("pt-BR", { minimumFractionDigits: 4 })}` : "—"}</td>
                  <td className="px-3 py-2 text-right text-xs text-slate-400 sm:px-4">{!d.dolar ? "" : dolarHoje ? horaDolar : ddmm(d.dolar.data)}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <div className="flex items-baseline justify-between p-3">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Dólar</span>
              <span className="font-semibold tabular-nums">{d.dolar ? `R$ ${d.dolar.valor.toLocaleString("pt-BR", { minimumFractionDigits: 4 })}` : "—"}</span>
            </div>
          )}
          {editaTodos && !dolarHoje && (
            <form action={salvarDolar} className="flex items-center gap-1 border-t border-slate-100 px-3 py-2 sm:px-4">
              <span className="mr-auto text-xs text-slate-500">{d.dolar ? "Fonte do dólar fora do ar." : "Dólar ainda não atualizado."} Informar:</span>
              <input type="hidden" name="data" value={iso(hoje)} />
              <input name="dolar" inputMode="decimal" placeholder="5,4321" className="input min-h-9 w-24 py-1" aria-label="Dólar de hoje" />
              <button className="btn-sec min-h-9 px-2 py-1">OK</button>
            </form>
          )}
          {painel && <p className="border-t border-slate-100 px-3 py-2 text-[11px] text-slate-400 sm:px-4">% do faturado é o atingido. Total e programado são só visão. Forecast auto: faturado projetado pela curva histórica dos dias úteis (recalcula a cada atualização).{d.dolar && dolarHoje ? ` Dólar: ${NOME_FONTE_DOLAR[d.dolar.fonte ?? ""] ?? "atualizado"}.` : ""}</p>}
        </section>

        <ListaProgramado
          itens={d.programado.map((p) => ({ id: p.id, cliente: p.cliente, vendedor: p.vendedor, data: iso(p.data), valor: p.valor }))}
          clientes={d.nomesClientes}
          hoje={iso(hoje)}
          editavel={editaProg}
          mesAtual={iso(hoje).slice(0, 7)}
          rotuloMes={NOMES_MES[mes - 1]}
        />
      </div>

      <GradeAgenda
        dias={d.dias.map((x, i) => ({ chave: x.chave, nome: DIAS_SEMANA[i], ddmm: ddmm(x.data), util: x.util, feriado: x.feriado, hoje: x.hoje }))}
        pessoas={d.pessoas.map((x) => ({ id: x.id, nome: x.nome, tipo: x.tipo, editavel: podeEditar(x.id) }))}
        celulas={d.celulas}
        clientes={d.clientes}
      />

      <section className="card overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 sm:px-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">Aniversários da semana</h2>
          <Link href="/clientes/aniversariantes" className="text-xs font-semibold text-blue-600">Cadastrar</Link>
        </div>
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup><col className="w-[38%]" /><col /><col className="w-14" /></colgroup>
          <tbody>
            {d.aniversariantes.map((a, i) => (
              <tr key={i} className={`border-b border-slate-100 last:border-0 ${iso(a.dia) === iso(hoje) ? "bg-blue-50 font-semibold" : ""}`}>
                <td className="truncate px-3 py-2 font-semibold uppercase sm:px-4">{a.empresa}</td>
                <td className="truncate px-2 py-2">{a.nome}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-600 sm:px-4">{ddmm(a.dia)}</td>
              </tr>
            ))}
            {d.aniversariantes.length === 0 && <tr><td colSpan={3} className="px-3 py-3 text-slate-500 sm:px-4">Nenhum nesta semana.</td></tr>}
          </tbody>
        </table>
      </section>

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

    </div>
  );
}
