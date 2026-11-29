import type { Papel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { NOME_PAPEL, PERMISSOES, permissoesEfetivas } from "@/lib/rbac";
import { salvarUsuario } from "./actions";

export default async function Usuarios() {
  await exigir("usuario.gerenciar");
  const usuarios = await prisma.usuario.findMany({ orderBy: [{ papel: "asc" }, { nome: "asc" }], include: { vendedor: true } });
  const perms = Object.entries(PERMISSOES);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold sm:text-[28px]">Usuários e permissões</h1>
      <p className="text-sm text-slate-600">
        O papel define o pacote padrão. Marque ou desmarque permissões para abrir exceções a um usuário. Toda mudança fica na auditoria.
      </p>
      {usuarios.map((u) => {
        const ef = permissoesEfetivas(u);
        return (
          <form key={u.id} action={salvarUsuario} className="card space-y-3">
            <input type="hidden" name="id" value={u.id} />
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-48">
                <div className="font-medium">{u.nome}</div>
                <div className="text-xs text-slate-500">{u.email}{u.vendedor ? ` · carteira ${u.vendedor.codigo}` : ""}</div>
              </div>
              <select name="papel" defaultValue={u.papel} className="input w-auto">
                {(Object.keys(NOME_PAPEL) as Papel[]).map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
              </select>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="ativo" defaultChecked={u.ativo} /> Ativo</label>
              <button className="btn ml-auto">Salvar</button>
            </div>
            <details>
              <summary className="cursor-pointer text-sm text-slate-600">Permissões ({ef.size})</summary>
              <div className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {perms.map(([k, desc]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="perm" value={k} defaultChecked={ef.has(k as keyof typeof PERMISSOES)} />
                    {desc}
                  </label>
                ))}
              </div>
            </details>
          </form>
        );
      })}
    </div>
  );
}
