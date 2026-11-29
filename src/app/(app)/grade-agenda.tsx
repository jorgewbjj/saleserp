"use client";

import { useState, useTransition } from "react";
import { excluirAgenda, salvarAgenda } from "./acoes-programacao";
import type { ItemAgenda } from "@/lib/programacao";

interface Dia { chave: string; nome: string; ddmm: string; util: boolean; feriado: string | null; hoje: boolean }
interface Pessoa { id: string; nome: string; tipo: string; editavel: boolean }
interface Edicao { pessoaId: string; dias: string[]; item?: ItemAgenda }

const OUTRO = "__outro";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Grade da semana: clique no nome, no dia ou numa visita para alocar/editar. */
export function GradeAgenda(p: {
  dias: Dia[]; pessoas: Pessoa[]; celulas: Record<string, ItemAgenda[]>;
  faturadoDia: Record<string, number>; faturadoSemana: number; clientes: { id: string; nome: string }[];
}) {
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const primeiroUtil = p.dias.find((d) => d.hoje && d.util)?.chave ?? p.dias.find((d) => d.util)?.chave ?? p.dias[0].chave;

  const editaveis = p.pessoas.filter((x) => x.editavel);
  const nomePessoa = new Map(p.pessoas.map((x) => [x.id, x]));

  return (
    <>
      {/* Celular e tablet: um cartão por dia */}
      <section className="space-y-3 lg:hidden">
        <div className="card">
          <div className="flex items-baseline justify-between">
            <h2 className="font-medium">Agenda da semana</h2>
            <span className="text-sm tabular-nums text-slate-600">Faturado {brl(p.faturadoSemana)}</span>
          </div>
          {editaveis.length > 0 && (
            <>
              <p className="mt-2 text-xs text-slate-500">Toque no nome para alocar:</p>
              <div className="-mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {editaveis.map((pe) => (
                  <button key={pe.id} onClick={() => setEdicao({ pessoaId: pe.id, dias: [primeiroUtil] })}
                    className="shrink-0 rounded-full border border-slate-300 px-3 py-1.5 text-sm active:bg-slate-100">
                    {pe.nome}{pe.tipo === "TECNICO" && <span className="text-amber-700"> · téc.</span>} <span className="text-slate-400">+</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {p.dias.map((dia) => {
          const itens = p.pessoas.flatMap((pe) => (p.celulas[`${pe.id}|${dia.chave}`] ?? []).map((c) => ({ pe, c })));
          return (
            <div key={dia.chave} className={`card ${dia.hoje ? "border-sky-300 ring-1 ring-sky-200" : ""} ${dia.util ? "" : "opacity-60"}`}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-medium">
                  {dia.nome} <span className="text-sm font-normal text-slate-500">{dia.ddmm}</span>
                  {dia.hoje && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">hoje</span>}
                  {dia.feriado && <span className="ml-2 text-xs text-slate-500">{dia.feriado}</span>}
                </div>
                <span className="text-sm tabular-nums text-slate-600">{p.faturadoDia[dia.chave] ? brl(p.faturadoDia[dia.chave]) : ""}</span>
              </div>
              <ul className="mt-2 divide-y divide-slate-100">
                {itens.map(({ pe, c }) => (
                  <li key={c.id}>
                    <button disabled={!pe.editavel} onClick={() => setEdicao({ pessoaId: pe.id, dias: [dia.chave], item: c })}
                      className="flex w-full items-start gap-3 py-2 text-left active:bg-slate-50">
                      <span className="w-20 shrink-0 text-sm font-medium text-slate-900">{nomePessoa.get(pe.id)?.nome}</span>
                      <span className="text-sm">
                        <span className="text-slate-800">{c.descricao}</span>
                        {c.assunto && <span className="block text-xs text-slate-500">{c.assunto}</span>}
                      </span>
                    </button>
                  </li>
                ))}
                {itens.length === 0 && <li className="py-2 text-sm text-slate-400">Ninguém alocado.</li>}
              </ul>
              {editaveis.length > 0 && dia.util && (
                <button onClick={() => setEdicao({ pessoaId: editaveis[0].id, dias: [dia.chave] })}
                  className="mt-1 w-full rounded-lg border border-dashed border-slate-300 py-2 text-sm text-slate-500 active:bg-slate-50">
                  + Alocar em {dia.nome.toLowerCase()}
                </button>
              )}
            </div>
          );
        })}
        {p.pessoas.length === 0 && <p className="card text-sm text-slate-500">Nenhuma pessoa cadastrada no seu escopo.</p>}
      </section>

      {/* Computador: grade dias x pessoas */}
      <section className="card hidden overflow-x-auto p-0 lg:block">
        <table className="w-full min-w-[900px] border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="sticky left-0 z-10 w-28 bg-slate-100 px-2 py-2">Dia</th>
              <th className="w-28 px-2 py-2 text-right">Faturado</th>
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
                  {pe.tipo === "TECNICO" && <span className="ml-1.5 rounded bg-amber-100 px-1 text-xs font-normal text-amber-800">técnico</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.dias.map((dia) => (
              <tr key={dia.chave} className={`border-t border-slate-200 align-top ${dia.hoje ? "bg-sky-50" : ""} ${dia.util ? "" : "bg-slate-50 text-slate-400"}`}>
                <td className={`sticky left-0 z-10 px-2 py-2 font-medium ${dia.hoje ? "bg-sky-50" : dia.util ? "bg-white" : "bg-slate-50"}`}>
                  {dia.nome}
                  <div className="text-xs font-normal text-slate-500">{dia.ddmm}{dia.feriado ? ` · ${dia.feriado}` : ""}</div>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{p.faturadoDia[dia.chave] ? brl(p.faturadoDia[dia.chave]) : "—"}</td>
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
            <tr className="border-t-2 border-slate-300 font-medium">
              <td className="sticky left-0 bg-white px-2 py-2">Semana</td>
              <td className="px-2 py-2 text-right tabular-nums">{brl(p.faturadoSemana)}</td>
              <td colSpan={p.pessoas.length} />
            </tr>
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
      <div role="dialog" aria-modal="true" className="card safe-bottom max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-b-none p-4 sm:rounded-b-xl" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && fechar()}>
        <h2 className="text-lg font-semibold">{it ? "Editar visita" : "Alocar na agenda"}</h2>
        <label className="block text-sm">Pessoa
          <select value={pessoaId} onChange={(e) => setPessoaId(e.target.value)} className="input mt-1">
            {pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.tipo === "TECNICO" ? " (técnico)" : ""}</option>)}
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
                  className={`rounded-lg border px-2.5 py-1.5 ${marcado ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300"} ${d.util ? "" : "opacity-50"}`}>
                  {d.nome.slice(0, 3)} {d.ddmm}
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className="block text-sm">Empresa
          <select value={empresa} onChange={(e) => setEmpresa(e.target.value)} className="input mt-1">
            <option value="" disabled>Escolha a empresa…</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            <option value={OUTRO}>Outro (escritório, folga, viagem…)</option>
          </select>
        </label>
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
