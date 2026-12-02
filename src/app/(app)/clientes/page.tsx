import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { rotuloMes } from "@/lib/vendas";
import { salvarVendedores } from "./actions";
import { AbasClientes } from "./abas";

export default async function Clientes({ searchParams }: { searchParams: Promise<{ q?: string; sem?: string; ok?: string }> }) {
  const { escopo, permissoes } = await exigir("cliente.ver");
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const semVendedor = sp.sem === "1";
  const podeAlocar = permissoes.has("carteira.transferir");
  const hoje = new Date();
  const doze = { ano: hoje.getUTCFullYear() - 1, mes: hoje.getUTCMonth() + 1 };

  const { clientes, totalSem } = await comEscopo(escopo, async (tx) => {
    const filtro = q
      ? { OR: [{ razaoSocial: { contains: q, mode: "insensitive" as const } }, { codigo: { contains: q } }, { cnpj: { contains: q.replace(/\D/g, "") || q } }] }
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
    return {
      clientes: lista.map((c) => ({ ...c, vendas12m: soma.get(c.id)?.total ?? 0, ultimoMes: soma.get(c.id)?.ultimo ?? null }))
        .sort((a, b) => b.vendas12m - a.vendas12m || a.razaoSocial.localeCompare(b.razaoSocial)),
      totalSem,
    };
  });
  const vendedores = podeAlocar
    ? await comEscopo(ESCOPO_SISTEMA, (tx) => tx.vendedor.findMany({ where: { tipo: "VENDEDOR", ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true } }))
    : [];
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(semVendedor ? { sem: "1" } : {}) }).toString();
  const voltar = qs ? `/clientes?${qs}` : "/clientes";

  return (
    <div className="space-y-4">
      <AbasClientes atual="clientes" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Clientes</h1>
          <p className="text-sm text-slate-600">
            {clientes.length} cliente(s){escopo.tudo && totalSem > 0 && <> · <strong>{totalSem} sem vendedor</strong></>}. Os clientes novos entram sozinhos pelo relatório diário.
          </p>
        </div>
        <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <input name="q" defaultValue={q} placeholder="Nome, código ou CNPJ" className="input basis-full sm:basis-auto sm:w-64" />
          <label className="flex flex-1 items-center gap-1 text-sm sm:flex-none"><input type="checkbox" name="sem" value="1" defaultChecked={semVendedor} /> só sem vendedor</label>
          <button className="btn-sec">Buscar</button>
        </form>
      </div>
      {sp.ok !== undefined && <p className="text-sm text-emerald-700">Vendedor salvo em {sp.ok} cliente(s).</p>}

      <form action={salvarVendedores} className="space-y-3">
        <input type="hidden" name="voltar" value={voltar} />
        <div className="card overflow-x-auto">
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Código</th><th>Cliente</th><th>Prazo</th><th className="text-right">Vendas 12 meses</th><th>Última compra</th><th>Vendedor</th></tr></thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.id}>
                  <td className="hidden tabular-nums text-slate-500 sm:table-cell">{c.codigo ?? "—"}</td>
                  <td className="principal"><span className="text-slate-400 sm:hidden">{c.codigo} </span>{c.razaoSocial}</td>
                  <td data-label="Prazo" className="whitespace-nowrap">{c.prazo ? `${c.prazo}${c.prazoMedio ? ` (${c.prazoMedio}d)` : ""}` : c.prazoMedio === 0 ? "à vista" : "—"}</td>
                  <td data-label="12 meses" className="text-right tabular-nums whitespace-nowrap">{brl(c.vendas12m)}</td>
                  <td data-label="Última">{c.ultimoMes ? rotuloMes(c.ultimoMes.ano, c.ultimoMes.mes) : "—"}</td>
                  <td className="cheia">
                    {podeAlocar ? (
                      <select name={`v_${c.id}`} defaultValue={c.vendedorId ?? ""} aria-label={`Vendedor de ${c.razaoSocial}`} className={`input py-1 ${c.vendedorId ? "" : "border-amber-400"}`}>
                        <option value="">— sem vendedor —</option>
                        {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
                      </select>
                    ) : (c.vendedor?.nome ?? "—")}
                  </td>
                </tr>
              ))}
              {clientes.length === 0 && <tr><td colSpan={6} className="text-slate-500">Nenhum cliente encontrado.</td></tr>}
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
