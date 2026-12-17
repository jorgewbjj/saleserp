import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { pode } from "@/lib/rbac";
import { brl } from "@/lib/indicadores";
import { deIdx, idxMes } from "@/lib/produtos";
import { acompanhamento, acompanhamentoRitmo } from "@/lib/acompanhamento";
import { VER_RITMO, VistaRitmo, type VerRitmo } from "./ritmo";
import { hojeBR } from "@/lib/datas";
import { NOME_MES, rotuloMes } from "@/lib/vendas";
import { Filtros, qs } from "../filtros";
import { AbasProdutos } from "../abas";
import { nomeCliente } from "@/lib/nome-curto";
import { dica } from "@/lib/explicacoes";

type SP = { de?: string; ate?: string; cliente?: string; vendedor?: string; linha?: string; seq?: string; ver?: string; regra?: string };
const SEQS = [2, 3, 4, 6];
const VER = { parou: "Pararam", voltou: "Voltaram", todos: "Todos" } as const;
type Ver = keyof typeof VER;

const rot = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function Acompanhamento({ searchParams }: { searchParams: Promise<SP> }) {
  const { escopo, usuario } = await exigir("faturamento.ver");
  const sp = await searchParams;
  const regra = sp.regra === "seguidos" ? "seguidos" : "ritmo";
  const filtro = { de: sp.de, ate: sp.ate, clienteId: sp.cliente, vendedorId: sp.vendedor, linha: sp.linha };
  const semVendas = <p className="card text-sm text-slate-600">Ainda não há vendas. Importe o relatório de vendas por produto em <Link className="underline" href="/importar">Importar</Link>.</p>;
  const trocaRegra = (
    <nav className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">
      {([["ritmo", "Pelo ritmo de compra"], ["seguidos", "Meses seguidos"]] as const).map(([r, nome]) => (
        <Link key={r} href={`/produtos/acompanhamento${qs(sp, { regra: r, ver: "" })}`} scroll={false} aria-current={r === regra ? "page" : undefined}
          className={`rounded-lg px-3 py-1 font-semibold ${r === regra ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>{nome}</Link>
      ))}
    </nav>
  );
  if (regra === "ritmo") {
    const verR: VerRitmo = sp.ver && sp.ver in VER_RITMO ? (sp.ver as VerRitmo) : "atrasado";
    const r = await acompanhamentoRitmo(escopo, filtro);
    if (!r) return semVendas;
    return (
      <div className="space-y-4 sm:space-y-5">
        <AbasProdutos atual="acompanhamento" sp={sp} />
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Acompanhamento</h1>
          <p className="text-sm text-slate-600">Cada cliente × produto no seu ritmo: todo mês, a cada 2 ou 3 meses, sazonal. Situação em <b>{rotuloMes(deIdx(r.ref).ano, deIdx(r.ref).mes)}</b>{r.cliente && <> · cliente <b>{nomeCliente(r.cliente)}</b></>}.</p>
        </div>
        {trocaRegra}
        <Filtros per={r.per} sp={sp} clientes={r.clientes} vendedores={r.vendedores} acao="/produtos/acompanhamento" busca={false}
          manter={{ regra, ver: verR }} />
        <VistaRitmo d={r} sp={sp} ver={verR} podeEditar={pode(usuario, "cliente.editar")} />
      </div>
    );
  }
  const seq = SEQS.includes(Number(sp.seq)) ? Number(sp.seq) : 3;
  const ver: Ver = sp.ver && sp.ver in VER ? (sp.ver as Ver) : "parou";
  const d = await acompanhamento(escopo, filtro, seq);
  if (!d) return semVendas;
  const { per } = d;
  const hoje = hojeBR();
  const mesAtual = idxMes(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1);
  const parados = d.lista.filter((l) => l.voltou === null);
  const voltaram = d.lista.filter((l) => l.voltou !== null);
  const mostrar = ver === "parou" ? parados : ver === "voltou" ? voltaram : d.lista;
  const emRisco = parados.reduce((s, l) => s + l.mediaValor, 0);
  const clientesParados = new Set(parados.map((l) => l.clienteId)).size;
  // Agrupa por empresa: quem deixou de comprar mais R$ por mês vem primeiro
  const porCliente = new Map<string, { clienteId: string; cliente: string; vendedor: string | null; itens: typeof mostrar }>();
  for (const l of mostrar) {
    const g = porCliente.get(l.clienteId) ?? { clienteId: l.clienteId, cliente: l.cliente, vendedor: l.vendedor, itens: [] };
    g.itens.push(l); porCliente.set(l.clienteId, g);
  }
  const soma = (g: { itens: typeof mostrar }) => g.itens.reduce((s, l) => s + (l.voltou === null ? l.mediaValor : 0), 0);
  const grupos = [...porCliente.values()].sort((a, b) => soma(b) - soma(a) || b.itens.length - a.itens.length);
  const periodoTxt = per.de === per.ate ? rot(per.de) : `${rot(per.de)} a ${rot(per.ate)}`;
  const link = (extra: Record<string, string>) => `/produtos/acompanhamento${qs(sp, { regra, seq: String(seq), ver, ...extra })}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      <AbasProdutos atual="acompanhamento" sp={sp} />
      <div>
        <h1 className="text-xl font-extrabold sm:text-[28px]">Acompanhamento</h1>
        <p className="text-sm text-slate-600">Clientes que compravam um produto todo mês e deixaram de comprar em algum mês de <b>{periodoTxt}</b>{d.cliente && <> · cliente <b>{nomeCliente(d.cliente)}</b></>}.</p>
      </div>
      {trocaRegra}

      <Filtros per={per} sp={sp} clientes={d.clientes} vendedores={d.vendedores} acao="/produtos/acompanhamento" busca={false}
        manter={{ regra, seq: String(seq), ver }} />

      <section className="card space-y-3">
        <p className="text-sm">
          <b className="font-display text-2xl font-extrabold text-red-600">{parados.length}</b>{" "}
          {parados.length === 1 ? "compra recorrente parou" : "compras recorrentes pararam"} em {plural(clientesParados, "cliente", "clientes")}
          {emRisco > 0 && <> · <b {...dica("Soma das médias mensais dos produtos que pararam (média dos meses seguidos de compra antes da falta).")}>{brl(emRisco)}</b>/mês que deixou de entrar</>}.
          {voltaram.length > 0 && <span className="text-slate-500"> Outras {voltaram.length} falharam um mês e voltaram.</span>}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500">Comprava pelo menos</span>
          {SEQS.map((n) => (
            <Link key={n} href={link({ seq: String(n) })} scroll={false}
              className={`rounded-full border px-2.5 py-1 font-semibold ${n === seq ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600"}`}>{n} meses</Link>
          ))}
          <span className="text-slate-500">seguidos</span>
        </div>
        <nav className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
          {(Object.keys(VER) as Ver[]).map((v) => (
            <Link key={v} href={link({ ver: v })} scroll={false} aria-current={v === ver ? "page" : undefined}
              className={`rounded-lg px-3 py-1 text-sm font-semibold ${v === ver ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>
              {VER[v]} <span className="text-xs font-normal text-slate-400">{v === "parou" ? parados.length : v === "voltou" ? voltaram.length : d.lista.length}</span>
            </Link>
          ))}
        </nav>
      </section>

      <ul className="space-y-2">
        {grupos.map((g, gi) => {
          const parados = g.itens.filter((l) => l.voltou === null);
          const valor = (parados.length ? parados : g.itens).reduce((s, l) => s + l.mediaValor, 0);
          return (
            <li key={g.clienteId} className="card overflow-hidden p-0">
              <details open={gi < 3 || grupos.length === 1} className="group">
                <summary className={`flex cursor-pointer list-none items-start [&::-webkit-details-marker]:hidden justify-between gap-2 border-l-4 px-3 py-3 sm:px-4 ${parados.length ? "border-l-red-500" : "border-l-amber-400"}`}>
                  <div className="min-w-0">
                    <div className="truncate font-bold">{g.cliente}</div>
                    <div className="text-xs text-slate-500">
                      {plural(g.itens.length, "produto", "produtos")}
                      {parados.length > 0 && parados.length < g.itens.length && <> · {parados.length} parados</>}
                      {g.vendedor && <> · {g.vendedor}</>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-start gap-2 text-right">
                    <div>
                      <div className={`font-display font-extrabold tabular-nums ${parados.length ? "text-red-600" : "text-amber-700"}`}><span {...dica("Soma das médias mensais dos produtos parados deste cliente (se nenhum está parado, dos que falharam e voltaram).")}>{brl(valor)}</span></div>
                      <div className="text-[11px] text-slate-500">{parados.length ? "por mês parado" : "média/mês"}</div>
                    </div>
                    <span aria-hidden className="mt-1 text-slate-400 transition group-open:rotate-180">▾</span>
                  </div>
                </summary>
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {g.itens.map((l) => {
                    const emAndamento = l.voltou === null && l.mes === mesAtual;
                    return (
                      <li key={l.produtoId} className="space-y-2 px-3 py-3 sm:px-4">
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/produtos/${l.produtoId}${qs(sp, { cliente: l.clienteId })}`} className="min-w-0 truncate text-sm font-semibold text-blue-700 hover:underline">
                            {l.codigoProduto && !l.produto.includes(l.codigoProduto) && <span className="text-slate-400">{l.codigoProduto} </span>}{l.produto}
                          </Link>
                          <div className="shrink-0 text-right">
                            <div className="text-sm font-bold tabular-nums"><span {...dica("Média mensal que o cliente comprava deste produto nos meses seguidos antes da falta (até os 12 últimos).")}>{brl(l.mediaValor)}</span></div>
                            <div className="text-[11px] text-slate-500">{num(l.mediaQtd, l.mediaQtd < 10 ? 1 : 0)} qtd/mês</div>
                          </div>
                        </div>

                        {/* Faixa dos últimos 12 meses com dados: azul = comprou, vermelho = falta */}
                        <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${l.faixa.length}, minmax(0, 1fr))` }} aria-label="Compras mês a mês">
                          {l.faixa.map((f) => {
                            const falta = f.valor === null && f.disponivel && f.mes >= l.mes && (l.voltou === null || f.mes < l.voltou);
                            const cor = f.valor !== null ? "bg-blue-600" : falta ? "bg-red-100 ring-1 ring-inset ring-red-500" : "bg-slate-100";
                            return (
                              <div key={f.mes} title={`${rot(f.mes)}: ${f.valor !== null ? brl(f.valor) : "sem compra"}`}>
                                <div className={`h-3.5 rounded-sm ${cor}`} />
                                <div className={`mt-0.5 text-center text-[9px] ${f.mes === l.mes ? "font-bold text-red-600" : "text-slate-400"}`}>{NOME_MES[deIdx(f.mes).mes]}</div>
                              </div>
                            );
                          })}
                        </div>

                        <p className="text-xs text-slate-600">
                          Comprou <b>{l.sequencia} meses seguidos</b> até {rot(l.ultimaCompra)}.{" "}
                          {l.voltou === null
                            ? <span className="font-semibold text-red-600">Sem compra desde {rot(l.mes)}{l.semCompra > 1 && <> ({l.semCompra} meses)</>}{emAndamento && " · mês em andamento"}.</span>
                            : <span className="font-semibold text-amber-700">Falhou {l.semCompra === 1 ? rot(l.mes) : `${l.semCompra} meses`} e voltou em {rot(l.voltou)}.</span>}
                          {" "}<span className={l.compraOutros ? "text-orange-700" : "text-slate-500"}>
                            {l.compraOutros ? `Comprou outros produtos em ${rot(l.mes)}.` : `Não comprou nada em ${rot(l.mes)}.`}
                          </span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </details>
            </li>
          );
        })}
        {grupos.length === 0 && (
          <li className="card text-sm text-slate-500">
            {ver === "voltou" ? "Nenhuma falha com retorno no período." : `Nenhum cliente deixou de comprar um produto que comprava há ${seq} meses seguidos neste período.`}
          </li>
        )}
      </ul>
      <p className="text-xs text-slate-500">
        Conta como recorrente quem comprou o produto em todos os {seq} meses anteriores à falta. Meses sem relatório importado são pulados: não contam como compra nem como falta.
        “Comprou outros produtos” indica que o cliente seguiu comprando, mas não este item: vale perguntar se trocou de fornecedor.
      </p>
    </div>
  );
}
