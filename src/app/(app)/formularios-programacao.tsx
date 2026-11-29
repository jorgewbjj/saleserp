"use client";

import { useActionState } from "react";
import { adicionarAgenda, adicionarProgramado, type Retorno } from "./acoes-programacao";

function Aviso({ estado }: { estado: Retorno }) {
  if (!estado) return null;
  return <p className={`text-sm ${estado.erro ? "text-red-600" : "text-green-700"}`}>{estado.erro ?? estado.ok}</p>;
}

export function FormAgenda(props: {
  pessoas: { id: string; nome: string; tipo: string }[];
  dias: { chave: string; rotulo: string; util: boolean }[];
  clientes: string[];
}) {
  const [estado, acao, pendente] = useActionState(adicionarAgenda, null);
  return (
    <form action={acao} className="card space-y-3">
      <h2 className="font-medium">Alocar na agenda</h2>
      <div className="grid gap-3 md:grid-cols-[200px_1fr_auto] md:items-end">
        <label className="text-sm">
          Pessoa
          <select name="pessoaId" className="input mt-1" required>
            {props.pessoas.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}{p.tipo === "TECNICO" ? " (técnico)" : ""}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Empresa ou atividade
          <input name="descricao" list="lista-clientes" required maxLength={120} placeholder="Ex.: Malwee, Escritório, Folga" className="input mt-1" />
          <datalist id="lista-clientes">{props.clientes.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <button className="btn justify-center" disabled={pendente}>{pendente ? "Salvando..." : "Adicionar"}</button>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        {props.dias.map((d) => (
          <label key={d.chave} className={`flex items-center gap-1 ${d.util ? "" : "text-slate-400"}`}>
            <input type="checkbox" name="dia" value={d.chave} /> {d.rotulo}
          </label>
        ))}
      </div>
      <Aviso estado={estado} />
    </form>
  );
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
