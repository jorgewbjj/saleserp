import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { FormularioImportacao } from "./formulario";
import { HistoricoDados } from "./historico-dados";
import { historicoDados } from "@/lib/historico-dados";
import { ehChaveSeparada, SEPARADOR } from "@/lib/importacao/relatorio-separado";

const TIPO = { VENDAS_PRODUTO: "Relatório 12 (faturado)", PEDIDOS_ABERTOS: "Pedidos em aberto (programado)", FATURAMENTO: "Faturamento", PROGRAMACAO: "Programado", CLIENTES: "Clientes", AMOSTRAS: "Amostras", ANIVERSARIOS: "Aniversários" };
const STATUS = { PREVIA: "Aguardando conferência", CONFIRMADA: "Gravada", DESCARTADA: "Descartada" };

export default async function Importar() {
  const { escopo } = await exigir("importacao.executar");
  const meses = await historicoDados(escopo);
  // Datas base já gravadas do relatório de vendas por produto
  // Lê só os campos de data do JSON (o conteúdo inteiro é grande)
  const gravados = await prisma.$queryRaw<{ id: string; base: string | null; inicio: string | null; fim: string | null; chave: string | null; cliente: string | null }[]>`
    SELECT id, conteudo->>'base' AS base, conteudo->>'periodoInicio' AS inicio, conteudo->>'periodoFim' AS fim,
      conteudo->>'chave' AS chave, conteudo->'clientes'->0->>'nome' AS cliente
    FROM importacao WHERE tipo = 'VENDAS_PRODUTO' AND status = 'CONFIRMADA' ORDER BY criado_em DESC LIMIT 1000`;
  // Relatório 12 normal e o à parte (filial) têm cada um sua lista de datas
  const listar = (separado: boolean) => {
    const datas = new Map<string, { id: string; inicio?: string; fim?: string; vezes: number }>();
    for (const g of gravados) {
      if (!g.base || (g.chave ? ehChaveSeparada(g.chave) : false) !== separado) continue;
      const d = datas.get(g.base);
      if (d) d.vezes++; else datas.set(g.base, { id: g.id, inicio: g.inicio ?? undefined, fim: g.fim ?? undefined, vezes: 1 });
    }
    return [...datas.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  };
  const listaDatas = listar(false);
  const listaSeparado = listar(true);
  // Nome do cliente do relatório à parte (nome curto, se tiver), para o título do campo
  const razaoSeparado = gravados.find((g) => g.chave && ehChaveSeparada(g.chave))?.cliente ?? null;
  const clienteSeparado = razaoSeparado
    ? (await prisma.cliente.findFirst({ where: { razaoSocial: razaoSeparado }, select: { nomeCurto: true } }))?.nomeCurto ?? razaoSeparado
    : null;
  const br = (iso?: string) => (iso ? iso.split("-").reverse().join("/") : "?");
  const recentes = await prisma.importacao.findMany({
    orderBy: { criadoEm: "desc" }, take: 20,
    select: { id: true, criadoEm: true, tipo: true, arquivoNome: true, linhas: true, status: true, usuario: { select: { nome: true } } },
  });
  const separadas = new Set((await prisma.importacao.findMany({
    where: { id: { in: recentes.map((r) => r.id) }, conteudo: { path: ["chave"], string_contains: SEPARADOR } }, select: { id: true },
  })).map((r) => r.id));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold sm:text-[28px]">Importar relatórios</h1>
      <p className="text-sm text-slate-600">
        Envie o PDF exportado do sistema no campo certo. Primeiro mostramos o que foi lido; nada é gravado até você confirmar.
      </p>
      <FormularioImportacao clienteSeparado={clienteSeparado} />
      {[{ lista: listaDatas, nome: "Relatório 12" }, { lista: listaSeparado, nome: `Relatório 12 · Filial 2${clienteSeparado ? ` (${clienteSeparado})` : ""}` }].map(({ lista: listaDatas, nome }) => listaDatas.length > 0 && (
        <details key={nome} className="card" open={listaDatas.length <= 12}>
          <summary className="cursor-pointer font-medium">Datas já importadas do {nome} ({listaDatas.length})</summary>
          <p className="mt-1 text-xs text-slate-500">Se subir de novo uma destas datas, a prévia avisa e compara: igual é descartado; diferente fica o de maior valor no mês.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {listaDatas.map(([base, d]) => (
              <Link key={base} href={`/importar/${d.id}`} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm hover:bg-slate-50"
                title={`Período ${br(d.inicio)} a ${br(d.fim)}`}>
                <b className="tabular-nums">{br(base)}</b>
                <span className="text-xs text-slate-500"> · {br(d.inicio).slice(3)} a {br(d.fim).slice(3)}{d.vezes > 1 ? ` · ${d.vezes}x` : ""}</span>
              </Link>
            ))}
          </div>
        </details>
      ))}
      <HistoricoDados meses={meses} />
      <h2 className="pt-2 font-bold">Últimas importações</h2>
      <div className="card overflow-x-auto">
        <table className="tabela tabela-cards">
          <thead><tr><th>Quando</th><th>Tipo</th><th>Arquivo</th><th>Linhas</th><th>Status</th><th>Por</th></tr></thead>
          <tbody>
            {recentes.map((i) => (
              <tr key={i.id}>
                <td data-label="Quando" className="order-2">{i.criadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</td>
                <td data-label="Tipo" className="order-3">{separadas.has(i.id) ? "Relatório 12 · Filial 2" : TIPO[i.tipo]}</td>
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
