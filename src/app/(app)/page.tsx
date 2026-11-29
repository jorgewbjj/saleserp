import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { brl, pctFmt } from "@/lib/indicadores";
import { dadosPainel } from "@/lib/painel";
import { dadosProgramacao } from "@/lib/programacao";
import { DIAS_SEMANA, ddmm, hojeBR, iso, lerDataISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { cancelarProgramado, removerAgenda, salvarDolar } from "./acoes-programacao";
import { FormAgenda, FormProgramado } from "./formularios-programacao";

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
  const verPainel = pode(usuario, "painel.ver");
  const painel = verPainel ? (await dadosPainel(escopo, hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, hoje)).painel : null;

  const editaTodos = pode(usuario, "agenda.editar");
  const editaPropria = pode(usuario, "agenda.editar_propria");
  const podeEditar = (pessoaId: string) => editaTodos || (editaPropria && pessoaId === usuario.vendedorId);
  const pessoasEditaveis = d.pessoas.filter((p) => podeEditar(p.id));
  const editaProg = pode(usuario, "programacao.editar");
  const somaProg = d.programado.reduce((s, p) => s + p.valor, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Programação</h1>
          <p className="text-sm text-slate-500">Semana de {ddmm(segunda)} a {ddmm(somarDias(segunda, 4))}</p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-sec" href={`/?semana=${iso(somarDias(segunda, -7))}`}>← Anterior</Link>
          <Link className="btn-sec" href="/">Esta semana</Link>
          <Link className="btn-sec" href={`/?semana=${iso(somarDias(segunda, 7))}`}>Próxima →</Link>
        </div>
      </div>

      {/* Bloco do mês, como no topo da foto */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {painel && (
          <>
            <Kpi rotulo="Meta do mês" valor={brl(painel.meta)} sub={`${painel.diasUteisDecorridos} de ${painel.diasUteisTotal} dias úteis`} />
            <Kpi rotulo="Faturado" valor={brl(painel.faturado)} sub={`${pctFmt(painel.atingidoPct)} da meta (atingido)`} destaque />
            <Kpi rotulo="Programado" valor={brl(painel.programado)} sub="não conta como atingido" />
            <Kpi rotulo="Total (fat. + prog.)" valor={brl(painel.total)} sub={`${pctFmt(painel.totalPct)} só como visão`} />
            <Kpi rotulo="Forecast" valor={painel.forecast === null ? "—" : brl(painel.forecast)} sub={`${pctFmt(painel.forecastPct)} da meta`} />
          </>
        )}
        <div className="card">
          <div className="text-xs uppercase text-slate-500">Dólar</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {d.dolar ? d.dolar.valor.toLocaleString("pt-BR", { minimumFractionDigits: 4 }) : "—"}
          </div>
          <div className="text-xs text-slate-500">{d.dolar ? `em ${ddmm(d.dolar.data)}` : "não informado"}</div>
          {editaTodos && (
            <form action={salvarDolar} className="mt-2 flex gap-1">
              <input type="hidden" name="data" value={iso(hoje)} />
              <input name="dolar" inputMode="decimal" placeholder="5,4321" className="input py-1" aria-label="Dólar de hoje" />
              <button className="btn-sec py-1">OK</button>
            </form>
          )}
        </div>
      </div>

      {/* Agenda semanal: linhas = dias, colunas = pessoas */}
      <section className="card overflow-x-auto p-0">
        <table className="w-full min-w-[900px] border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="sticky left-0 z-10 w-28 bg-slate-100 px-2 py-2">Dia</th>
              <th className="w-32 px-2 py-2 text-right">Faturado</th>
              {d.pessoas.map((p) => (
                <th key={p.id} className="px-2 py-2">
                  {p.nome}
                  {p.tipo === "TECNICO" && <span className="ml-1 rounded bg-amber-100 px-1 text-xs font-normal text-amber-800">técnico</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.dias.map((dia, i) => (
              <tr key={dia.chave} className={`border-t border-slate-200 align-top ${dia.hoje ? "bg-sky-50" : ""} ${dia.util ? "" : "bg-slate-50 text-slate-400"}`}>
                <td className={`sticky left-0 z-10 px-2 py-2 font-medium ${dia.hoje ? "bg-sky-50" : dia.util ? "bg-white" : "bg-slate-50"}`}>
                  {DIAS_SEMANA[i]}
                  <div className="text-xs font-normal text-slate-500">{ddmm(dia.data)}{dia.feriado ? ` · ${dia.feriado}` : ""}</div>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{d.faturadoDia.has(dia.chave) ? brl(d.faturadoDia.get(dia.chave)!) : "—"}</td>
                {d.pessoas.map((p) => (
                  <td key={p.id} className="px-2 py-2">
                    <ul className="space-y-1">
                      {(d.celulas.get(`${p.id}|${dia.chave}`) ?? []).map((c) => (
                        <li key={c.id} className="group flex items-start justify-between gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">
                          <span>{c.descricao}</span>
                          {podeEditar(p.id) && (
                            <form action={removerAgenda}>
                              <input type="hidden" name="id" value={c.id} />
                              <button className="text-slate-400 hover:text-red-600" title="Remover" aria-label={`Remover ${c.descricao}`}>×</button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 font-medium">
              <td className="sticky left-0 bg-white px-2 py-2">Semana</td>
              <td className="px-2 py-2 text-right tabular-nums">{brl(d.faturadoSemana)}</td>
              <td colSpan={d.pessoas.length} />
            </tr>
          </tbody>
        </table>
        {d.pessoas.length === 0 && <p className="p-4 text-sm text-slate-500">Nenhuma pessoa cadastrada no seu escopo.</p>}
      </section>

      {pessoasEditaveis.length > 0 && (
        <FormAgenda
          pessoas={pessoasEditaveis}
          dias={d.dias.map((x, i) => ({ chave: x.chave, rotulo: `${DIAS_SEMANA[i]} ${ddmm(x.data)}`, util: x.util }))}
          clientes={d.nomesClientes}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="card">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="font-medium">Programado a faturar</h2>
            <span className="text-sm tabular-nums text-slate-600">{brl(somaProg)}</span>
          </div>
          <table className="tabela">
            <thead><tr><th>Cliente</th><th>Data</th><th>Vendedor</th><th className="text-right">Valor</th>{editaProg && <th />}</tr></thead>
            <tbody>
              {d.programado.map((p) => (
                <tr key={p.id}>
                  <td>{p.cliente}</td>
                  <td className={p.data < hoje ? "text-red-600" : ""} title={p.data < hoje ? "Data já passou e ainda não faturou" : undefined}>{ddmm(p.data)}</td>
                  <td>{p.vendedor ?? "—"}</td>
                  <td className="text-right tabular-nums">{brl(p.valor)}</td>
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
          <h2 className="mb-2 font-medium">Aniversariantes da semana</h2>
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
    <div className={`card ${p.destaque ? "border-slate-900" : ""}`}>
      <div className="text-xs uppercase text-slate-500">{p.rotulo}</div>
      <div className="mt-1 whitespace-nowrap text-lg font-semibold tabular-nums">{p.valor}</div>
      <div className="text-xs text-slate-500">{p.sub}</div>
    </div>
  );
}
