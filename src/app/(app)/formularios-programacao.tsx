"use client";

import { useActionState, useEffect, useState } from "react";
import { cancelarProgramado, salvarProgramado, type Retorno } from "./acoes-programacao";

export interface ItemProgramado { id: string; cliente: string; vendedor: string | null; data: string; valor: number }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const valorBR = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Formulário de lançar/editar: cliente (com busca), valor e data. */
function FormProgramado({ item, clientes, dataPadrao, aoFechar }: { item?: ItemProgramado; clientes: string[]; dataPadrao: string; aoFechar: () => void }) {
  const [estado, acao, pendente] = useActionState<Retorno, FormData>(salvarProgramado, null);
  useEffect(() => { if (estado?.ok) aoFechar(); }, [estado, aoFechar]);
  return (
    <form action={acao} className="grid gap-2 rounded-xl border border-blue-200 bg-blue-50/50 p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
      {item && <input type="hidden" name="id" value={item.id} />}
      <label className="text-xs font-medium text-slate-600">Cliente
        <input name="cliente" list="lista-clientes-prog" required defaultValue={item?.cliente} placeholder="Digite para buscar" className="input mt-1" autoFocus />
      </label>
      <label className="text-xs font-medium text-slate-600">Valor (R$)
        <input name="valor" required inputMode="decimal" defaultValue={item ? valorBR(item.valor) : ""} placeholder="14.780,00" className="input mt-1" />
      </label>
      <label className="text-xs font-medium text-slate-600">Data
        <input name="data" type="date" required defaultValue={item?.data ?? dataPadrao} className="input mt-1" />
      </label>
      <div className="flex gap-2">
        <button className="btn flex-1 sm:flex-none" disabled={pendente}>{pendente ? "Salvando..." : item ? "Salvar" : "Lançar"}</button>
        <button type="button" onClick={aoFechar} className="btn-sec">Cancelar</button>
      </div>
      <datalist id="lista-clientes-prog">{clientes.map((c) => <option key={c} value={c} />)}</datalist>
      {estado?.erro && <p className="text-sm text-red-600 sm:col-span-4">{estado.erro}</p>}
    </form>
  );
}

/** Lista do programado a faturar, com lançar, editar e cancelar no próprio lugar. */
export function ListaProgramado(props: {
  itens: ItemProgramado[]; clientes: string[]; hoje: string; editavel: boolean;
  faturado: number | null; meta: number | null; mesAtual: string; rotuloMes: string;
}) {
  const [editando, setEditando] = useState<string | null>(null); // id, "novo" ou null
  const fechar = () => setEditando(null);
  const doMes = props.itens.filter((p) => p.data.slice(0, 7) <= props.mesAtual).reduce((s, p) => s + p.valor, 0);
  const depois = props.itens.filter((p) => p.data.slice(0, 7) > props.mesAtual).reduce((s, p) => s + p.valor, 0);
  const total = props.faturado !== null ? props.faturado + doMes : null;

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold">Programado a faturar</h2>
          <p className="text-xs text-slate-500">{props.itens.length} {props.itens.length === 1 ? "lançamento" : "lançamentos"}{depois > 0 ? ` · ${brl(depois)} para os próximos meses` : ""}</p>
        </div>
        {props.editavel && editando !== "novo" && (
          <button onClick={() => setEditando("novo")} className="btn">+ Adicionar programado</button>
        )}
      </div>

      {editando === "novo" && <FormProgramado clientes={props.clientes} dataPadrao={props.hoje} aoFechar={fechar} />}

      <table className="tabela tabela-cards">
        <thead><tr><th>Cliente</th><th>Data</th><th>Vendedor</th><th className="text-right">Valor</th>{props.editavel && <th />}</tr></thead>
        <tbody>
          {props.itens.map((p) => editando === p.id ? (
            <tr key={p.id}><td colSpan={5} className="cheia py-2"><FormProgramado item={p} clientes={props.clientes} dataPadrao={props.hoje} aoFechar={fechar} /></td></tr>
          ) : (
            <tr key={p.id}>
              <td className="principal">{p.cliente}</td>
              <td data-label="Data" className={p.data < props.hoje ? "font-medium text-red-600" : ""} title={p.data < props.hoje ? "Data já passou e ainda não faturou" : undefined}>{ddmm(p.data)}</td>
              <td data-label="Vend.">{p.vendedor ?? "—"}</td>
              <td className="direita text-right font-semibold tabular-nums">{brl(p.valor)}</td>
              {props.editavel && (
                <td className="text-right whitespace-nowrap">
                  <button onClick={() => setEditando(p.id)} className="mr-3 text-sm font-medium text-blue-600 hover:underline">editar</button>
                  <form action={cancelarProgramado} className="inline"
                    onSubmit={(e) => { if (!confirm(`Cancelar o programado de ${p.cliente} (${brl(p.valor)})?`)) e.preventDefault(); }}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="text-sm text-slate-500 hover:text-red-600">cancelar</button>
                  </form>
                </td>
              )}
            </tr>
          ))}
          {props.itens.length === 0 && <tr><td colSpan={5} className="text-slate-500">Nada programado. {props.editavel && "Use “+ Adicionar programado”."}</td></tr>}
        </tbody>
      </table>

      {/* Soma como na foto diária: o total é só visão; o atingido continua sendo faturado ÷ meta */}
      <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-3">
        <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Programado de {props.rotuloMes}</div><div className="font-display text-lg font-extrabold tabular-nums">{brl(doMes)}</div></div>
        {props.faturado !== null && <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">+ Faturado</div><div className="font-display text-lg font-extrabold tabular-nums">{brl(props.faturado)}</div></div>}
        {total !== null && (
          <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">= Total até o momento</div>
            <div className="font-display text-lg font-extrabold tabular-nums text-blue-700">{brl(total)}</div>
            {props.meta ? <div className="text-xs text-slate-500">{(total / props.meta * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% da meta, só como visão (atingido é só o faturado)</div> : null}
          </div>
        )}
      </div>
    </section>
  );
}
