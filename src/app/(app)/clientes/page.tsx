import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { rotuloMes } from "@/lib/vendas";
import { salvarVendedores } from "./actions";
import { AbasClientes } from "./abas";
import { BuscaAoVivo } from "@/components/busca-ao-vivo";
import { FiltroSemVendedor } from "./filtro-sem-vendedor";
import Link from "next/link";
import { nomeCliente } from "@/lib/nome-curto";
import { normalizarNome } from "@/lib/importacao/texto";
import { dica, EXPLICA } from "@/lib/explicacoes";
import { crescimentoPorCliente, doze as dozeCompletos, textoAnterior, textoPeriodo } from "@/lib/clientes-abc";
import { SetaCrescimento } from "@/components/seta-crescimento";

export default async function Clientes({ searchParams }: { searchParams: Promise<{ q?: string; sem?: string; ok?: string }> }) {
  const { escopo, permissoes } = await exigir("cliente.ver");
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const semVendedor = sp.sem === "1";
  const podeAlocar = permissoes.has("carteira.transferir");
  const hoje = new Date();
  const doze = { ano: hoje.getUTCFullYear() - 1, mes: hoje.getUTCMonth() + 1 };
  const verValor = permissoes.has("faturamento.ver");
  const perCresc = dozeCompletos(hoje);

  const { clientes, totalSem, semNomeCurto, cresc } = await comEscopo(escopo, async (tx) => {
    const filtro = q
      ? { OR: [{ razaoSocial: { contains: q, mode: "insensitive" as const } }, { nomeCurto: { contains: q, mode: "insensitive" as const } }, { codigo: { contains: q } }, { cnpj: { contains: q.replace(/\D/g, "") || q } }] }
      : {};
    const lista = await tx.cliente.findMany({
      where: { ...filtro, ...(semVendedor ? { vendedorId: null } : {}) },
      include: { vendedor: { select: { nome: true } } },
      orderBy: { razaoSocial: "asc" },
      take: 1000,
    });
    // Vendas dos últimos 12 meses (relatório de vendas por produto)
    const vendas = await tx.vendaMensal.groupBy({
      by: ["clienteId", "ano", "mes"], _sum: { valor: true },
      where: { clienteId: { in: lista.map((c) => c.id) }, OR: [{ ano: { gt: doze.ano } }, { ano: doze.ano, mes: { gt: doze.mes } }] },
    });
    const soma = new Map<string, { total: number; ultimo: { ano: number; mes: number } | null }>();
    for (const v of vendas) {
      const s = soma.get(v.clienteId) ?? { total: 0, ultimo: null };
      s.total += Number(v._sum.valor ?? 0);
      if (!s.ultimo || v.ano * 12 + v.mes > s.ultimo.ano * 12 + s.ultimo.mes) s.ultimo = { ano: v.ano, mes: v.mes };
      soma.set(v.clienteId, s);
    }
    const totalSem = await tx.cliente.count({ where: { vendedorId: null } });
    const semNomeCurto = podeAlocar ? await tx.cliente.count({ where: { nomeCurto: null } }) : 0;
    // Crescimento: 12 meses completos x 12 anteriores (grupo somado)
    const cresc = verValor ? await crescimentoPorCliente(tx, perCresc) : null;
    return {
      cresc,
      clientes: lista.map((c) => ({ ...c, vendas12m: soma.get(c.id)?.total ?? 0, ultimoMes: soma.get(c.id)?.ultimo ?? null }))
        .sort((a, b) => b.vendas12m - a.vendas12m || nomeCliente(a).localeCompare(nomeCliente(b))),
      totalSem, semNomeCurto,
    };
  });
  const vendedores = podeAlocar
    ? await comEscopo(ESCOPO_SISTEMA, (tx) => tx.vendedor.findMany({ where: { tipo: "VENDEDOR", ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }))
    : [];
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(semVendedor ? { sem: "1" } : {}) }).toString();
  const V12 = `Soma das compras do cliente de ${rotuloMes(doze.mes === 12 ? doze.ano + 1 : doze.ano, doze.mes === 12 ? 1 : doze.mes + 1)} a ${rotuloMes(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1)} (12 meses, o atual até a última data base; Relatório 12, sem IPI).`;
  const [perTxt, antTxt] = [textoPeriodo(perCresc), textoAnterior(perCresc)];
  const CRESC = EXPLICA.crescCliente(perTxt, antTxt, null);
  const voltar = qs ? `/clientes?${qs}` : "/clientes";

  return (
    <div className="space-y-4">
      <AbasClientes atual="clientes" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Clientes</h1>
          <p className="text-sm text-slate-600">
            {clientes.length} cliente(s){escopo.tudo && totalSem > 0 && <> · <strong>{totalSem} sem vendedor</strong></>}. Toque no nome para ver os produtos e a evolução de preço. Os clientes novos entram sozinhos pelo relatório diário.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <BuscaAoVivo placeholder="Nome, código ou CNPJ" className="basis-full sm:basis-auto sm:w-72" />
          <FiltroSemVendedor marcado={semVendedor} />
          {podeAlocar && <Link href="/clientes/nomes" className="btn-sec whitespace-nowrap">Nomes curtos{semNomeCurto > 0 ? ` (${semNomeCurto} sem)` : ""}</Link>}
          {podeAlocar && <Link href="/clientes/grupos" className="btn-sec whitespace-nowrap">Grupos</Link>}
        </div>
      </div>
      {sp.ok !== undefined && <p className="text-sm text-emerald-700">Vendedor salvo em {sp.ok} cliente(s).</p>}

      <form action={salvarVendedores} className="space-y-3">
        <input type="hidden" name="voltar" value={voltar} />
        <div className="card overflow-x-auto">
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Código</th><th>Cliente</th><th>Prazo</th><th className="text-right"><span {...dica(V12)}>Vendas 12 meses</span></th>{cresc && <th className="text-right"><span {...dica(CRESC)}>Cresc. 12m</span></th>}<th>Última compra</th><th>Vendedor</th></tr></thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.id}>
                  <td className="hidden tabular-nums text-slate-500 sm:table-cell">{c.codigo ?? "—"}</td>
                  <td className="principal"><Link href={`/clientes/${c.id}`} className="text-blue-800 hover:underline"><span className="text-slate-400 sm:hidden">{c.codigo} </span>{nomeCliente(c)}</Link>
                    {normalizarNome(nomeCliente(c)) !== normalizarNome(c.razaoSocial) && <span className="block text-xs font-normal text-slate-400">{c.razaoSocial}</span>}
                    {c.grupo && <span className="block text-xs font-semibold text-indigo-700">Grupo {c.grupo}</span>}</td>
                  <td data-label="Prazo" className="whitespace-nowrap">{c.prazo ? `${c.prazo}${c.prazoMedio ? ` (${c.prazoMedio}d)` : ""}` : c.prazoMedio === 0 ? "à vista" : "—"}</td>
                  <td data-label="12 meses" {...dica(V12, true)} className="text-right tabular-nums whitespace-nowrap">{brl(c.vendas12m)}</td>
                  {cresc && <td data-label="Cresc." className="text-right"><SetaCrescimento c={cresc.get(c.id)?.cresc ?? null} dica={dica(EXPLICA.crescCliente(perTxt, antTxt, cresc.get(c.id)?.grupo ? c.grupo : null), true)} /></td>}
                  <td data-label="Última">{c.ultimoMes ? rotuloMes(c.ultimoMes.ano, c.ultimoMes.mes) : "—"}</td>
                  <td className="cheia">
                    {podeAlocar ? (
                      <select name={`v_${c.id}`} defaultValue={c.vendedorId ?? ""} aria-label={`Vendedor de ${nomeCliente(c)}`} className={`input py-1 ${c.vendedorId ? "" : "border-amber-400"}`}>
                        <option value="">— sem vendedor —</option>
                        {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
                      </select>
                    ) : (c.vendedor?.nome ?? "—")}
                  </td>
                </tr>
              ))}
              {clientes.length === 0 && <tr><td colSpan={cresc ? 7 : 6} className="text-slate-500">Nenhum cliente encontrado.</td></tr>}
            </tbody>
          </table>
        </div>
        {podeAlocar && clientes.length > 0 && (
          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] flex justify-end lg:bottom-3"><button className="btn w-full shadow-lg sm:w-auto">Salvar vendedores</button></div>
        )}
      </form>
    </div>
  );
}
