import Link from "next/link";
import { brl } from "@/lib/indicadores";
import type { RelatorioVendas } from "@/lib/importacao/vendas-produto";
import type { AcaoMes, Comparacao } from "@/lib/importacao/comparacao-vendas";

const ACAO: Record<AcaoMes, [string, string]> = {
  novo: ["Entra (mês ainda não gravado)", "text-emerald-700"],
  igual: ["Igual ao gravado: nada muda", "text-slate-500"],
  substituir: ["Diferente e maior: substitui o gravado", "text-emerald-700"],
  manter: ["Diferente e menor: mantém o gravado", "text-amber-700"],
  parcial: ["Período parcial: não grava", "text-amber-700"],
};
import { confirmarImportacao, descartarImportacao } from "../actions";

const num = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export function PreviaVendas({ id, arquivo, status, rel, clienteAberto }: {
  id: string; arquivo: string; status: string; clienteAberto: string | null; rel: RelatorioVendas & { paginas: number; comparacao?: Comparacao; resultado?: { mesesGravados: string[] } };
}) {
  const comp = rel.comparacao;
  const produtos = rel.clientes.reduce((s, c) => s + c.produtos.length, 0);
  const somaClientes = rel.meses.map((_, i) => rel.clientes.reduce((s, c) => s + (c.totalValores[i] ?? 0), 0));
  const confere = rel.avisos.length === 0;
  return (
    <div className="space-y-4">
      <h1 className="break-all text-xl font-extrabold sm:text-[28px]">Prévia: {arquivo}</h1>
      {rel.chave && (
        <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          <b>Relatório 12 à parte ({rel.filial ?? "filial"}).</b> Soma no faturado, na curva ABC e nos rankings, mas fica gravado
          separado do Relatório 12 normal: confirmar aqui não apaga nem substitui os meses do outro.
        </p>
      )}
      <p className="text-sm text-slate-600">
        {rel.titulo} de {dataBR(rel.periodoInicio)} a {dataBR(rel.periodoFim)} · base {dataBR(rel.base)} ·
        {rel.filial ? `${rel.filial} · ` : ""}representante {rel.representante ?? "—"} · dólar {num(rel.dolar, 4)} · {rel.paginas} páginas ·
        {" "}{rel.clientes.length} clientes · {produtos} linhas de produto
      </p>
      <p className={`text-sm font-medium ${confere ? "text-emerald-700" : "text-amber-700"}`}>
        {confere ? "As somas de produtos, clientes e total geral conferem com o relatório." : `${rel.avisos.length} aviso(s): veja abaixo antes de confirmar.`}
      </p>
      {comp && comp.mesmaData.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Essa data já tem relatório.</b> A data base {dataBR(rel.base)} já foi importada
          {comp.mesmaData.length > 1 ? ` ${comp.mesmaData.length} vezes; a última` : ""} em{" "}
          {new Date(comp.mesmaData[0].quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })} por {comp.mesmaData[0].por} ({comp.mesmaData[0].arquivo}).
          {status === "PREVIA" && " Comparei os dados abaixo: se gravar, só entram os meses novos ou de valor maior."}
        </div>
      )}
      {comp?.duplicado && (
        <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm">
          <b>Os dados são iguais aos que já estão gravados.</b> Este relatório foi descartado automaticamente; nada mudou.
        </div>
      )}
      {comp && (
        <div className="card overflow-x-auto">
          <h2 className="mb-2 font-bold">Comparação com o que já está gravado</h2>
          <table className="tabela tabela-cards text-sm">
            <thead><tr><th>Mês</th><th className="text-right">Gravado</th><th className="text-right">Este relatório</th><th className="text-right">Linhas diferentes</th><th>O que acontece</th></tr></thead>
            <tbody>
              {comp.meses.map((m) => (
                <tr key={m.rotulo}>
                  <td className="principal">{m.rotulo}</td>
                  <td data-label="Gravado" className="text-right tabular-nums">{m.gravado ? brl(m.gravado) : "—"}</td>
                  <td data-label="Novo" className="text-right tabular-nums">{brl(m.novo)}</td>
                  <td data-label="Linhas dif." className="text-right tabular-nums">{m.acao === "novo" ? "—" : m.linhasDiferentes}</td>
                  <td className={`cheia ${ACAO[m.acao][1]}`}>{ACAO[m.acao][0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">Regra: quando o mesmo mês vem diferente, vale o relatório de maior valor no mês, por ser o mais atualizado.</p>
        </div>
      )}
      {status === "PREVIA" ? (
        <div className="flex flex-wrap gap-2">
          <form action={confirmarImportacao}><input type="hidden" name="id" value={id} />
            <button className="btn">{comp?.mesmaData.length ? "Gravar mesmo assim" : "Confirmar e gravar"}</button></form>
          <form action={descartarImportacao}><input type="hidden" name="id" value={id} /><button className="btn-sec">Descartar</button></form>
        </div>
      ) : (
        <p className="text-sm font-medium">
          Status: {status === "CONFIRMADA" ? "gravada" : "descartada"}.
          {status === "CONFIRMADA" && rel.resultado && <> Meses gravados: {rel.resultado.mesesGravados.length ? rel.resultado.mesesGravados.join(", ") : "nenhum (tudo igual ou menor)"}.</>}
        </p>
      )}
      <p className="text-xs text-slate-500">Clientes e produtos novos são cadastrados automaticamente.</p>
      {(rel.mesesParciais ?? []).length > 0 && (
        <p className="text-sm text-amber-700">
          O período cobre só parte de {rel.mesesParciais.join(" e ")}. Esses meses não serão gravados, para não apagar valores completos.
          Para atualizá-los, gere o relatório do dia 1 ao último dia do mês.
        </p>
      )}

      <div className="card overflow-x-auto">
        <table className="tabela">
          <thead><tr><th></th>{rel.meses.map((m) => <th key={m.rotulo} className="text-right">{m.rotulo}</th>)}<th className="text-right">Total</th></tr></thead>
          <tbody>
            <tr><td>Total do relatório</td>{rel.meses.map((m, i) => <td key={m.rotulo} className="text-right tabular-nums">{brl(rel.totalGeral?.valores[i] ?? 0)}</td>)}<td className="text-right tabular-nums">{brl(rel.totalGeral?.total ?? 0)}</td></tr>
            <tr><td>Soma dos clientes lidos</td>{somaClientes.map((v, i) => <td key={i} className="text-right tabular-nums">{brl(v)}</td>)}<td className="text-right tabular-nums">{brl(somaClientes.reduce((a, b) => a + b, 0))}</td></tr>
            <tr><td>Quantidade</td>{rel.meses.map((m, i) => <td key={m.rotulo} className="text-right tabular-nums">{num(rel.totalGeral?.quantidades[i])}</td>)}<td className="text-right tabular-nums">{num(rel.totalGeral?.quantidadeTotal)}</td></tr>
          </tbody>
        </table>
      </div>

      {rel.avisos.length > 0 && (
        <div className="card text-sm text-amber-800"><ul className="list-disc pl-5">{rel.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
      )}

      {/* Lista leve por cliente; os produtos só aparecem do cliente aberto (relatórios longos têm mais de mil linhas) */}
      <div className="card p-0">
        <div className="border-b border-slate-100 px-4 py-3 text-sm text-slate-500">Toque num cliente para ver os produtos lidos.</div>
        <ul className="divide-y divide-slate-100">
        {rel.clientes.map((c) => {
          const aberto = clienteAberto === c.codigo;
          return (
          <li key={c.codigo} id={`c-${c.codigo}`}>
            <Link href={aberto ? `/importar/${id}` : `/importar/${id}?c=${c.codigo}#c-${c.codigo}`} scroll={false}
              className={`flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-slate-50 ${aberto ? "bg-blue-50" : ""}`}>
              <span className="font-medium">{c.codigo} {c.nome}</span>
              <span className="text-slate-500">{c.prazo ? `prazo ${c.prazo} (${c.prazoMedio ?? 0} dias) · ` : ""}{c.produtos.length} produtos · MLR {num(c.mlr, 2)}%</span>
              <span className="ml-auto font-semibold tabular-nums">{brl(c.total)}</span>
            </Link>
            {aberto && (
            <div className="overflow-x-auto px-2 pb-3">
              <table className="tabela text-xs">
                <thead><tr><th>Produto</th>{rel.meses.map((m) => <th key={m.rotulo} className="text-right">{m.rotulo}</th>)}<th className="text-right">Total</th><th className="text-right">Qtd</th><th className="text-right">Preço</th><th className="text-right">MLR</th><th className="text-right">Mín.</th><th className="text-right">Ideal</th><th className="text-right">Frete</th><th>Data</th></tr></thead>
                <tbody>
                  {c.produtos.map((p, k) => (
                    <tr key={k} className={p.inativo ? "text-slate-400" : ""}>
                      <td className="whitespace-nowrap">{p.produto}{p.inativo && " (inativo)"}</td>
                      {p.valores.map((v, i) => <td key={i} className="text-right tabular-nums">{num(v, 2)}</td>)}
                      <td className="text-right tabular-nums">{num(p.total, 2)}</td>
                      <td className="text-right tabular-nums">{num(p.quantidadeTotal)}</td>
                      <td className="text-right tabular-nums whitespace-nowrap">{num(p.precoAtual?.valor, 3)}{p.precoAtual?.extra ? <span className="text-slate-400"> ({num(p.precoAtual.valor - p.precoAtual.extra, 3)} + {num(p.precoAtual.extra, 3)})</span> : ""}</td>
                      <td className={`text-right tabular-nums ${p.mlr !== null && p.mlr < 0 ? "text-red-600" : ""}`}>{num(p.mlr, 2)}</td>
                      <td className="text-right tabular-nums">{num(p.precoMinimo?.valor, 2)}</td>
                      <td className="text-right tabular-nums">{num(p.precoIdeal?.valor, 2)}</td>
                      <td className="text-right tabular-nums">{num(p.frete, 2)}</td>
                      <td>{dataBR(p.dataRef)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </li>
          );
        })}
        </ul>
      </div>
    </div>
  );
}
