import { prisma } from "@/lib/db";
import { adicionarPessoa, excluirPessoa, salvarPessoa } from "./actions";

/** Cadastro de vendedores e técnicos (usado em /equipe e no Painel). */
export async function GestaoEquipe({ titulo = true, origem = "/equipe", msg }: { titulo?: boolean; origem?: string; msg?: string }) {
  const [pessoas, equipes] = await Promise.all([
    prisma.vendedor.findMany({ orderBy: [{ ativo: "desc" }, { tipo: "asc" }, { ordem: "asc" }, { nome: "asc" }], include: { usuario: { select: { email: true } } } }),
    prisma.equipe.findMany({ orderBy: { nome: "asc" } }),
  ]);

  const SelEquipe = ({ valor }: { valor?: string | null }) => (
    <select name="equipeId" defaultValue={valor ?? ""} className="input w-auto">
      <option value="">Sem equipe</option>
      {equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
    </select>
  );

  return (
    <div id="equipe" className="space-y-4">
      {titulo ? <h1 className="text-xl font-semibold sm:text-2xl">Vendedores e técnicos</h1> : <h2 className="text-lg font-semibold">Equipe: vendedores e técnicos</h2>}
      <p className="text-sm text-slate-600">
        Quem aparece como coluna na agenda da página inicial. A ordem define a posição da coluna. Para dar login a alguém, crie o usuário em Usuários.
      </p>

      {msg && <p role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{msg}</p>}

      <form action={adicionarPessoa} className="card grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        <label className="col-span-2 text-sm">Nome<input name="nome" required className="input mt-1" /></label>
        <label className="text-sm">Tipo
          <select name="tipo" className="input mt-1"><option value="TECNICO">Técnico</option><option value="VENDEDOR">Vendedor</option></select>
        </label>
        <label className="text-sm">Equipe<div className="mt-1"><SelEquipe /></div></label>
        <button className="btn">Adicionar</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="tabela tabela-cards">
          <thead><tr><th>Nome</th><th>Tipo</th><th>Equipe</th><th>Ordem</th><th>Ativo</th><th>Login</th><th /></tr></thead>
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.id}>
                <td colSpan={7} className="p-0">
                  <form action={salvarPessoa} className={`flex flex-wrap items-center gap-2 px-2 py-2 ${p.ativo ? "" : "bg-slate-50 opacity-60"}`}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="origem" value={origem} />
                    <input name="nome" defaultValue={p.nome} className="input w-full sm:w-40" />
                    <select name="tipo" defaultValue={p.tipo} className="input w-auto">
                      <option value="VENDEDOR">Vendedor</option><option value="TECNICO">Técnico</option>
                    </select>
                    <SelEquipe valor={p.equipeId} />
                    <input name="ordem" type="number" defaultValue={p.ordem} className="input w-20" />
                    <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="ativo" defaultChecked={p.ativo} /> ativo</label>
                    <span className="text-xs text-slate-500">{p.ativo ? (p.usuario?.email ?? "sem login") : "desativado (marque ativo e salve para voltar)"}</span>
                    <button className="btn-sec ml-auto">Salvar</button>
                    <button formAction={excluirPessoa} className="text-sm text-red-600 hover:underline"
                      title="Exclui; se já tiver vendas ou clientes, só desativa para não perder o histórico">Excluir</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
