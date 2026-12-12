import Link from "next/link";
import { comEscopo, ESCOPO_SISTEMA } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { nomeCliente } from "@/lib/nome-curto";
import { chaveCliente } from "@/lib/grupos-cliente";
import { BuscaEmpresa } from "@/components/busca-empresa";
import { AbasClientes } from "../abas";
import { adicionarAoGrupo, tirarDoGrupo } from "./acoes";

/** Grupos de clientes: razões sociais diferentes que são a mesma empresa e devem ser somadas juntas. */
export default async function GruposClientes({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  await exigir("carteira.transferir");
  const sp = await searchParams;
  const todos = await comEscopo(ESCOPO_SISTEMA, (tx) => tx.cliente.findMany({
    select: { id: true, codigo: true, razaoSocial: true, nomeCurto: true, grupo: true }, orderBy: { razaoSocial: "asc" },
  }));
  const grupos = new Map<string, { nome: string; membros: typeof todos }>();
  for (const c of todos) {
    if (!c.grupo) continue;
    const k = chaveCliente(c);
    const g = grupos.get(k) ?? { nome: c.grupo, membros: [] };
    g.membros.push(c);
    grupos.set(k, g);
  }
  const lista = [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome));

  return (
    <div className="space-y-4">
      <AbasClientes atual="clientes" />
      <div>
        <h1 className="text-xl font-extrabold sm:text-[28px]">Grupos de clientes</h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Clientes do mesmo grupo são a mesma empresa com razões sociais diferentes. No Planejamento eles viram um cartão só, com o
          faturado somado, e no ranking de clientes da tela Vendas aparecem numa linha só. A importação não muda: cada razão social continua guardada separada.
        </p>
      </div>
      {sp.ok && <p className="text-sm text-emerald-700">Cliente colocado no grupo {sp.ok}.</p>}
      {sp.erro && <p className="text-sm text-red-600">Escolha o cliente e digite o nome do grupo.</p>}

      <form action={adicionarAoGrupo} className="card grid gap-2 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
        <label className="block text-sm font-semibold">Cliente
          <BuscaEmpresa name="clienteId" obrigatorio placeholder="Digite o nome do cliente"
            opcoes={todos.map((c) => ({ id: c.id, nome: nomeCliente(c), codigo: c.codigo, completo: c.razaoSocial }))} />
        </label>
        <label className="block text-sm font-semibold">Grupo
          <input name="grupo" required maxLength={60} list="grupos-existentes" placeholder="Nome do grupo" className="input mt-1 w-full" />
          <datalist id="grupos-existentes">{lista.map((g) => <option key={g.nome} value={g.nome} />)}</datalist>
        </label>
        <button className="btn">Pôr no grupo</button>
      </form>

      {lista.length === 0 && <p className="card text-sm text-slate-500">Nenhum grupo ainda. Escolha um cliente, digite o nome do grupo e repita para os outros clientes do mesmo grupo.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {lista.map((g) => (
          <section key={g.nome} className="card space-y-2">
            <h2 className="font-extrabold">{g.nome} <span className="text-sm font-normal text-slate-500">· {g.membros.length} {g.membros.length === 1 ? "cliente" : "clientes"}</span></h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {g.membros.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
                  <Link href={`/clientes/${c.id}`} className="min-w-0 truncate text-blue-800 hover:underline">
                    <span className="text-slate-400">{c.codigo} </span>{nomeCliente(c)}
                  </Link>
                  <form action={tirarDoGrupo}>
                    <input type="hidden" name="clienteId" value={c.id} />
                    <button className="rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-red-50 hover:text-red-600">Tirar</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
