import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { brl } from "@/lib/indicadores";
import { confirmarImportacao, descartarImportacao } from "../actions";
import { PreviaVendas } from "./previa-vendas";
import { PreviaPedidos } from "./previa-pedidos";
import type { RelatorioPedidos } from "@/lib/importacao/pedidos-abertos";
import type { ComparacaoPedidos } from "@/lib/importacao/servico-pedidos";
import type { RelatorioVendas } from "@/lib/importacao/vendas-produto";

type Linha = Record<string, string | number | null>;

const COLUNAS: Record<string, [string, string][]> = {
  FATURAMENTO: [["data", "Data"], ["numeroNota", "Nota"], ["cliente", "Cliente"], ["vendedorCodigo", "Vendedor"], ["valor", "Valor"]],
  PROGRAMACAO: [["data", "Data prevista"], ["cliente", "Cliente"], ["vendedorCodigo", "Vendedor"], ["valor", "Valor"]],
  CLIENTES: [["cnpj", "CNPJ"], ["codigo", "Código"], ["razaoSocial", "Razão social"], ["cidade", "Cidade"], ["uf", "UF"], ["vendedorCodigo", "Vendedor"]],
};

export default async function Previa({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string }> }) {
  await exigir("importacao.executar");
  const imp = await prisma.importacao.findUnique({ where: { id: (await params).id } });
  if (!imp) notFound();
  // A prévia e o resultado das amostras ficam na tela de Amostras
  if (imp.tipo === "AMOSTRAS") redirect(imp.status === "PREVIA" ? `/clientes/amostras?imp=${imp.id}` : "/clientes/amostras?f=todas");
  if (imp.tipo === "VENDAS_PRODUTO") {
    return <PreviaVendas id={imp.id} arquivo={imp.arquivoNome} status={imp.status} clienteAberto={(await searchParams).c ?? null}
      rel={imp.conteudo as unknown as RelatorioVendas & { paginas: number }} />;
  }
  if (imp.tipo === "PEDIDOS_ABERTOS") {
    return <PreviaPedidos id={imp.id} arquivo={imp.arquivoNome} status={imp.status}
      rel={imp.conteudo as unknown as RelatorioPedidos & { paginas: number; comparacao: ComparacaoPedidos }} />;
  }
  const { linhas, ignoradas, paginas } = imp.conteudo as unknown as { linhas: Linha[]; ignoradas: string[]; paginas: number };
  const cols = COLUNAS[imp.tipo];
  const soma = linhas.reduce((s, l) => s + (typeof l.valor === "number" ? l.valor : 0), 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Prévia: {imp.arquivoNome}</h1>
      <p className="text-sm text-slate-600">
        {paginas} página(s) · {linhas.length} linhas reconhecidas · {ignoradas.length} ignoradas
        {imp.tipo !== "CLIENTES" && <> · soma {brl(soma)}</>}
      </p>
      {imp.status === "PREVIA" ? (
        <div className="flex gap-2">
          <form action={confirmarImportacao}><input type="hidden" name="id" value={imp.id} /><button className="btn">Confirmar e gravar</button></form>
          <form action={descartarImportacao}><input type="hidden" name="id" value={imp.id} /><button className="btn-sec">Descartar</button></form>
        </div>
      ) : (
        <p className="text-sm font-medium">Status: {imp.status === "CONFIRMADA" ? "gravada" : "descartada"}.</p>
      )}
      <div className="card overflow-x-auto">
        <table className="tabela">
          <thead><tr>{cols.map(([, r]) => <th key={r}>{r}</th>)}</tr></thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} title={String(l.original)}>
                {cols.map(([k]) => (
                  <td key={k} className={k === "valor" ? "text-right tabular-nums" : ""}>
                    {k === "valor" && typeof l[k] === "number" ? brl(l[k] as number) : (l[k] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ignoradas.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium">Linhas ignoradas ({ignoradas.length})</summary>
          <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-600">{ignoradas.join("\n")}</pre>
        </details>
      )}
    </div>
  );
}
