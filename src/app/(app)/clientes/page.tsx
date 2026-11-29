import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";

export default async function Clientes({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { escopo } = await exigir("cliente.ver");
  const q = (await searchParams).q?.trim() ?? "";
  const doze = new Date(Date.now() - 365 * 86_400_000);

  const clientes = await comEscopo(escopo, async (tx) => {
    const lista = await tx.cliente.findMany({
      where: q ? { OR: [{ razaoSocial: { contains: q, mode: "insensitive" } }, { cnpj: { contains: q.replace(/\D/g, "") || q } }] } : {},
      include: { vendedor: { select: { nome: true } } },
      orderBy: { razaoSocial: "asc" },
      take: 200,
    });
    const fat = await tx.notaFiscal.groupBy({
      by: ["clienteId"], _sum: { valorTotal: true }, _max: { dataEmissao: true },
      where: { clienteId: { in: lista.map((c) => c.id) }, dataEmissao: { gte: doze } },
    });
    const m = new Map(fat.map((f) => [f.clienteId, f]));
    return lista.map((c) => ({ ...c, fat12m: Number(m.get(c.id)?._sum.valorTotal ?? 0), ultima: m.get(c.id)?._max.dataEmissao ?? null }));
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Clientes</h1>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="Nome ou CNPJ" className="input" />
          <button className="btn-sec">Buscar</button>
        </form>
      </div>
      <div className="card overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Cliente</th><th>CNPJ</th><th>Cidade/UF</th><th>Vendedor</th><th className="text-right">Faturado 12 meses</th><th>Última compra</th></tr></thead>
          <tbody>
            {clientes.map((c) => (
              <tr key={c.id}>
                <td>{c.razaoSocial}</td>
                <td className="tabular-nums">{c.cnpj ?? "—"}</td>
                <td>{[c.cidade, c.uf].filter(Boolean).join("/") || "—"}</td>
                <td>{c.vendedor?.nome ?? "—"}</td>
                <td className="text-right tabular-nums">{brl(c.fat12m)}</td>
                <td>{c.ultima ? c.ultima.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—"}</td>
              </tr>
            ))}
            {clientes.length === 0 && <tr><td colSpan={6} className="text-slate-500">Nenhum cliente encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
