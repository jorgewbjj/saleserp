import { brl } from "@/lib/indicadores";
import type { RelatorioVendas } from "@/lib/importacao/vendas-produto";
import { confirmarImportacao, descartarImportacao } from "../actions";

const num = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export function PreviaVendas({ id, arquivo, status, rel }: {
  id: string; arquivo: string; status: string; rel: RelatorioVendas & { paginas: number };
}) {
  const produtos = rel.clientes.reduce((s, c) => s + c.produtos.length, 0);
  const somaClientes = rel.meses.map((_, i) => rel.clientes.reduce((s, c) => s + (c.totalValores[i] ?? 0), 0));
  const confere = rel.avisos.length === 0;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Prévia: {arquivo}</h1>
      <p className="text-sm text-slate-600">
        {rel.titulo} de {dataBR(rel.periodoInicio)} a {dataBR(rel.periodoFim)} · base {dataBR(rel.base)} ·
        representante {rel.representante ?? "—"} · dólar {num(rel.dolar, 4)} · {rel.paginas} páginas ·
        {" "}{rel.clientes.length} clientes · {produtos} linhas de produto
      </p>
      <p className={`text-sm font-medium ${confere ? "text-emerald-700" : "text-amber-700"}`}>
        {confere ? "As somas de produtos, clientes e total geral conferem com o relatório." : `${rel.avisos.length} aviso(s) na conferência das somas.`}
      </p>
      {status === "PREVIA" ? (
        <div className="flex gap-2">
          <form action={confirmarImportacao}><input type="hidden" name="id" value={id} /><button className="btn">Confirmar e gravar</button></form>
          <form action={descartarImportacao}><input type="hidden" name="id" value={id} /><button className="btn-sec">Descartar</button></form>
        </div>
      ) : (
        <p className="text-sm font-medium">Status: {status === "CONFIRMADA" ? "gravada" : "descartada"}.</p>
      )}
      <p className="text-xs text-slate-500">
        Ao gravar, as vendas de {rel.meses.filter((m) => !(rel.mesesParciais ?? []).includes(m.rotulo)).map((m) => m.rotulo).join(", ")} são substituídas por estas.
        Clientes e produtos novos são cadastrados automaticamente.
      </p>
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

      <div className="space-y-3">
        {rel.clientes.map((c) => (
          <details key={c.codigo} className="card">
            <summary className="cursor-pointer text-sm">
              <span className="font-medium">{c.codigo} {c.nome}</span>
              <span className="text-slate-500"> · prazo {c.prazo ?? "—"} ({c.prazoMedio ?? 0} dias) · {c.produtos.length} produtos · {brl(c.total)} · MLR {num(c.mlr, 2)}%</span>
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="tabela text-xs">
                <thead><tr><th>Produto</th>{rel.meses.map((m) => <th key={m.rotulo} className="text-right">{m.rotulo}</th>)}<th className="text-right">Total</th><th className="text-right">Qtd</th><th className="text-right">Preço</th><th className="text-right">MLR</th><th className="text-right">Mín.</th><th className="text-right">Ideal</th><th className="text-right">Frete</th><th>Data</th></tr></thead>
                <tbody>
                  {c.produtos.map((p, k) => (
                    <tr key={k} className={p.inativo ? "text-slate-400" : ""}>
                      <td className="whitespace-nowrap">{p.produto}{p.inativo && " (inativo)"}</td>
                      {p.valores.map((v, i) => <td key={i} className="text-right tabular-nums">{num(v, 2)}</td>)}
                      <td className="text-right tabular-nums">{num(p.total, 2)}</td>
                      <td className="text-right tabular-nums">{num(p.quantidadeTotal)}</td>
                      <td className="text-right tabular-nums whitespace-nowrap">{num(p.precoAtual?.valor, 3)}{p.precoAtual?.extra ? ` + ${num(p.precoAtual.extra, 3)}` : ""}</td>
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
          </details>
        ))}
      </div>
    </div>
  );
}
