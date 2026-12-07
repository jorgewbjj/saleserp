import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { dadosRelatorio } from "@/lib/planejamento";
import { filtroParaQuery, lerFiltro, NOME_PRIORIDADE, NOME_STATUS, passaFiltro } from "@/lib/planejamento-filtro";
import { comEscopo } from "@/lib/db";
import { Imprimir } from "./imprimir";

export const dynamic = "force-dynamic";

const COR_STATUS: Record<string, string> = {
  A_FAZER: "bg-slate-100 text-slate-700", EM_ANDAMENTO: "bg-blue-100 text-blue-800", CONCLUIDA: "bg-green-100 text-green-800",
  PAUSADA: "bg-amber-100 text-amber-800", CANCELADA: "bg-rose-100 text-rose-700",
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dataBR = (s: string) => s.split("-").reverse().join("/");

/** Relatório das estratégias para imprimir ou salvar em PDF (mesmos filtros da tela). */
export default async function RelatorioPlanejamento({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { escopo, usuario } = await exigir("cliente.ver");
  const sp = await searchParams;
  const ano = Number(sp.ano) || new Date().getFullYear();
  const f = lerFiltro(sp);
  const { linhas, nomeDe } = await dadosRelatorio(escopo, ano, (l) => passaFiltro(l, f));
  const equipe = await comEscopo(escopo, (tx) => tx.vendedor.findMany({ select: { id: true, nome: true } }));
  const nome = (id: string) => equipe.find((e) => e.id === id)?.nome ?? id;

  const filtros = [
    f.situacao === "abertas" ? "Em aberto" : f.situacao !== "todas" ? NOME_STATUS[f.situacao] : null,
    f.vendedor ? `Carteira: ${f.vendedor === "sem" ? "sem vendedor" : nome(f.vendedor)}` : null,
    f.resp ? `Responsável: ${f.resp === "ninguem" ? "ninguém" : nome(f.resp)}` : null,
    f.q ? `Busca: “${f.q}”` : null,
  ].filter(Boolean);
  const grupos = new Map<string, typeof linhas>();
  for (const l of linhas) grupos.set(l.cliente, [...(grupos.get(l.cliente) ?? []), l]);
  const porStatus = Object.keys(NOME_STATUS).map((k) => ({ k, n: linhas.filter((l) => l.status === k).length })).filter((x) => x.n);
  const potencial = linhas.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const hojeIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-6xl bg-white p-4 text-[13px] text-slate-900 print:max-w-none print:p-0">
      <style>{"@page { size: A4 landscape; margin: 12mm; } @media print { body { background: white !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }"}</style>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/vendas/planejamento?${filtroParaQuery(f, ano)}`} className="btn-sec px-3">← Voltar</Link>
        <Imprimir automatico={sp.auto !== "0"} />
        <span className="text-xs text-slate-500">No celular: Compartilhar → Imprimir → Salvar em Arquivos (PDF).</span>
      </div>

      <header className="mb-3 flex items-end justify-between border-b-2 border-slate-900 pb-2">
        <div>
          <h1 className="text-xl font-extrabold">Planejamento {ano} · Estratégias por cliente</h1>
          <p className="text-xs text-slate-600">{filtros.length ? `Filtros: ${filtros.join(" · ")}` : "Todas as estratégias"}</p>
        </div>
        <p className="text-right text-xs text-slate-500">Gerado em {hoje}<br />por {usuario.nome}</p>
      </header>

      <section className="mb-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded border border-slate-300 px-2 py-1"><b>{linhas.length}</b> estratégias em <b>{grupos.size}</b> clientes</span>
        {porStatus.map((s) => <span key={s.k} className={`rounded px-2 py-1 font-semibold ${COR_STATUS[s.k]}`}>{NOME_STATUS[s.k]}: {s.n}</span>)}
        {potencial > 0 && <span className="rounded border border-slate-300 px-2 py-1">Potencial: <b>{brl(potencial)}</b></span>}
      </section>

      {linhas.length === 0 && <p className="text-slate-500">Nenhuma estratégia com esses filtros.</p>}

      <table className="w-full border-collapse">
        <thead className="table-header-group">
          <tr className="bg-slate-900 text-left text-[11px] uppercase tracking-wide text-white">
            <th className="px-2 py-1.5">Estratégia</th><th className="px-2 py-1.5">Produto</th><th className="px-2 py-1.5">Situação</th>
            <th className="px-2 py-1.5">Prioridade</th><th className="px-2 py-1.5">Responsáveis</th><th className="px-2 py-1.5">Prazo</th>
            <th className="px-2 py-1.5 text-right">Potencial</th>
          </tr>
        </thead>
        {[...grupos.entries()].map(([cliente, ls], i, todos) => (
          <tbody key={cliente} className="break-inside-avoid">
            {(i === 0 || todos[i - 1][1][0].vendedor !== ls[0].vendedor) && (
              <tr className="bg-indigo-900 text-white">
                <td colSpan={7} className="px-2 py-1.5 text-sm font-extrabold">
                  {ls[0].vendedor ?? "Sem vendedor"}
                  <span className="ml-2 text-xs font-normal text-indigo-200">{linhas.filter((l) => l.vendedor === ls[0].vendedor).length} estratégias</span>
                </td>
              </tr>
            )}
            <tr className="bg-slate-100">
              <td colSpan={7} className="px-2 py-1.5 font-extrabold">
                {cliente}<span className="ml-2 text-xs font-normal text-slate-500">{ls.filter((l) => l.status === "CONCLUIDA").length}/{ls.length} concluídas</span>
              </td>
            </tr>
            {ls.map((l) => (
              <tr key={l.id} className="border-b border-slate-200 align-top">
                <td className="px-2 py-1.5">
                  <div className="font-semibold">{l.titulo || "—"}</div>
                  {l.descricao && <div className="mt-0.5 whitespace-pre-line text-[11px] text-slate-600">{l.descricao}</div>}
                </td>
                <td className="px-2 py-1.5">{l.produto ?? ""}</td>
                <td className="px-2 py-1.5"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${COR_STATUS[l.status]}`}>{NOME_STATUS[l.status]}</span></td>
                <td className="px-2 py-1.5">{NOME_PRIORIDADE[l.prioridade]}</td>
                <td className="px-2 py-1.5">{l.responsaveis.map(nomeDe).join(", ")}</td>
                <td className={`whitespace-nowrap px-2 py-1.5 ${l.prazo && l.prazo < hojeIso && l.status !== "CONCLUIDA" && l.status !== "CANCELADA" ? "font-semibold text-red-600" : ""}`}>{l.prazo ? dataBR(l.prazo) : ""}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{l.potencial !== null ? brl(l.potencial) : ""}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
