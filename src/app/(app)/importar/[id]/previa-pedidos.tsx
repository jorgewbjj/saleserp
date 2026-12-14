import { brl } from "@/lib/indicadores";
import type { RelatorioPedidos } from "@/lib/importacao/pedidos-abertos";
import type { AcaoPedido, ComparacaoPedidos } from "@/lib/importacao/servico-pedidos";
import { confirmarImportacao, descartarImportacao } from "../actions";

const ACAO: Record<AcaoPedido, [string, string]> = {
  novo: ["Entra no programado", "text-emerald-700"],
  alterado: ["Já gravado: atualiza data/valor", "text-sky-700"],
  igual: ["Já gravado, igual: nada muda", "text-slate-500"],
  baixado: ["Baixado: ficou fora (regra antiga)", "text-slate-500"],
};
const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export function PreviaPedidos({ id, arquivo, status, rel }: {
  id: string; arquivo: string; status: string; rel: RelatorioPedidos & { paginas: number; comparacao: ComparacaoPedidos };
}) {
  const comp = rel.comparacao;
  const acao = new Map(comp.acoes.map((a) => [a.numero, a]));
  const abertos = rel.pedidos;
  const programado = abertos.reduce((s, p) => s + p.valor, 0);
  const baixados = rel.pedidos.filter((p) => p.baixado);
  const confere = rel.avisos.length === 0;
  return (
    <div className="space-y-4">
      <h1 className="break-all text-xl font-extrabold sm:text-[28px]">Prévia: {arquivo}</h1>
      <p className="text-sm text-slate-600">
        Pedidos em aberto de {dataBR(rel.periodoInicio)} a {dataBR(rel.periodoFim)} · base {dataBR(rel.base)} ·
        representante {rel.representante ?? "—"} · {rel.paginas} página(s) · {rel.pedidos.length} pedidos
      </p>
      {rel.pedidos.length === 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Este relatório não tem nenhum pedido em aberto</b> (Total Geral R$ 0,00). Ao gravar, o programado do período fica vazio:
          os pedidos que estavam gravados saem do programado (contam como faturados), como em qualquer reimportação.
        </div>
      )}
      <p className={`text-sm font-medium ${confere ? "text-emerald-700" : "text-amber-700"}`}>
        {confere ? "A soma dos itens confere com os totais por cliente e o Total Geral do relatório." : `${rel.avisos.length} aviso(s) na conferência das somas.`}
      </p>
      {!confere && <ul className="list-disc pl-5 text-sm text-amber-800">{rel.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card"><p className="text-xs text-slate-500">Programado (sem IPI)</p><p className="text-xl font-bold tabular-nums">{brl(programado)}</p><p className="text-xs text-slate-500">{abertos.length} pedidos</p></div>
        <div className="card"><p className="text-xs text-slate-500">Desses, com status baixado</p><p className="text-xl font-bold tabular-nums">{brl(baixados.reduce((s, p) => s + p.valor, 0))}</p><p className="text-xs text-slate-500">{baixados.length} pedidos</p></div>
        <div className="card"><p className="text-xs text-slate-500">Total do relatório</p><p className="text-xl font-bold tabular-nums">{brl(rel.totalGeral?.valor ?? programado)}</p><p className="text-xs text-slate-500">com IPI {brl(rel.totalGeral?.total ?? 0)}</p></div>
      </div>
      {comp.duplicado && (
        <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm">
          <b>Nada mudou em relação ao programado gravado.</b> Este relatório foi descartado automaticamente.
        </div>
      )}
      {status === "PREVIA" ? (
        <div className="flex gap-2">
          <form action={confirmarImportacao}><input type="hidden" name="id" value={id} /><button className="btn">Confirmar e gravar</button></form>
          <form action={descartarImportacao}><input type="hidden" name="id" value={id} /><button className="btn-sec">Descartar</button></form>
        </div>
      ) : (
        <p className="text-sm font-medium">Status: {status === "CONFIRMADA" ? "gravada" : "descartada"}.</p>
      )}
      {(comp.saem.length > 0 || comp.manuais.length > 0) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 space-y-1">
          {comp.saem.length > 0 && (
            <p><b>{comp.saem.length} pedido(s) gravado(s) não estão mais em aberto</b> e saem do programado (contam como faturados):{" "}
              {comp.saem.map((s) => `${s.cliente} ${dataBR(s.data)} ${brl(s.valor)}`).join("; ")}.</p>
          )}
          {comp.manuais.length > 0 && (
            <p><b>{comp.manuais.length} programado(s) lançado(s) à mão</b> neste período serão substituídos pelo relatório:{" "}
              {comp.manuais.map((s) => `${s.cliente} ${dataBR(s.data)} ${brl(s.valor)}`).join("; ")}.</p>
          )}
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="tabela tabela-cards text-sm">
          <thead><tr><th>Data fat.</th><th>Pedido</th><th>Cliente</th><th className="text-right">Valor</th><th className="text-right">Com IPI</th><th>Status no relatório</th><th>O que acontece</th></tr></thead>
          <tbody>
            {rel.pedidos.map((p) => {
              const a = acao.get(p.numero);
              const [txt, cor] = ACAO[a?.acao ?? "novo"];
              return (
                <tr key={p.numero}>
                  <td data-label="Data" className="order-2 tabular-nums">{dataBR(p.data)}</td>
                  <td data-label="Pedido" className="order-3 tabular-nums">{p.numero}</td>
                  <td className="principal order-1">{p.cliente}<span className="block text-xs text-slate-500">{p.clienteCodigo} · {p.cidade ?? ""} · {p.itens.length} itens</span></td>
                  <td data-label="Valor" className="order-4 text-right tabular-nums">{brl(p.valor)}</td>
                  <td data-label="Com IPI" className="order-5 text-right tabular-nums">{brl(p.total)}</td>
                  <td data-label="Status" className="order-6 text-xs">{p.status}</td>
                  <td data-label="Ação" className={`order-7 text-xs font-medium ${cor}`}>
                    {txt}{a?.acao === "alterado" && a.antes ? ` (antes ${dataBR(a.antes.data)} ${brl(a.antes.valor)})` : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
