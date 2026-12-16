import Link from "next/link";
import type { Prisma, StatusAmostra } from "@prisma/client";
import { comEscopo } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { ddmm, hojeBR, iso, somarDias } from "@/lib/datas";
import { BuscaEmpresa } from "@/components/busca-empresa";
import { BuscaAoVivo } from "@/components/busca-ao-vivo";
import { AbasClientes } from "../abas";
import { excluirAmostra, mudarSituacao, salvarAmostra } from "./acoes";
import { BotaoExcluir } from "../aniversariantes/botao-excluir";
import { ImportarAmostras } from "./form-importar";
import { confirmarAmostras, descartarAmostras } from "./importar";
import { compararPrevia } from "@/lib/amostras-previa";
import { prisma } from "@/lib/db";
import type { RelatorioAmostras } from "@/lib/importacao/amostras";
import { nomeCliente } from "@/lib/nome-curto";
import type { RelatorioSolicitacoes } from "@/lib/importacao/solicitacoes-amostra";
import { PreviaSolicitacoes } from "./previa-solicitacoes";

const ROTULO: Record<StatusAmostra, string> = {
  ENVIADA: "Enviada", EM_TESTE: "Em teste", APROVADA: "Aprovada", REPROVADA: "Reprovada", SEM_RETORNO: "Sem retorno",
};
const COR: Record<StatusAmostra, string> = {
  ENVIADA: "bg-slate-100 text-slate-700", EM_TESTE: "bg-amber-100 text-amber-800",
  APROVADA: "bg-emerald-100 text-emerald-800", REPROVADA: "bg-red-100 text-red-700", SEM_RETORNO: "bg-slate-200 text-slate-500",
};
const ABERTAS: StatusAmostra[] = ["ENVIADA", "EM_TESTE"];
const FILTROS = {
  cobrar: "A cobrar",
  abertas: "Em aberto",
  APROVADA: "Aprovadas",
  REPROVADA: "Reprovadas",
  todas: "Todas",
} as const;
type Filtro = keyof typeof FILTROS;
const PRAZO_PADRAO = 15; // dias para cobrar o retorno

