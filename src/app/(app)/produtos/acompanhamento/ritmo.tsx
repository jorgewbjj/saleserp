import Link from "next/link";
import { brl } from "@/lib/indicadores";
import { deIdx } from "@/lib/produtos";
import type { acompanhamentoRitmo, LinhaRitmo } from "@/lib/acompanhamento";
import { NOME_MES, rotuloMes } from "@/lib/vendas";
import { textoRitmo, type EstadoRitmo } from "@/lib/ritmo-compra";
import { nomeCliente } from "@/lib/nome-curto";
import { dica } from "@/lib/explicacoes";
import { qs } from "../filtros";
import { definirRitmo } from "./actions";

type Dados = NonNullable<Awaited<ReturnType<typeof acompanhamentoRitmo>>>;
type SP = Record<string, string | undefined>;

export const VER_RITMO = { atrasado: "Atrasados", epoca: "Época chegando", perdido: "Parados há +12 meses", em_dia: "Em dia", sem_aviso: "Sem aviso" } as const;
export type VerRitmo = keyof typeof VER_RITMO;
const ESTADO: Record<VerRitmo, EstadoRitmo> = { atrasado: "atrasado", epoca: "epoca_chegando", perdido: "perdido", em_dia: "em_dia", sem_aviso: "sem_aviso" };
const MESES = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Formulário para o vendedor corrigir/confirmar o ritmo (vale no lugar do detectado). */
function CorrigirRitmo({ l }: { l: LinhaRitmo }) {
  const atual = l.estado === "sem_aviso" ? "sem_aviso" : l.ritmo.tipo === "ciclo" ? `c${l.ritmo.ciclo}` : "sazonal";
  const saz = l.ritmo.tipo === "sazonal" ? l.ritmo.meses : null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-blue-700">{l.manual ? "Mudar ritmo" : "Confirmar ou corrigir ritmo"}</summary>
      <form action={definirRitmo} className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" name="cliente" value={l.clienteId} />
        <input type="hidden" name="produto" value={l.produtoId} />
        <label className="font-medium text-slate-600">Compra
          <select name="ritmo" defaultValue={atual} className="input mt-1 w-44">
            <option value="c1">todo mês</option>
            {[2, 3, 4, 5, 6].map((n) => <option key={n} value={`c${n}`}>a cada {n} meses</option>)}
            <option value="sazonal">sazonal (época abaixo)</option>
            <option value="sem_aviso">não avisar mais</option>
            {l.manual && <option value="auto">automático (pelo histórico)</option>}
          </select>
        </label>
        <label className="font-medium text-slate-600">Época de
          <select name="ini" defaultValue={saz?.[0] ?? 1} className="input mt-1 w-20">{MESES.slice(1).map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
        </label>
        <label className="font-medium text-slate-600">até
          <select name="fim" defaultValue={saz?.at(-1) ?? 3} className="input mt-1 w-20">{MESES.slice(1).map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
        </label>
        <button className="btn-sec">Salvar</button>
      </form>
    </details>
  );
}

const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function textoSituacao(l: LinhaRitmo, ref: number) {
  if (l.estado === "sem_aviso") return { cor: "text-slate-500", txt: `Aviso desligado${l.manual?.quem ? ` por ${l.manual.quem}` : ""}. Última compra em ${rot(l.ultimaCompra)}.` };
  if (l.estado === "epoca_chegando") return { cor: "text-amber-700", txt: `Época de compra ${l.esperado > ref ? "começa" : "começou"} em ${rot(l.esperado)} e ainda não comprou.` };
  if (l.estado === "em_dia") return { cor: "text-emerald-700", txt: l.ritmo.tipo === "sazonal" ? `Próxima época: ${rot(l.esperado)}.` : `Próxima compra esperada em ${rot(l.esperado)}.` };
  const desde = l.ritmo.tipo === "sazonal" ? `Época começou em ${rot(l.esperado)} sem compra` : `Esperado em ${rot(l.esperado)}`;
  return { cor: "text-red-600", txt: `${desde} · ${plural(l.semCompra, "mês", "meses")} sem comprar desde ${rot(l.ultimaCompra)}.` };
}

export function VistaRitmo({ d, sp, ver, podeEditar }: { d: Dados; sp: SP; ver: VerRitmo; podeEditar: boolean }) {
  const conta = (v: VerRitmo) => d.lista.filter((l) => l.estado === ESTADO[v]).length;
  const mostrar = d.lista.filter((l) => l.estado === ESTADO[ver]);
  const atrasados = d.lista.filter((l) => l.estado === "atrasado");
  const emRisco = atrasados.reduce((s, l) => s + l.valorMes, 0);
  const porCliente = new Map<string, { clienteId: string; cliente: string; vendedor: string | null; itens: LinhaRitmo[] }>();
  for (const l of mostrar) {
    const g = porCliente.get(l.clienteId) ?? { clienteId: l.clienteId, cliente: l.cliente, vendedor: l.vendedor, itens: [] };
    g.itens.push(l); porCliente.set(l.clienteId, g);
  }
  const soma = (g: { itens: LinhaRitmo[] }) => g.itens.reduce((s, l) => s + l.valorMes, 0);
  const grupos = [...porCliente.values()].sort((a, b) => soma(b) - soma(a));
  const link = (extra: Record<string, string>) => `/produtos/acompanhamento${qs(sp, { regra: "ritmo", ver, ...extra })}`;
  const cor = ver === "atrasado" || ver === "perdido" ? "border-l-red-500" : ver === "epoca" ? "border-l-amber-400" : ver === "sem_aviso" ? "border-l-slate-300" : "border-l-emerald-500";

  return (
    <>
      <section className="card space-y-3">
        <p className="text-sm">
          <b className="font-display text-2xl font-extrabold text-red-600">{atrasados.length}</b>{" "}
          {atrasados.length === 1 ? "produto passou" : "produtos passaram"} do ritmo de compra em {rot(d.ref)}
          {d.refEmAndamento && " (mês em andamento)"}
          {emRisco > 0 && <> · <b {...dica("Soma do equivalente mensal dos produtos atrasados: média por compra ÷ ciclo em meses (sazonal: média por compra).")}>{brl(emRisco)}</b>/mês</>}.
        </p>
        <nav className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
          {(Object.keys(VER_RITMO) as VerRitmo[]).map((v) => (
            <Link key={v} href={link({ ver: v })} scroll={false} aria-current={v === ver ? "page" : undefined}
              className={`rounded-lg px-3 py-1 text-sm font-semibold ${v === ver ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>
              {VER_RITMO[v]} <span className="text-xs font-normal text-slate-400">{conta(v)}</span>
            </Link>
          ))}
        </nav>
      </section>

      <ul className="space-y-2">
        {grupos.map((g, gi) => (
          <li key={g.clienteId} className="card overflow-hidden p-0">
            <details open={gi < 3 || grupos.length === 1} className="group">
              <summary className={`flex cursor-pointer list-none items-start [&::-webkit-details-marker]:hidden justify-between gap-2 border-l-4 px-3 py-3 sm:px-4 ${cor}`}>
                <div className="min-w-0">
                  <div className="truncate font-bold">{g.cliente}</div>
                  <div className="text-xs text-slate-500">
                    {plural(g.itens.length, "produto", "produtos")}
                    {g.vendedor && <> · {g.vendedor}</>}
                    {g.itens[0].temProgramado && <> · <span className="text-blue-700">tem programado</span></>}
                  </div>
                </div>
                <div className="flex shrink-0 items-start gap-2 text-right">
                  <div>
                    <div className="font-display font-extrabold tabular-nums"><span {...dica("Soma do equivalente mensal dos produtos deste cliente: média por compra ÷ ciclo (sazonal: média por compra).")}>{brl(soma(g))}</span></div>
                    <div className="text-[11px] text-slate-500">por mês</div>
                  </div>
                  <span aria-hidden className="mt-1 text-slate-400 transition group-open:rotate-180">▾</span>
                </div>
              </summary>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {g.itens.map((l) => {
                  const s = textoSituacao(l, d.ref);
                  return (
                    <li key={l.produtoId} className="space-y-2 px-3 py-3 sm:px-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/produtos/${l.produtoId}${qs(sp, { cliente: l.clienteId })}`} className="block truncate text-sm font-semibold text-blue-700 hover:underline">
                            {l.codigoProduto && !l.produto.includes(l.codigoProduto) && <span className="text-slate-400">{l.codigoProduto} </span>}{l.produto}
                          </Link>
                          <span className="mt-0.5 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                            {...dica(l.ritmo.tipo === "sazonal"
                              ? "Sazonal: nos últimos 36 meses comprou só nestes meses do ano, em pelo menos 2 anos."
                              : "Intervalo típico entre as compras (mediana dos últimos intervalos) nos últimos 36 meses.")}>
                            Compra {textoRitmo(l.ritmo)}
                          </span>
                          {l.manual && l.estado !== "sem_aviso" && (
                            <span className="ml-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                              {...dica(`Ritmo ${l.manual.origem === "confirmado" ? "confirmado" : "informado"}${l.manual.quem ? ` por ${l.manual.quem}` : ""} em ${l.manual.quando.toLocaleDateString("pt-BR")} (${l.manual.origem === "tela" ? "na tela" : "pelo Telegram"}). Vale no lugar do detectado pelo histórico.`)}>
                              ✓ {l.manual.origem === "confirmado" ? "confirmado" : "informado"}{l.manual.quem ? ` · ${l.manual.quem.split(" ")[0]}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-bold tabular-nums"><span {...dica("Média por compra nas últimas até 6 compras.")}>{brl(l.mediaValor)}</span></div>
                          <div className="text-[11px] text-slate-500">{num(l.mediaQtd, l.mediaQtd < 10 ? 1 : 0)} qtd/compra</div>
                        </div>
                      </div>
                      <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${l.faixa.length}, minmax(0, 1fr))` }} aria-label="Compras mês a mês">
                        {l.faixa.map((f) => {
                          const falta = f.valor === null && (l.estado === "atrasado" || l.estado === "perdido") && f.mes >= l.esperado;
                          const c = f.valor !== null ? "bg-blue-600" : falta ? "bg-red-100 ring-1 ring-inset ring-red-500" : "bg-slate-100";
                          return (
                            <div key={f.mes} title={`${rot(f.mes)}: ${f.valor !== null ? brl(f.valor) : "sem compra"}`}>
                              <div className={`h-3.5 rounded-sm ${c}`} />
                              <div className={`mt-0.5 text-center text-[9px] ${f.mes === l.esperado ? "font-bold text-red-600" : "text-slate-400"}`}>{NOME_MES[deIdx(f.mes).mes]}</div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-xs text-slate-600">
                        <span className={`font-semibold ${s.cor}`}>{s.txt}</span>{" "}
                        {l.estado !== "em_dia" && l.estado !== "sem_aviso" && (
                          <span className={l.compraOutros ? "text-orange-700" : "text-slate-500"}>
                            {l.compraOutros ? "Seguiu comprando outros produtos." : "Não comprou mais nada depois."}
                          </span>
                        )}
                      </p>
                      {podeEditar && <CorrigirRitmo l={l} />}
                    </li>
                  );
                })}
              </ul>
            </details>
          </li>
        ))}
        {grupos.length === 0 && <li className="card text-sm text-slate-500">Nada em “{VER_RITMO[ver]}” {d.cliente ? `para ${nomeCliente(d.cliente)}` : ""} em {rot(d.ref)}.</li>}
      </ul>
      <p className="text-xs text-slate-500">
        O ritmo de cada cliente × produto sai das compras dos últimos 36 meses: o intervalo típico entre compras (todo mês, a cada 2, 3… até 6 meses)
        ou, se só compra numa época do ano em pelo menos 2 anos, sazonal. Com menos de 3 compras ou sem padrão, não entra aqui.
        Atrasado = passou o mês esperado inteiro sem comprar. O mês em andamento não conta como falta. Meses sem relatório importado são pulados.
        “Tem programado” = o cliente tem pedido em aberto (o pedido não informa o produto).
        O ritmo confirmado ou corrigido pelo vendedor (aqui ou respondendo o aviso no Telegram) vale no lugar do detectado.
      </p>
    </>
  );
}
