"use client";

import { useActionState } from "react";
import { adicionarProgramado, type Retorno } from "./acoes-programacao";

function Aviso({ estado }: { estado: Retorno }) {
  if (!estado) return null;
  return <p className={`text-sm ${estado.erro ? "text-red-600" : "text-green-700"}`}>{estado.erro ?? estado.ok}</p>;
}

export function FormProgramado(props: { vendedores: { id: string; nome: string }[]; clientes: string[]; dataPadrao: string }) {
  const [estado, acao, pendente] = useActionState(adicionarProgramado, null);
  return (
    <form action={acao} className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
      <input name="cliente" list="lista-clientes-prog" required placeholder="Cliente" className="input sm:col-span-2" />
      <datalist id="lista-clientes-prog">{props.clientes.map((c) => <option key={c} value={c} />)}</datalist>
      <input name="data" type="date" required defaultValue={props.dataPadrao} className="input" />
      <input name="valor" required inputMode="decimal" placeholder="Valor (ex.: 14.780,00)" className="input" />
      <select name="vendedorId" className="input">
        <option value="">Vendedor do cliente</option>
        {props.vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
      </select>
      <button className="btn justify-center" disabled={pendente}>{pendente ? "Salvando..." : "Lançar programado"}</button>
      <div className="sm:col-span-2"><Aviso estado={estado} /></div>
    </form>
  );
}
