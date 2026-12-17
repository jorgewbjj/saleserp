"use client";

import { useState, useTransition } from "react";
import { excluirAgenda, salvarAgenda } from "./acoes-programacao";
import type { ItemAgenda } from "@/lib/programacao";
import { BuscaEmpresa } from "@/components/busca-empresa";

interface Dia { chave: string; nome: string; ddmm: string; util: boolean; feriado: string | null; hoje: boolean }
interface Pessoa { id: string; nome: string; tipo: string; editavel: boolean }
interface Edicao { pessoaId: string; dias: string[]; item?: ItemAgenda }

/** Rótulo mostrado ao lado do nome (vendedor não tem rótulo) */
const ROTULO_TIPO: Record<string, string> = { TECNICO: "técnico", LABORATORIO: "laboratório" };
const OUTRO = "__outro";
const EXTRAS = [{ id: OUTRO, nome: "Outro (escritório, folga, viagem…)" }];
/** Faixas de cor por dia, como na foto (tons claros da marca). */
const TONS = ["bg-white", "bg-blue-50/70"];
/** Divide as pessoas em tabelas de até `max` colunas, equilibradas (11 pessoas = 4 + 4 + 3, nunca 5 + 5 + 1). */
const grupos = <T,>(xs: T[], max: number) => {
  const k = Math.max(1, Math.ceil(xs.length / max)), n = Math.ceil(xs.length / k);
  return Array.from({ length: k }, (_, i) => xs.slice(i * n, i * n + n)).filter((g) => g.length);
};

