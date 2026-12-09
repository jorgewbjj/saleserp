"use client";

import { Fragment, useActionState, useEffect, useState } from "react";
import { BuscaEmpresa } from "@/components/busca-empresa";
import { cancelarProgramado, salvarProgramado, type Retorno } from "./acoes-programacao";
import { agruparProgramado } from "@/lib/programado-grupos";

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
      <div className="text-xs font-medium text-slate-600">Cliente
        <BuscaEmpresa className="mt-1" modo="nome" name="cliente" obrigatorio autoFocus={!item} valor={item?.cliente}
          opcoes={clientes.map((c) => ({ id: c, nome: c }))} placeholder="Digite para buscar o cliente" />
      </div>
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
      {estado?.erro && <p className="text-sm text-red-600 sm:col-span-4">{estado.erro}</p>}
    </form>
  );
}

/** Tabela do programado a faturar, no formato da foto diária: cliente, data, valor e total.
 *  Pedidos do mesmo cliente no mesmo mês viram uma linha só (soma); tocar nela abre os pedidos.
 *  Toque num pedido para editar ou cancelar. */
export function ListaProgramado(props: {
  itens: ItemProgramado[]; clientes: string[]; hoje: string; editavel: boolean;
  mesAtual: string; rotuloMes: string;
}) {
  const [editando, setEditando] = useState<string | null>(null); // id, "novo" ou null
  const fechar = () => setEditando(null);
  const doMes = props.itens.filter((p) => p.data.slice(0, 7) <= props.mesAtual).reduce((s, p) => s + p.valor, 0);
  const depois = props.itens.filter((p) => p.data.slice(0, 7) > props.mesAtual).reduce((s, p) => s + p.valor, 0);
  const grupos = agruparProgramado(props.itens);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const alternar = (chave: string) => setAbertos((a) => { const n = new Set(a); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
  const linhaEdicao = (p: ItemProgramado, chave: string) => (
    <tr key={chave}><td colSpan={3} className="space-y-2 border-b border-slate-200 p-2">
      <FormProgramado item={p} clientes={props.clientes} dataPadrao={props.hoje} aoFechar={fechar} />
      <form action={cancelarProgramado} className="text-right"
        onSubmit={(e) => { if (!confirm(`Cancelar o programado de ${p.cliente} (${brl(p.valor)})?`)) e.preventDefault(); }}>
        <input type="hidden" name="id" value={p.id} />
        <button className="text-sm font-medium text-red-600 hover:underline">Cancelar este programado</button>
      </form>
    </td></tr>
  );

  return (
    <section className="card overflow-hidden p-0">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 sm:px-4">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">Prog.</h2>
        {props.editavel && editando !== "novo" && (
          <button onClick={() => setEditando("novo")} className="btn min-h-9 px-3 py-1 text-sm">+ Adicionar</button>
        )}
      </div>

      {editando === "novo" && <div className="p-2"><FormProgramado clientes={props.clientes} dataPadrao={props.hoje} aoFechar={fechar} /></div>}

      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup><col /><col className="w-16 sm:w-24" /><col className="w-[136px] sm:w-44" /></colgroup>
        <tbody>
          {grupos.map((g) => {
            const varios = g.pedidos.length > 1;
            const aberto = varios && abertos.has(g.chave);
            const unico = g.pedidos[0];
            if (!varios && editando === unico.id) return linhaEdicao(unico, g.chave);
            const atrasado = g.data < props.hoje;
            const clicavel = varios || props.editavel;
            return (
              <Fragment key={g.chave}>
                <tr onClick={clicavel ? () => (varios ? alternar(g.chave) : setEditando(unico.id)) : undefined}
                  aria-expanded={varios ? aberto : undefined}
                  className={`border-b border-slate-100 ${clicavel ? "cursor-pointer active:bg-blue-50 hover:bg-slate-50" : ""} ${aberto ? "bg-slate-50" : ""}`}>
                  <td className="truncate px-3 py-2 sm:px-4">
                    {varios && <span className={`mr-1 inline-block text-[10px] text-slate-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▶</span>}
                    <span className="font-semibold uppercase text-slate-900">{g.cliente}</span>
                    {varios && <span className="ml-1.5 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">{g.pedidos.length} pedidos</span>}
                    {g.vendedor && <span className="ml-1.5 text-xs text-slate-400">{g.vendedor}</span>}
                  </td>
                  <td className={`px-1 py-2 text-center tabular-nums ${atrasado ? "font-semibold text-red-600" : "text-slate-700"}`}
                    title={atrasado ? "Data já passou e ainda não faturou" : g.data !== g.dataFinal ? `De ${ddmm(g.data)} a ${ddmm(g.dataFinal)}` : undefined}>
                    {ddmm(g.data)}{g.data !== g.dataFinal && <span className="text-xs text-slate-400">+</span>}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums sm:px-4">{brl(g.valor)}</td>
                </tr>
                {aberto && g.pedidos.map((p) => editando === p.id ? linhaEdicao(p, p.id) : (
                  <tr key={p.id} onClick={props.editavel ? () => setEditando(p.id) : undefined}
                    className={`border-b border-slate-100 bg-slate-50/60 text-xs ${props.editavel ? "cursor-pointer active:bg-blue-50 hover:bg-slate-100" : ""}`}>
                    <td className="truncate py-1.5 pl-8 pr-3 text-slate-500 sm:pl-9">{p.vendedor && p.vendedor !== g.vendedor ? p.vendedor : "pedido"}</td>
                    <td className={`px-1 py-1.5 text-center tabular-nums ${p.data < props.hoje ? "font-semibold text-red-600" : "text-slate-500"}`}>{ddmm(p.data)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-600 sm:px-4">{brl(p.valor)}</td>
                  </tr>
                ))}
              </Fragment>
            );
          })}
          {props.itens.length === 0 && <tr><td colSpan={3} className="px-3 py-3 text-slate-500 sm:px-4">Nada programado.</td></tr>}
        </tbody>
        <tfoot>
          <tr className="bg-blue-50">
            <td colSpan={2} className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600 sm:px-4">Total {props.rotuloMes}</td>
            <td className="px-3 py-2 text-right font-display font-extrabold tabular-nums text-blue-700 sm:px-4">{brl(doMes)}</td>
          </tr>
          {depois > 0 && (
            <tr><td colSpan={2} className="px-3 py-1.5 text-xs text-slate-500 sm:px-4">Próximos meses</td>
              <td className="px-3 py-1.5 text-right text-xs tabular-nums text-slate-500 sm:px-4">{brl(depois)}</td></tr>
          )}
        </tfoot>
      </table>
      {props.editavel && props.itens.length > 0 && <p className="px-3 py-2 text-xs text-slate-400 sm:px-4">{grupos.some((g) => g.pedidos.length > 1) ? "Toque no cliente com vários pedidos para ver cada um. " : ""}Toque numa linha para editar ou cancelar.</p>}
    </section>
  );
}
