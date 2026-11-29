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
      <h1 className="text-2xl font-semibold">Importar PDF do sistema</h1>
      <p className="text-sm text-slate-600">
        Envie o relatório exportado em PDF. Primeiro mostramos o que foi lido; nada é gravado até você confirmar.
      </p>
      <FormularioImportacao />
      <div className="card overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Quando</th><th>Tipo</th><th>Arquivo</th><th>Linhas</th><th>Status</th><th>Por</th></tr></thead>
          <tbody>
            {recentes.map((i) => (
              <tr key={i.id}>
                <td>{i.criadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                <td>{TIPO[i.tipo]}</td>
                <td><Link className="underline" href={`/importar/${i.id}`}>{i.arquivoNome}</Link></td>
                <td>{i.linhas}</td>
                <td>{STATUS[i.status]}</td>
                <td>{i.usuario.nome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