export default async function Amostras({ searchParams }: {
  searchParams: Promise<{ f?: string; q?: string; editar?: string; novo?: string; ok?: string; erro?: string; imp?: string }>;
}) {
  const { escopo, permissoes } = await exigir("cliente.ver");
  const sp = await searchParams;
  const pode = permissoes.has("cliente.editar");
  const podeImportar = permissoes.has("importacao.executar");
  const imp = podeImportar && sp.imp ? await prisma.importacao.findUnique({ where: { id: sp.imp } }) : null;
  const impAberta = imp && imp.tipo === "AMOSTRAS" && imp.status === "PREVIA" ? imp : null;
  const solicitacoes = impAberta && (impAberta.conteudo as { formato?: string }).formato === "SOLICITACOES" ? (impAberta.conteudo as unknown as RelatorioSolicitacoes) : null;
  const previa = impAberta && !solicitacoes ? await compararPrevia(impAberta.conteudo as unknown as RelatorioAmostras) : null;
  const relPrevia = previa ? (imp!.conteudo as unknown as RelatorioAmostras) : null;
  const hoje = hojeBR();
  const f: Filtro = (sp.f && sp.f in FILTROS ? sp.f : "abertas") as Filtro;
  const q = sp.q?.trim() ?? "";

  const aCobrar: Prisma.AmostraWhereInput = { status: { in: ABERTAS }, cobrarEm: { lte: hoje } };
  const where: Prisma.AmostraWhereInput = {
    ...(f === "cobrar" ? aCobrar : f === "abertas" ? { status: { in: ABERTAS } } : f === "todas" ? {} : { status: f }),
    ...(q ? { OR: [
      { produto: { contains: q, mode: "insensitive" } },
      { contato: { contains: q, mode: "insensitive" } },
      { numero: { contains: q } },
      { solicitante: { contains: q, mode: "insensitive" } },
      { cliente: { razaoSocial: { contains: q, mode: "insensitive" } } },
      { cliente: { nomeCurto: { contains: q, mode: "insensitive" } } },
    ] } : {}),
  };

  const { lista, contagem, nCobrar, clientes, produtos, editando } = await comEscopo(escopo, async (tx) => ({
    lista: await tx.amostra.findMany({
      where, take: 300,
      orderBy: f === "abertas" || f === "cobrar" ? [{ cobrarEm: { sort: "asc", nulls: "last" } }, { dataEnvio: "asc" }] : [{ dataEnvio: "desc" }],
      include: { cliente: { select: { razaoSocial: true, nomeCurto: true } }, vendedor: { select: { nome: true } } },
    }),
    contagem: await tx.amostra.groupBy({ by: ["status"], _count: true }),
    nCobrar: await tx.amostra.count({ where: aCobrar }),
    clientes: pode ? await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true }, orderBy: { razaoSocial: "asc" }, take: 3000 }) : [],
    produtos: pode ? await tx.produto.findMany({ where: { ativo: true }, select: { descricao: true }, orderBy: { descricao: "asc" }, take: 3000 }) : [],
    editando: sp.editar ? await tx.amostra.findUnique({ where: { id: sp.editar } }) : null,
  }));
  const n = (s: StatusAmostra[]) => contagem.filter((c) => s.includes(c.status)).reduce((t, c) => t + c._count, 0);
  const qtd: Record<Filtro, number> = {
    cobrar: nCobrar, abertas: n(ABERTAS), APROVADA: n(["APROVADA"]), REPROVADA: n(["REPROVADA"]),
    todas: n(["ENVIADA", "EM_TESTE", "APROVADA", "REPROVADA", "SEM_RETORNO"]),
  };
  const qsBase = new URLSearchParams({ ...(f !== "abertas" ? { f } : {}), ...(q ? { q } : {}) }).toString();
  const formAberto = !!editando || sp.novo === "1" || !!sp.erro;
  const nomesProdutos = [...new Set(produtos.map((p) => p.descricao))].map((d) => ({ id: d, nome: d }));

  return (
    <div className="space-y-4">
      <AbasClientes atual="amostras" />
      <div>
        <h1 className="text-xl font-extrabold sm:text-[28px]">Amostras</h1>
        <p className="text-sm text-slate-600">Amostras enviadas aos clientes, para cobrar o resultado dos testes.</p>
      </div>

      {sp.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.erro}</p>}

      {nCobrar > 0 && f !== "cobrar" && (
        <Link href="/clientes/amostras?f=cobrar" className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm sm:px-4">
          <span><b className="text-amber-900">{nCobrar} {nCobrar === 1 ? "amostra" : "amostras"} para cobrar retorno</b>
            <span className="block text-xs text-amber-800">A data de cobrar já chegou e ainda não há resultado.</span></span>
          <span className="font-semibold text-amber-900">Ver →</span>
        </Link>
      )}

      {previa && relPrevia && (
        <section className="card space-y-3 border-blue-300 ring-1 ring-blue-200">
          <div>
            <h2 className="font-bold">Prévia do relatório de amostras</h2>
            <p className="text-xs text-slate-500">
              {imp!.arquivoNome} · período {relPrevia.periodoInicio ? ddmm(new Date(`${relPrevia.periodoInicio}T00:00:00Z`)) : "?"} a {relPrevia.periodoFim ? ddmm(new Date(`${relPrevia.periodoFim}T00:00:00Z`)) : "?"} · {relPrevia.clientes.length} {relPrevia.clientes.length === 1 ? "cliente" : "clientes"}
            </p>
          </div>
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup><col /><col className="w-14" /><col className="w-24" /></colgroup>
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1">Cliente / produto</th><th className="text-right">Qtd</th><th className="text-right">Situação</th></tr></thead>
            <tbody>
              {previa.map((l, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1.5 pr-2">
                    <div className="truncate text-xs font-bold uppercase text-slate-500">{l.cliente}{!l.clienteExiste && <span className="ml-1 normal-case text-amber-700">(cliente novo)</span>}</div>
                    <div className="truncate font-semibold">{l.produto} <span className="text-xs font-normal text-slate-400">{l.mes.slice(5)}/{l.mes.slice(2, 4)}</span></div>
                  </td>
                  <td className="text-right tabular-nums">{l.quantidade.toLocaleString("pt-BR")}</td>
                  <td className={`text-right text-xs font-semibold ${l.jaRegistrada ? "text-slate-400" : "text-emerald-700"}`}>{l.jaRegistrada ? "já registrada" : "nova"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-500">O relatório traz só o mês do envio: a data fica como o início do período ({relPrevia.periodoInicio ? ddmm(new Date(`${relPrevia.periodoInicio}T00:00:00Z`)) : "dia 1"}) e a cobrança 15 dias depois. Dá para ajustar cada uma depois.</p>
          <div className="flex gap-2">
            <form action={confirmarAmostras}><input type="hidden" name="id" value={imp!.id} />
              <button className="btn">Gravar {previa.filter((l) => !l.jaRegistrada).length} {previa.filter((l) => !l.jaRegistrada).length === 1 ? "amostra nova" : "amostras novas"}</button>
            </form>
            <form action={descartarAmostras}><input type="hidden" name="id" value={imp!.id} /><button className="btn-sec">Descartar</button></form>
          </div>
        </section>
      )}

      {solicitacoes && <PreviaSolicitacoes id={impAberta!.id} arquivo={impAberta!.arquivoNome} rel={solicitacoes} />}

      {podeImportar && !previa && !solicitacoes && <ImportarAmostras />}

      {pode && (
        <details className="card group" open={formAberto} key={editando?.id ?? "novo"}>
          <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
            {editando ? "Editar amostra" : "+ Registrar amostra enviada"}
            <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
          </summary>
          <form action={salvarAmostra} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {editando && <input type="hidden" name="id" value={editando.id} />}
            <input type="hidden" name="qs" value={qsBase} />
            <div className="text-xs font-medium text-slate-600 sm:col-span-2">Cliente
              <BuscaEmpresa className="mt-1" name="clienteId" obrigatorio valor={editando?.clienteId ?? ""}
                opcoes={clientes.map((c) => ({ id: c.id, nome: nomeCliente(c), codigo: c.codigo, completo: c.razaoSocial }))} />
            </div>
            <div className="text-xs font-medium text-slate-600 sm:col-span-2">Produto
              <BuscaEmpresa className="mt-1" name="produto" modo="nome" obrigatorio valor={editando?.produto ?? ""}
                opcoes={nomesProdutos} placeholder="Digite para buscar o produto" />
            </div>
            <label className="text-xs font-medium text-slate-600">Quantidade <span className="font-normal text-slate-400">(opcional)</span>
              <input name="quantidade" maxLength={60} defaultValue={editando?.quantidade ?? ""} placeholder="Ex.: 5 kg" className="input mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">Contato <span className="font-normal text-slate-400">(opcional)</span>
              <input name="contato" maxLength={120} defaultValue={editando?.contato ?? ""} placeholder="Quem recebeu" className="input mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">Enviada em
              <input name="dataEnvio" type="date" required defaultValue={editando ? iso(editando.dataEnvio) : iso(hoje)} className="input mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">Cobrar retorno em
              <input name="cobrarEm" type="date" defaultValue={editando ? (editando.cobrarEm ? iso(editando.cobrarEm) : "") : iso(somarDias(hoje, PRAZO_PADRAO))} className="input mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600 sm:col-span-2 lg:col-span-4">Objetivo / observação <span className="font-normal text-slate-400">(opcional)</span>
              <input name="objetivo" maxLength={500} defaultValue={editando?.objetivo ?? ""} placeholder="Ex.: substituir o amaciante atual na linha de malha" className="input mt-1" />
            </label>
            {editando ? (
              <>
                <label className="text-xs font-medium text-slate-600">Situação
                  <select name="status" defaultValue={editando.status} className="input mt-1">
                    {(Object.keys(ROTULO) as StatusAmostra[]).map((s) => <option key={s} value={s}>{ROTULO[s]}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600">Data do retorno
                  <input name="retornoEm" type="date" defaultValue={editando.retornoEm ? iso(editando.retornoEm) : ""} className="input mt-1" />
                </label>
                <label className="text-xs font-medium text-slate-600 sm:col-span-2">Resultado do teste
                  <input name="resultado" maxLength={1000} defaultValue={editando.resultado ?? ""} placeholder="O que o cliente respondeu" className="input mt-1" />
                </label>
              </>
            ) : <input type="hidden" name="status" value="ENVIADA" />}
            <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
              <button className="btn flex-1 sm:flex-none">{editando ? "Salvar" : "Registrar"}</button>
              {editando && <Link href={`/clientes/amostras${qsBase ? `?${qsBase}` : ""}`} className="btn-sec">Cancelar</Link>}
            </div>
          </form>
        </details>
      )}

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {(Object.keys(FILTROS) as Filtro[]).map((k) => {
          const qsF = new URLSearchParams({ ...(k !== "abertas" ? { f: k } : {}), ...(q ? { q } : {}) }).toString();
          return (
            <Link key={k} href={`/clientes/amostras${qsF ? `?${qsF}` : ""}`} scroll={false}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${f === k ? "border-blue-600 bg-blue-600 font-semibold text-white" : "border-slate-200 bg-white text-slate-700"}`}>
              {FILTROS[k]} <span className={f === k ? "text-blue-100" : k === "cobrar" && qtd.cobrar ? "font-bold text-amber-700" : "text-slate-400"}>{qtd[k]}</span>
            </Link>
          );
        })}
      </div>
      <BuscaAoVivo placeholder="Buscar por cliente, produto ou contato" />

      <section className="card overflow-hidden p-0">
        <ul className="divide-y divide-slate-100">
          {lista.map((a) => {
            const aberta = ABERTAS.includes(a.status);
            const atrasada = aberta && a.cobrarEm && a.cobrarEm <= hoje;
            const dias = Math.round((hoje.getTime() - a.dataEnvio.getTime()) / 86_400_000);
            return (
              <li key={a.id} className={`px-3 py-3 sm:px-4 ${atrasada ? "bg-amber-50/60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold uppercase text-slate-500">{nomeCliente(a.cliente)}</div>
                    <div className="font-semibold">{a.produto}{a.quantidade && <span className="font-normal text-slate-500"> · {a.quantidade}</span>}</div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${COR[a.status]}`}>{ROTULO[a.status]}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                  <span>Enviada {ddmm(a.dataEnvio)}{aberta && ` · há ${dias} ${dias === 1 ? "dia" : "dias"}`}</span>
                  {aberta && a.cobrarEm && <span className={atrasada ? "font-bold text-amber-700" : ""}>{atrasada ? "Cobrar retorno desde" : "Cobrar em"} {ddmm(a.cobrarEm)}</span>}
                  {!aberta && a.retornoEm && <span>Retorno {ddmm(a.retornoEm)}</span>}
                  {a.numero && <span>Solicitação nº {a.numero}</span>}
                  {a.solicitante && <span>Pedida por {a.solicitante}</span>}
                  {a.contato && <span>Contato: {a.contato}</span>}
                  {a.vendedor && <span>{a.vendedor.nome}</span>}
                </div>
                {a.objetivo && <p className="mt-1 text-xs text-slate-600">{a.objetivo}</p>}
                {a.resultado && <p className="mt-1 rounded-lg bg-slate-50 px-2 py-1 text-sm"><b className="text-xs uppercase text-slate-500">Resultado:</b> {a.resultado}</p>}
                {pode && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {aberta && (["EM_TESTE", "APROVADA", "REPROVADA"] as StatusAmostra[]).filter((s) => s !== a.status).map((s) => (
                      <form key={s} action={mudarSituacao}>
                        <input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value={s} /><input type="hidden" name="qs" value={qsBase} />
                        <button className={`rounded-lg border px-2 py-1 text-xs font-medium ${s === "APROVADA" ? "border-emerald-200 text-emerald-700" : s === "REPROVADA" ? "border-red-200 text-red-600" : "border-amber-200 text-amber-700"}`}>
                          {s === "EM_TESTE" ? "Em teste" : s === "APROVADA" ? "✓ Aprovou" : "✕ Reprovou"}
                        </button>
                      </form>
                    ))}
                    <Link href={`/clientes/amostras?${qsBase ? `${qsBase}&` : ""}editar=${a.id}`} className="rounded-lg px-2 py-1 text-xs font-medium text-blue-600">
                      {aberta ? "editar / resultado" : "editar"}
                    </Link>
                    <span className="ml-auto"><BotaoExcluir id={a.id} nome={`${a.produto} (${nomeCliente(a.cliente)})`} acao={excluirAmostra} extra={{ qs: qsBase }} pergunta={`Excluir a amostra de ${a.produto}?`} /></span>
                  </div>
                )}
              </li>
            );
          })}
          {lista.length === 0 && (
            <li className="px-3 py-4 text-sm text-slate-500 sm:px-4">
              {q ? "Nada encontrado." : f === "cobrar" ? "Nenhuma amostra para cobrar hoje." : "Nenhuma amostra nesta lista."}
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
