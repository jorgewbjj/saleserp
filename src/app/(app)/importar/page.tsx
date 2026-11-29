import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { FormularioImportacao } from "./formulario";

const TIPO = { VENDAS_PRODUTO: "Vendas por produto", FATURAMENTO: "Faturamento", PROGRAMACAO: "Programado", CLIENTES: "Clientes" };
const STATUS = { PREVIA: "Aguardando conferência", CONFIRMADA: "Gravada", DESCARTADA: "Descartada" };

export default async function Importar() {
  await exigir("importacao.executar");
  const recentes = await prisma.importacao.findMany({
    orderBy: { criadoEm: "desc" }, take: 20, include: { usuario: { select: { nome: true } } },
  });
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold sm:text-2xl">Importar PDF do sistema</h1>
      <p className="text-sm text-slate-600">
        Envie o relatório exportado em PDF. Primeiro mostramos o que foi lido; nada é gravado até você confirmar.
      </p>
      <FormularioImportacao />
      <div className="card overflow-x-auto">
        <table className="tabela tabela-cards">
          <thead><tr><th>Quando</th><th>Tipo</th><th>Arquivo</th><th>Linhas</th><th>Status</th><th>Por</th></tr></thead>
          <tbody>
            {recentes.map((i) => (
              <tr key={i.id}>
                <td data-label="Quando" className="order-2">{i.criadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</td>
                <td data-label="Tipo" className="order-3">{TIPO[i.tipo]}</td>
                <td className="principal order-1 break-all"><Link className="underline" href={`/importar/${i.id}`}>{i.arquivoNome}</Link></td>
                <td data-label="Linhas" className="order-4">{i.linhas}</td>
                <td data-label="Status" className="order-5">{STATUS[i.status]}</td>
                <td data-label="Por" className="order-6">{i.usuario.nome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