/** Grade da semana: clique no nome, no dia ou numa visita para alocar/editar. */
export function GradeAgenda(p: {
  dias: Dia[]; pessoas: Pessoa[]; celulas: Record<string, ItemAgenda[]>;
  clientes: { id: string; nome: string }[]; hoje: string;
}) {
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [semanaInteira, setSemanaInteira] = useState(false);
  /** Dias que já passaram (antes de hoje). Se a semana inteira já passou, mostra tudo. */
  const passados = p.dias.filter((d) => d.chave < p.hoje).length;
  const ocultar = !semanaInteira && passados > 0 && passados < p.dias.length;
  const diasVisiveis = ocultar ? p.dias.filter((d) => d.chave >= p.hoje) : p.dias;
  const alternar = passados > 0 && passados < p.dias.length && (
    <button type="button" onClick={() => setSemanaInteira(!semanaInteira)}
      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 active:bg-blue-100">
      {semanaInteira ? "Esconder dias passados" : `Ver semana inteira (+${passados} ${passados === 1 ? "dia" : "dias"})`}
    </button>
  );
  const primeiroUtil = p.dias.find((d) => d.hoje && d.util)?.chave ?? p.dias.find((d) => d.util)?.chave ?? p.dias[0].chave;

  const editaveis = p.pessoas.filter((x) => x.editavel);

  return (
    <>
      {/* Celular e tablet: a grade da foto diária, até 5 pessoas por tabela, dias nas linhas */}
      <section className="card space-y-3 p-2 sm:p-3 lg:hidden">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="font-bold">Agenda da semana</h2>
          {editaveis.length > 0 && <span className="text-xs text-slate-500">Toque no nome ou na célula</span>}
        </div>
        <div className="flex justify-end px-1 empty:hidden">{alternar}
        </div>
        {grupos(p.pessoas, 5).map((grupo, gi) => (
          <table key={gi} className="w-full table-fixed border-collapse text-[11px] leading-tight sm:text-xs">
            <colgroup><col className="w-9" />{grupo.map((pe) => <col key={pe.id} />)}</colgroup>
            <thead>
              <tr>
                <th className="border border-slate-200 bg-white" />
                {grupo.map((pe) => (
                  <th key={pe.id} className="border border-slate-200 bg-white p-0">
                    <button disabled={!pe.editavel} onClick={() => setEdicao({ pessoaId: pe.id, dias: [primeiroUtil] })}
                      className="w-full break-words px-0.5 py-1.5 font-extrabold uppercase text-slate-900 active:bg-blue-50">
                      {pe.nome.split(" ")[0]}
                      {ROTULO_TIPO[pe.tipo] && <span className="block text-[9px] font-semibold normal-case text-amber-700">{ROTULO_TIPO[pe.tipo]}</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {diasVisiveis.map((dia) => (
                <tr key={dia.chave} className={dia.hoje ? "bg-blue-100/60" : dia.util ? TONS[p.dias.indexOf(dia) % TONS.length] : "bg-slate-100 text-slate-400"}>
                  <th className={`border border-slate-200 px-0.5 py-1 text-center font-bold ${dia.hoje ? "bg-blue-600 text-white" : "text-slate-700"}`}>
                    {dia.nome.slice(0, 3)}
                    <span className={`block text-[9px] font-normal ${dia.hoje ? "text-blue-100" : "text-slate-500"}`}>{dia.ddmm.slice(0, 2)}</span>
                  </th>
                  {grupo.map((pe) => {
                    const itens = p.celulas[`${pe.id}|${dia.chave}`] ?? [];
                    return (
                      <td key={pe.id} className="border border-slate-200 p-0 align-middle">
                        {itens.map((c) => (
                          <button key={c.id} disabled={!pe.editavel} onClick={() => setEdicao({ pessoaId: pe.id, dias: [dia.chave], item: c })}
                            className="block w-full hyphens-auto break-words px-0.5 py-1 text-center active:bg-blue-100" lang="pt-BR">
                            <span className="font-bold uppercase text-slate-900">{c.descricao}</span>
                            {c.assunto && <span className="block text-[10px] text-slate-600">{c.assunto}</span>}
                          </button>
                        ))}
                        {itens.length === 0 && pe.editavel && dia.util && (
                          <button onClick={() => setEdicao({ pessoaId: pe.id, dias: [dia.chave] })}
                            className="block min-h-9 w-full text-slate-300 active:bg-blue-100" aria-label={`Alocar ${pe.nome} em ${dia.nome}`}>+</button>
                        )}
                        {itens.length === 0 && !(pe.editavel && dia.util) && <span className="block min-h-9" />}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
        {p.pessoas.length === 0 && <p className="px-1 text-sm text-slate-500">Nenhuma pessoa cadastrada no seu escopo.</p>}
      </section>

      {/* Computador: grade dias x pessoas */}
      <section className="card hidden overflow-x-auto p-0 lg:block">
        {alternar && <div className="flex justify-end border-b border-slate-200 px-2 py-1.5">{alternar}</div>}
        <table className="w-full min-w-[900px] border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="sticky left-0 z-10 w-28 bg-slate-100 px-2 py-2">Dia</th>
              {p.pessoas.map((pe) => (
                <th key={pe.id} className="px-1 py-1">
                  {pe.editavel ? (
                    <button
                      onClick={() => setEdicao({ pessoaId: pe.id, dias: [primeiroUtil] })}
                      className="w-full rounded px-1.5 py-1 text-left hover:bg-white hover:shadow-sm"
                      title={`Alocar ${pe.nome}`}
                    >
                      {pe.nome} <span className="text-slate-400">+</span>
                    </button>
                  ) : <span className="px-1.5">{pe.nome}</span>}
                  {ROTULO_TIPO[pe.tipo] && <span className="ml-1.5 rounded bg-amber-100 px-1 text-xs font-normal text-amber-800">{ROTULO_TIPO[pe.tipo]}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {diasVisiveis.map((dia) => (
              <tr key={dia.chave} className={`border-t border-slate-200 align-top ${dia.hoje ? "bg-sky-50" : ""} ${dia.util ? "" : "bg-slate-50 text-slate-400"}`}>
                <td className={`sticky left-0 z-10 px-2 py-2 font-medium ${dia.hoje ? "bg-sky-50" : dia.util ? "bg-white" : "bg-slate-50"}`}>
                  {dia.nome}
                  <div className="text-xs font-normal text-slate-500">{dia.ddmm}{dia.feriado ? ` · ${dia.feriado}` : ""}</div>
                </td>
                {p.pessoas.map((pe) => {
                  const itens = p.celulas[`${pe.id}|${dia.chave}`] ?? [];
                  return (
                    <td key={pe.id} className="group px-1 py-1">
                      <div className="flex min-h-10 flex-col gap-1">
                        {itens.map((c) => (
                          <button key={c.id} disabled={!pe.editavel}
                            onClick={() => setEdicao({ pessoaId: pe.id, dias: [dia.chave], item: c })}
                            className="rounded bg-slate-100 px-1.5 py-1 text-left hover:bg-slate-200 disabled:hover:bg-slate-100">
                            <div className="font-medium text-slate-800">{c.descricao}</div>
                            {c.assunto && <div className="text-xs text-slate-500">{c.assunto}</div>}
                          </button>
                        ))}
                        {pe.editavel && (
                          <button onClick={() => setEdicao({ pessoaId: pe.id, dias: [dia.chave] })}
                            className="rounded border border-dashed border-slate-300 px-1.5 py-0.5 text-left text-xs text-slate-400 opacity-0 focus:opacity-100 group-hover:opacity-100"
                            aria-label={`Alocar ${pe.nome} em ${dia.nome}`}>
                            + alocar
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {p.pessoas.length === 0 && <p className="p-4 text-sm text-slate-500">Nenhuma pessoa cadastrada no seu escopo.</p>}
      </section>
      {edicao && (
        <Dialogo edicao={edicao} dias={p.dias} pessoas={p.pessoas.filter((x) => x.editavel)} clientes={p.clientes} fechar={() => setEdicao(null)} />
      )}
    </>
  );
}

function Dialogo({ edicao, dias, pessoas, clientes, fechar }: {
  edicao: Edicao; dias: Dia[]; pessoas: Pessoa[]; clientes: { id: string; nome: string }[]; fechar: () => void;
}) {
  const it = edicao.item;
  const [pessoaId, setPessoaId] = useState(edicao.pessoaId);
  const [diasSel, setDiasSel] = useState<string[]>(edicao.dias);
  const [empresa, setEmpresa] = useState<string>(it ? (it.clienteId ?? OUTRO) : "");
  const [outro, setOutro] = useState(it && !it.clienteId ? it.descricao : "");
  const [assunto, setAssunto] = useState(it?.assunto ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const salvar = () => iniciar(async () => {
    const r = await salvarAgenda({
      id: it?.id, pessoaId, dias: diasSel,
      clienteId: empresa && empresa !== OUTRO ? empresa : null,
      outro: empresa === OUTRO ? outro : "", assunto,
    });
    if (r?.erro) setErro(r.erro); else fechar();
  });
  const excluir = () => iniciar(async () => {
    if (!it) return;
    const r = await excluirAgenda(it.id);
    if (r?.erro) setErro(r.erro); else fechar();
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-start sm:p-4 sm:pt-20" onClick={fechar}>
      <div role="dialog" aria-modal="true" className="card max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-b-none p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-b-xl" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && fechar()}>
        <h2 className="text-lg font-bold">{it ? "Editar visita" : "Alocar na agenda"}</h2>
        <label className="block text-sm">Pessoa
          <select value={pessoaId} onChange={(e) => setPessoaId(e.target.value)} className="input mt-1">
            {pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}{ROTULO_TIPO[x.tipo] ? ` (${ROTULO_TIPO[x.tipo]})` : ""}</option>)}
          </select>
        </label>
        <fieldset className="text-sm">
          <legend className="mb-1">{it ? "Dia" : "Dias"}</legend>
          <div className="flex flex-wrap gap-2">
            {dias.map((d) => {
              const marcado = diasSel.includes(d.chave);
              return (
                <button key={d.chave} type="button"
                  onClick={() => setDiasSel(it ? [d.chave] : marcado ? diasSel.filter((x) => x !== d.chave) : [...diasSel, d.chave])}
                  className={`rounded-lg border px-2.5 py-1.5 ${marcado ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200"} ${d.util ? "" : "opacity-50"}`}>
                  {d.nome.slice(0, 3)} {d.ddmm}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="block text-sm">Empresa
          <BuscaEmpresa className="mt-1" opcoes={clientes} valor={empresa} aoMudar={(id) => setEmpresa(id)} autoFocus={!it}
            extras={EXTRAS} />
        </div>
        {empresa === OUTRO && (
          <input value={outro} onChange={(e) => setOutro(e.target.value)} maxLength={120} placeholder="Ex.: Escritório" className="input" />
        )}
        <label className="block text-sm">Assunto
          <input value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={200}
            placeholder="Ex.: apresentar coleção de verão" className="input mt-1"
            onKeyDown={(e) => e.key === "Enter" && salvar()} />
        </label>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <div className="flex items-center gap-2 pt-1">
          <button onClick={salvar} disabled={pendente || !empresa} className="btn flex-1 sm:flex-none">{pendente ? "Salvando…" : "Salvar"}</button>
          <button onClick={fechar} className="btn-sec">Cancelar</button>
          {it && <button onClick={excluir} disabled={pendente} className="ml-auto text-sm text-red-600 hover:underline">Excluir</button>}
        </div>
      </div>
    </div>
  );
}
