import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { hojeBR } from "@/lib/datas";
import { AbasClientes } from "../abas";
import { excluirAniversariante, salvarAniversariante } from "./acoes";
import { BotaoExcluir } from "./botao-excluir";
import { BuscaEmpresa } from "@/components/busca-empresa";
import { BuscaAoVivo } from "@/components/busca-ao-vivo";
import { comEscopo, ESCOPO_SISTEMA, prisma } from "@/lib/db";
import { sugerirCliente, type PlanilhaAniversarios } from "@/lib/importacao/aniversarios";
import { ImportarAniversarios } from "./form-importar";
import { confirmarAniversarios, descartarAniversarios } from "./importar";
import { LinhaGrupo, type GrupoPrevia } from "./previa";
import { nomeCliente } from "@/lib/nome-curto";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const dd = (n: number) => String(n).padStart(2, "0");

export default async function Aniversariantes({ searchParams }: { searchParams: Promise<{ editar?: string; ok?: string; erro?: string; q?: string; imp?: string }> }) {
  const { escopo, permissoes } = await exigir("cliente.ver");
  const sp = await searchParams;
  const pode = permissoes.has("cliente.editar");
  const q = sp.q?.trim().toLowerCase() ?? "";
  const hoje = hojeBR();
  const mmHoje = hoje.getUTCMonth() + 1, ddHoje = hoje.getUTCDate();

  const { contatos, clientes } = await comEscopo(escopo, async (tx) => ({
    contatos: await tx.contato.findMany({
      where: { aniversario: { not: null }, cliente: { id: { not: "" } } }, // join aplica o RLS do cliente
      select: { id: true, nome: true, cargo: true, aniversario: true, clienteId: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
    }),
    clientes: await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeCurto: true }, orderBy: { razaoSocial: "asc" }, take: 3000 }),
  }));

  const lista = contatos
    .map((c) => ({ ...c, mes: c.aniversario!.getUTCMonth() + 1, dia: c.aniversario!.getUTCDate(), empresa: nomeCliente(c.cliente) }))
    .filter((c) => !q || c.nome.toLowerCase().includes(q) || c.empresa.toLowerCase().includes(q) || c.cliente.razaoSocial.toLowerCase().includes(q));
  // Ordena a partir de hoje: os próximos aniversários primeiro
  const distancia = (m: number, d: number) => ((m - mmHoje) * 31 + (d - ddHoje) + 12 * 31) % (12 * 31);
  lista.sort((a, b) => distancia(a.mes, a.dia) - distancia(b.mes, b.dia) || a.nome.localeCompare(b.nome));
  const ordemMeses = [...new Set(lista.map((c) => c.mes))];
  const podeImportar = permissoes.has("importacao.executar");
  const previa = podeImportar && sp.imp ? await montarPrevia(sp.imp) : null;
  const editando = sp.editar ? contatos.find((c) => c.id === sp.editar) : undefined;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <AbasClientes atual="aniversariantes" />
        <div>
          <h1 className="text-xl font-extrabold sm:text-[28px]">Aniversariantes</h1>
          <p className="text-sm text-slate-600">{contatos.length} cadastrado(s). No dia do aniversário, o nome aparece no topo da Programação.</p>
        </div>
      </div>

      {sp.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.erro}</p>}

      {previa && <PreviaImportacao {...previa} />}
      {podeImportar && !previa && <ImportarAniversarios />}

      {pode && (
        <details className="card group" open={!!editando || !!sp.erro || contatos.length === 0} key={editando?.id ?? "novo"}>
        <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
          {editando ? `Editar ${editando.nome}` : "+ Novo aniversariante"}
          <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
        </summary>
        <form action={salvarAniversariante} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_auto_1.6fr_auto] lg:items-end">
          {editando && <input type="hidden" name="id" value={editando.id} />}
          <label className="text-xs font-medium text-slate-600">Nome
            <input name="nome" required maxLength={120} defaultValue={editando?.nome} placeholder="Ex.: Daniel" className="input mt-1" />
          </label>
          <label className="text-xs font-medium text-slate-600">Cargo <span className="font-normal text-slate-400">(opcional)</span>
            <input name="cargo" maxLength={80} defaultValue={editando?.cargo ?? ""} placeholder="Ex.: Diretor" className="input mt-1" />
          </label>
          <fieldset className="text-xs font-medium text-slate-600">
            <legend>Aniversário</legend>
            <div className="mt-1 flex gap-2">
              <select name="dia" required defaultValue={editando ? editando.aniversario!.getUTCDate() : ""} className="input w-20" aria-label="Dia">
                <option value="" disabled>Dia</option>
                {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{dd(i + 1)}</option>)}
              </select>
              <select name="mes" required defaultValue={editando ? editando.aniversario!.getUTCMonth() + 1 : ""} className="input w-36" aria-label="Mês">
                <option value="" disabled>Mês</option>
                {MESES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
              </select>
            </div>
          </fieldset>
          <div className="text-xs font-medium text-slate-600">Empresa
            <BuscaEmpresa className="mt-1" name="empresa" modo="nome" obrigatorio valor={editando ? nomeCliente(editando.cliente) : ""}
              opcoes={[...new Map(clientes.map((c) => [nomeCliente(c), { id: nomeCliente(c), nome: nomeCliente(c), completo: c.razaoSocial }])).values()]} placeholder="Busque ou digite uma empresa nova" />
          </div>
          <div className="flex gap-2">
            <button className="btn flex-1 sm:flex-none">{editando ? "Salvar" : "Cadastrar"}</button>
            {editando && <Link href="/clientes/aniversariantes" className="btn-sec">Cancelar</Link>}
          </div>
        </form>
        </details>
      )}

      <BuscaAoVivo placeholder="Buscar por nome ou empresa" />

      {ordemMeses.map((m) => (
        <section key={m} className="card overflow-hidden p-0">
          <h2 className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-extrabold uppercase tracking-wide text-slate-700 sm:px-4">{MESES[m - 1]}</h2>
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup><col className="w-16" /><col />{pode && <col className="w-24" />}</colgroup>
            <tbody>
              {lista.filter((c) => c.mes === m).map((c) => {
                const ehHoje = c.mes === mmHoje && c.dia === ddHoje;
                return (
                  <tr key={c.id} className={`border-b border-slate-100 last:border-0 ${ehHoje ? "bg-blue-50" : ""}`}>
                    <td className={`px-3 py-2 tabular-nums sm:px-4 ${ehHoje ? "font-bold text-blue-700" : "text-slate-600"}`}>{dd(c.dia)}/{dd(c.mes)}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold">{c.nome}</span>
                        {ehHoje && <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">hoje</span>}
                        {c.cargo && <span className="truncate text-xs text-slate-500">{c.cargo}</span>}
                      </div>
                      <div className="truncate text-xs font-semibold uppercase text-slate-500">{c.empresa}</div>
                    </td>
                    {pode && (
                      <td className="whitespace-nowrap px-2 py-2 text-right">
                        <Link href={`/clientes/aniversariantes?editar=${c.id}`} className="mr-2 text-xs font-medium text-blue-600">editar</Link>
                        <BotaoExcluir id={c.id} nome={c.nome} acao={excluirAniversariante} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {lista.length === 0 && <p className="card text-sm text-slate-500">{q ? "Ninguém encontrado." : "Nenhum aniversariante cadastrado ainda."}</p>}
    </div>
  );
}

/** Prévia da planilha: casa cada empresa com o cadastro (todas as carteiras). */
const AVULSOS = "Avulsos";

async function montarPrevia(id: string) {
  const imp = await prisma.importacao.findUnique({ where: { id } });
  if (!imp || imp.tipo !== "ANIVERSARIOS" || imp.status !== "PREVIA") return null;
  const p = imp.conteudo as unknown as PlanilhaAniversarios;
  const clientes = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true }, orderBy: { razaoSocial: "asc" } }));
  const grupos: GrupoPrevia[] = p.grupos.map((g, i) => {
    // Sem empresa e ex-funcionários vão para "Avulsos"
    const avulso = g.tipo === "sem" || g.tipo === "ex";
    const s = avulso ? sugerirCliente(AVULSOS, clientes) : sugerirCliente(g.empresa, clientes);
    const cliente = s.tipo === "exato" || s.tipo === "provavel" ? s.cliente.razaoSocial : s.tipo === "duvida" ? s.opcoes[0].razaoSocial : avulso ? AVULSOS : g.empresa;
    return {
      i, empresa: g.empresa, tipo: g.tipo, pessoas: g.pessoas, sugestao: s.tipo, cliente,
      opcoes: s.tipo === "duvida" ? s.opcoes.map((o) => o.razaoSocial) : [],
      marcado: avulso || s.tipo === "exato" || s.tipo === "provavel" || (g.tipo === "interna" && s.tipo === "nenhum"),
    };
  });
  return { id: imp.id, arquivo: imp.arquivoNome, aba: p.aba, semData: p.semData, grupos, clientes: [...new Set(clientes.map((c) => c.razaoSocial))] };
}

function PreviaImportacao({ id, arquivo, aba, semData, grupos, clientes }: NonNullable<Awaited<ReturnType<typeof montarPrevia>>>) {
  const pessoas = (gs: GrupoPrevia[]) => gs.reduce((s, g) => s + g.pessoas.length, 0);
  const conferir = grupos.filter((g) => !g.marcado);
  const especiais = grupos.filter((g) => g.marcado && g.tipo !== "normal");
  const achadas = grupos.filter((g) => g.marcado && g.tipo === "normal");
  const secao = (titulo: string, nota: string, gs: GrupoPrevia[]) => gs.length > 0 && (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <h3 className="bg-slate-50 px-3 py-2 text-xs font-extrabold uppercase tracking-wide text-slate-700 sm:px-4">{titulo} · {gs.length} {gs.length === 1 ? "empresa" : "empresas"}, {pessoas(gs)} pessoas
        <span className="block font-normal normal-case tracking-normal text-slate-500">{nota}</span></h3>
      {gs.map((g) => <LinhaGrupo key={g.i} g={g} />)}
    </div>
  );
  return (
    <section className="card space-y-3 border-blue-300 ring-1 ring-blue-200">
      <div>
        <h2 className="font-bold">Prévia da lista de aniversários</h2>
        <p className="text-xs text-slate-500">{arquivo} · aba {aba} · {pessoas(grupos)} pessoas com data em {grupos.length} empresas{semData ? ` · ${semData} sem data ficaram de fora` : ""}</p>
      </div>
      <form action={confirmarAniversarios} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <datalist id="aniv-clientes">{clientes.map((c) => <option key={c} value={c} />)}</datalist>
        {secao("Para conferir", "Não achei a empresa no cadastro ou há mais de uma parecida. Escolha a empresa ou marque para cadastrar como nova.", conferir)}
        {secao("Equipe interna, ex-funcionários e sem empresa", "Equipe interna entra na própria empresa. Ex-funcionários e quem está sem empresa vão para Avulsos (o ex-local fica no nome).", especiais)}
        {secao("Empresas encontradas", "Já casadas com o cadastro. Desmarque o que não quiser importar.", achadas)}
        <div className="sticky bottom-20 flex gap-2 rounded-xl bg-white/95 py-2 lg:bottom-2">
          <button className="btn">Gravar as empresas marcadas</button>
        </div>
      </form>
      <form action={descartarAniversarios}><input type="hidden" name="id" value={id} /><button className="btn-sec">Descartar prévia</button></form>
    </section>
  );
}
