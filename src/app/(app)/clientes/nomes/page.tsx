import Link from "next/link";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { normalizarNome } from "@/lib/importacao/texto";
import { sugerirNomesCurtos } from "@/lib/nome-curto";
import { BuscaAoVivo } from "@/components/busca-ao-vivo";
import { AbasClientes } from "../abas";
import { salvarNomesCurtos } from "./acoes";

/** Revisão dos nomes curtos: sugestão automática, editável, sem repetir. */
export default async function NomesCurtos({ searchParams }: { searchParams: Promise<{ q?: string; ver?: string; ok?: string; rep?: string }> }) {
  await exigir("carteira.transferir");
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const todos = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.cliente.findMany({
    select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, cidade: true }, orderBy: { razaoSocial: "asc" },
  }));
  const semNome = todos.filter((c) => !c.nomeCurto);
  const ver = sp.ver === "todos" || (sp.ver !== "sem" && semNome.length === 0) ? "todos" : "sem";
  const sugestoes = sugerirNomesCurtos(semNome, todos.filter((c) => c.nomeCurto).map((c) => c.nomeCurto!));
  const alvo = normalizarNome(q);
  const linhas = (ver === "sem" ? semNome : todos)
    .filter((c) => !alvo || normalizarNome(`${c.razaoSocial} ${c.nomeCurto ?? ""} ${c.codigo ?? ""}`).includes(alvo))
    .slice(0, 1500);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ver }).toString();
  const aba = (v: string, nome: string) => (
    <Link href={`/clientes/nomes?ver=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`} aria-current={ver === v ? "page" : undefined}
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${ver === v ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{nome}</Link>
  );
  const repetidos = sp.rep ? sp.rep.split("|") : [];

  return (
    <div className="space-y-4">
      <AbasClientes atual="clientes" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Nomes curtos</h1>
          <p className="max-w-2xl text-sm text-slate-600">
            O nome curto aparece nas telas e no Telegram no lugar da razão social. A razão social completa continua guardada e
            é ela que casa o Relatório 12 e os Pedidos em aberto, então importar não muda nada. Deixe o campo vazio para mostrar o nome completo.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <BuscaAoVivo placeholder="Nome ou código" className="basis-full sm:basis-auto sm:w-72" />
          <nav className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
            {aba("sem", `Sem nome curto (${semNome.length})`)}
            {aba("todos", `Todos (${todos.length})`)}
          </nav>
        </div>
      </div>
      {sp.ok !== undefined && <p className="text-sm text-emerald-700">Nome curto salvo em {sp.ok} cliente(s).</p>}
      {repetidos.length > 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          Não salvei por já existir em outro cliente: <b>{repetidos.join(", ")}</b>. Escolha outro nome para esses.
        </p>
      )}
      {ver === "sem" && linhas.length > 0 && (
        <p className="text-sm text-slate-600">Os campos já vêm com uma sugestão. Corrija o que quiser e salve; só os clientes desta lista são alterados.</p>
      )}

      <form action={salvarNomesCurtos} className="space-y-3">
        <input type="hidden" name="voltar" value={`/clientes/nomes?${qs}`} />
        <div className="card overflow-x-auto">
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Código</th><th>Razão social (relatórios)</th><th>Nome curto (telas)</th></tr></thead>
            <tbody>
              {linhas.map((c) => {
                const sugestao = c.nomeCurto ? null : sugestoes.get(c.id) ?? "";
                return (
                  <tr key={c.id}>
                    <td className="hidden tabular-nums text-slate-500 sm:table-cell">{c.codigo ?? "—"}</td>
                    <td className="principal"><span className="text-slate-400 sm:hidden">{c.codigo} </span>{c.razaoSocial}</td>
                    <td className="cheia">
                      <div className="flex items-center gap-2">
                        <input name={`n_${c.id}`} defaultValue={c.nomeCurto ?? sugestao ?? ""} maxLength={60}
                          aria-label={`Nome curto de ${c.razaoSocial}`} placeholder="nome completo"
                          className={`input w-full py-1 sm:w-56 ${sugestao !== null ? "border-amber-400" : ""}`} />
                        {sugestao !== null && <span className="text-xs font-semibold text-amber-700">sugestão</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {linhas.length === 0 && <tr><td colSpan={3} className="text-slate-500">{ver === "sem" ? "Todos os clientes já têm nome curto." : "Nenhum cliente encontrado."}</td></tr>}
            </tbody>
          </table>
        </div>
        {linhas.length > 0 && (
          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] flex justify-end lg:bottom-3"><button className="btn w-full shadow-lg sm:w-auto">Salvar nomes</button></div>
        )}
      </form>
    </div>
  );
}
