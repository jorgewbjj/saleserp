import type { StatusAmostra } from "@prisma/client";
import { BuscaEmpresa } from "@/components/busca-empresa";
import { compararSolicitacoes, type LinhaSolicitacao } from "@/lib/amostras-solicitacoes";
import { textoResultado, type RelatorioSolicitacoes } from "@/lib/importacao/solicitacoes-amostra";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { nomeCliente } from "@/lib/nome-curto";
import { confirmarAmostras, descartarAmostras } from "./importar";

const ROTULO: Record<StatusAmostra, string> = { ENVIADA: "Enviada", EM_TESTE: "Em teste", APROVADA: "Aprovada", REPROVADA: "Reprovada", SEM_RETORNO: "Sem retorno" };
const ACAO: Record<LinhaSolicitacao["acao"], [string, string]> = {
  nova: ["nova", "text-emerald-700"], atualiza: ["atualiza", "text-blue-700"], igual: ["já igual", "text-slate-400"], sem_cliente: ["sem cliente", "text-amber-700"],
};
const br = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "?");
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Prévia do relatório de solicitações de amostra: escolhe o cliente dos nomes não achados e mostra o que muda. */
export async function PreviaSolicitacoes({ id, arquivo, rel }: { id: string; arquivo: string; rel: RelatorioSolicitacoes }) {
  const { linhas, clientes } = await compararSolicitacoes(rel);
  const todos = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.cliente.findMany({
    select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true }, orderBy: { razaoSocial: "asc" }, take: 3000,
  }));
  const opcoes = todos.map((c) => ({ id: c.id, nome: nomeCliente(c), codigo: c.codigo, completo: c.razaoSocial }));
  const conferir = clientes.filter((c) => !c.cliente || c.como === "provavel" || c.como === "parecido");
  const n = (a: LinhaSolicitacao["acao"]) => linhas.filter((l) => l.acao === a).length;
  const somaQtd = rel.itens.reduce((s, i) => s + i.quantidade, 0);
  const bate = rel.resumo.linhas === rel.itens.length && rel.resumo.quantidade !== null && Math.abs(rel.resumo.quantidade - somaQtd) < 0.01;
  const naoReconhecidos = [...new Set(linhas.filter((l) => !l.reconhecido).map((l) => l.item.resultado))];
  const visiveis = linhas.filter((l) => l.acao !== "igual");
  const iguais = linhas.filter((l) => l.acao === "igual");

  const Linha = ({ l }: { l: LinhaSolicitacao }) => (
    <tr className="border-t border-slate-100 align-top">
      <td className="py-1.5 pr-2">
        <div className="truncate text-xs font-bold uppercase text-slate-500">{l.item.cliente} · nº {l.item.numero} · {br(l.item.data)}{l.item.solicitante && ` · ${l.item.solicitante}`}</div>
        <div className="truncate font-semibold">{l.item.produto}</div>
        {l.mudancas.length > 0 && <div className="text-xs text-blue-700">{l.mudancas.join(" · ")}</div>}
      </td>
      <td className="text-right tabular-nums">{num(l.item.quantidade)}</td>
      <td className="text-right text-xs">{ROTULO[l.status]}{l.item.resultado && <div className="text-slate-400">{textoResultado(l.item.resultado)}</div>}</td>
      <td className={`text-right text-xs font-semibold ${ACAO[l.acao][1]}`}>{ACAO[l.acao][0]}</td>
    </tr>
  );

  return (
    <section className="card space-y-3 border-blue-300 ring-1 ring-blue-200">
      <div>
        <h2 className="font-bold">Prévia do relatório de solicitações de amostra</h2>
        <p className="text-xs text-slate-500">
          {arquivo} · período {br(rel.periodoInicio)} a {br(rel.periodoFim)} · {rel.itens.length} linhas · {clientes.length} clientes
        </p>
        <p className={`mt-1 text-xs ${bate ? "text-emerald-700" : "text-amber-700"}`}>
          {bate
            ? `Conferido com o resumo do relatório: ${rel.itens.length} linhas e ${num(somaQtd)} de quantidade.`
            : `Atenção: li ${rel.itens.length} linhas e ${num(somaQtd)} de quantidade; o resumo do relatório diz ${rel.resumo.linhas ?? "?"} linhas e ${rel.resumo.quantidade !== null ? num(rel.resumo.quantidade) : "?"}.`}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">{n("nova")} novas</span>
        <span className="rounded-full bg-blue-50 px-2.5 py-1 font-semibold text-blue-800">{n("atualiza")} atualizam</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{n("igual")} já iguais</span>
        {conferir.some((c) => !c.cliente) && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">{conferir.filter((c) => !c.cliente).length} clientes novos</span>}
      </div>

      <form action={confirmarAmostras} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        {conferir.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
            <h3 className="text-sm font-bold text-amber-900">Confira os clientes</h3>
            <p className="text-xs text-amber-800">O relatório usa nomes curtos. Estes foram achados pelo nome mais parecido (ou serão cadastrados como cliente novo). Se algum estiver errado, troque; o ERP guarda e da próxima vez acha direto.</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {conferir.map((c) => (
                <div key={c.nome} className="text-xs font-medium text-slate-700">
                  {c.nome} <span className="font-normal text-slate-500">({rel.itens.filter((i) => i.cliente === c.nome).length} linhas){c.cliente ? ` → ${c.cliente.nome}` : " → cliente novo (nenhum nome parecido)"}</span>
                  <BuscaEmpresa className="mt-1" name={`cli:${c.nome}`} valor={c.cliente?.id ?? ""} opcoes={opcoes} placeholder={c.cliente ? "Digite para trocar o cliente" : "Cliente novo · digite para escolher um existente"} />
                </div>
              ))}
            </div>
          </div>
        )}
        {naoReconhecidos.length > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Resultado que não reconheci (fica como “Em teste”, com o texto no resultado): {naoReconhecidos.join(", ")}</p>
        )}

        {visiveis.length > 0 && (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup><col /><col className="w-14" /><col className="w-24" /><col className="w-20" /></colgroup>
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1">Cliente / produto</th><th className="text-right">Qtd</th><th className="text-right">Situação</th><th className="text-right">No ERP</th></tr></thead>
            <tbody>{visiveis.map((l, i) => <Linha key={i} l={l} />)}</tbody>
          </table>
        )}
        {iguais.length > 0 && (
          <details>
            <summary className="cursor-pointer text-xs text-slate-500">Ver as {iguais.length} que já estão iguais no ERP</summary>
            <table className="mt-1 w-full table-fixed border-collapse text-sm">
              <colgroup><col /><col className="w-14" /><col className="w-24" /><col className="w-20" /></colgroup>
              <tbody>{iguais.map((l, i) => <Linha key={i} l={l} />)}</tbody>
            </table>
          </details>
        )}
        <p className="text-xs text-slate-500">
          Novas entram com a data da solicitação e a cobrança do retorno 15 dias depois do envio (ou da data do resultado, se for mais recente). Amostra já registrada (mesmo nº e produto, ou mesmo cliente, produto e mês) é atualizada, sem duplicar.
          Amostra que já foi marcada como aprovada, reprovada ou sem retorno no ERP não é reaberta.
        </p>
        <button className="btn">Gravar no ERP</button>
      </form>
      <form action={descartarAmostras}><input type="hidden" name="id" value={id} /><button className="btn-sec">Descartar</button></form>
    </section>
  );
}
