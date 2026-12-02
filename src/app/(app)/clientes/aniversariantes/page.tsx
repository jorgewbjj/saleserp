import Link from "next/link";
import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { hojeBR } from "@/lib/datas";
import { AbasClientes } from "../abas";
import { excluirAniversariante, salvarAniversariante } from "./acoes";
import { BotaoExcluir } from "./botao-excluir";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const dd = (n: number) => String(n).padStart(2, "0");

export default async function Aniversariantes({ searchParams }: { searchParams: Promise<{ editar?: string; ok?: string; erro?: string; q?: string }> }) {
  const { escopo, permissoes } = await exigir("cliente.ver");
  const sp = await searchParams;
  const pode = permissoes.has("cliente.editar");
  const q = sp.q?.trim().toLowerCase() ?? "";
  const hoje = hojeBR();
  const mmHoje = hoje.getUTCMonth() + 1, ddHoje = hoje.getUTCDate();

  const { contatos, clientes } = await comEscopo(escopo, async (tx) => ({
    contatos: await tx.contato.findMany({
      where: { aniversario: { not: null }, cliente: { id: { not: "" } } }, // join aplica o RLS do cliente
      select: { id: true, nome: true, cargo: true, aniversario: true, clienteId: true, cliente: { select: { razaoSocial: true } } },
    }),
    clientes: await tx.cliente.findMany({ select: { id: true, razaoSocial: true }, orderBy: { razaoSocial: "asc" }, take: 3000 }),
  }));

  const lista = contatos
    .map((c) => ({ ...c, mes: c.aniversario!.getUTCMonth() + 1, dia: c.aniversario!.getUTCDate(), empresa: c.cliente.razaoSocial }))
    .filter((c) => !q || c.nome.toLowerCase().includes(q) || c.empresa.toLowerCase().includes(q));
  // Ordena a partir de hoje: os próximos aniversários primeiro
  const distancia = (m: number, d: number) => ((m - mmHoje) * 31 + (d - ddHoje) + 12 * 31) % (12 * 31);
  lista.sort((a, b) => distancia(a.mes, a.dia) - distancia(b.mes, b.dia) || a.nome.localeCompare(b.nome));
  const ordemMeses = [...new Set(lista.map((c) => c.mes))];
  const editando = sp.editar ? contatos.find((c) => c.id === sp.editar) : undefined;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <AbasClientes atual="aniversariantes" />
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Aniversariantes</h1>
          <p className="text-sm text-slate-600">{contatos.length} cadastrado(s). No dia do aniversário, o nome aparece no topo da Programação.</p>
        </div>
      </div>

      {sp.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.erro}</p>}

      {pode && (
        <details className="card group" open={!!editando || !!sp.erro || contatos.length === 0} key={editando?.id ?? "novo"}>
        <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
          {editando ? `Editar ${editando.nome}` : "+ Novo aniversariante"}
          <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
        </summary>
        <form action={salvarAniversariante} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_auto_1.6fr_auto] lg:items-end">
          {editando && <input type="hidden" name="id" value={editando.id} />}
          <label className="text-xs font-medium text-slate-600">Nome
            <input name="nome" required maxLength={120} defaultValue={editando?.nome} placeholder="Ex.: Daniel" className="input mt-1" />
          </label>
          <label className="text-xs font-medium text-slate-600">Cargo <span className="font-normal text-slate-400">(opcional)</span>
            <input name="cargo" maxLength={80} defaultValue={editando?.cargo ?? ""} placeholder="Ex.: Diretor" className="input mt-1" />
          </label>
          <fieldset className="text-xs font-medium text-slate-600">
            <legend>Aniversário</legend>
            <div className="mt-1 flex gap-2">
              <select name="dia" required defaultValue={editando ? editando.aniversario!.getUTCDate() : ""} className="input w-20" aria-label="Dia">
                <option value="" disabled>Dia</option>
                {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{dd(i + 1)}</option>)}
              </select>
              <select name="mes" required defaultValue={editando ? editando.aniversario!.getUTCMonth() + 1 : ""} className="input w-36" aria-label="Mês">
                <option value="" disabled>Mês</option>
                {MESES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
              </select>
            </div>
          </fieldset>
          <label className="text-xs font-medium text-slate-600">Empresa
            <select name="clienteId" required defaultValue={editando?.clienteId ?? ""} className="input mt-1">
              <option value="" disabled>Escolha a empresa…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.razaoSocial}</option>)}
            </select>
          </label>
          <div className="flex gap-2">
            <button className="btn flex-1 sm:flex-none">{editando ? "Salvar" : "Cadastrar"}</button>
            {editando && <Link href="/clientes/aniversariantes" className="btn-sec">Cancelar</Link>}
          </div>
        </form>
        </details>
      )}

      <form className="flex gap-2">
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Buscar por nome ou empresa" className="input" />
        <button className="btn-sec">Buscar</button>
      </form>

      {ordemMeses.map((m) => (
        <section key={m} className="card overflow-hidden p-0">
          <h2 className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-extrabold uppercase tracking-wide text-slate-700 sm:px-4">{MESES[m - 1]}</h2>
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup><col className="w-16" /><col />{pode && <col className="w-24" />}</colgroup>
            <tbody>
              {lista.filter((c) => c.mes === m).map((c) => {
                const ehHoje = c.mes === mmHoje && c.dia === ddHoje;
                return (
                  <tr key={c.id} className={`border-b border-slate-100 last:border-0 ${ehHoje ? "bg-blue-50" : ""}`}>
                    <td className={`px-3 py-2 tabular-nums sm:px-4 ${ehHoje ? "font-bold text-blue-700" : "text-slate-600"}`}>{dd(c.dia)}/{dd(c.mes)}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold">{c.nome}</span>
                        {ehHoje && <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">hoje</span>}
                        {c.cargo && <span className="truncate text-xs text-slate-500">{c.cargo}</span>}
                      </div>
                      <div className="truncate text-xs font-semibold uppercase text-slate-500">{c.empresa}</div>
                    </td>
                    {pode && (
                      <td className="whitespace-nowrap px-2 py-2 text-right">
                        <Link href={`/clientes/aniversariantes?editar=${c.id}`} className="mr-2 text-xs font-medium text-blue-600">editar</Link>
                        <BotaoExcluir id={c.id} nome={c.nome} acao={excluirAniversariante} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {lista.length === 0 && <p className="card text-sm text-slate-500">{q ? "Ninguém encontrado." : "Nenhum aniversariante cadastrado ainda."}</p>}
    </div>
  );
}
