import type { Papel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { NOME_PAPEL, PERMISSOES, permissoesEfetivas } from "@/lib/rbac";
import { criarUsuario, excluirUsuario, redefinirSenha, salvarUsuario } from "./actions";
import { BotaoExcluirUsuario } from "./botao-excluir";

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { usuario: eu } = await exigir("usuario.gerenciar");
  const sp = await searchParams;
  const usuarios = await prisma.usuario.findMany({ where: { excluidoEm: null }, orderBy: [{ papel: "asc" }, { nome: "asc" }], include: { vendedor: true } });
  const perms = Object.entries(PERMISSOES);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold sm:text-[28px]">Usuários e permissões</h1>
      <p className="text-sm text-slate-600">
        O papel define o pacote padrão. Marque ou desmarque permissões para abrir exceções a um usuário. Para alguém ver os números da empresa toda (e não só a própria carteira), marque “Ver os números da empresa toda”. Toda mudança fica na auditoria.
      </p>
      {sp.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok.slice(0, 200)}</p>}
      {sp.erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.erro.slice(0, 200)}</p>}

      <details className="card group" open={!!sp.erro}>
        <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
          + Novo usuário
          <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
        </summary>
        <form action={criarUsuario} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_auto_1fr_auto] lg:items-end">
          <label className="text-xs font-medium text-slate-600">Nome
            <input name="nome" required maxLength={120} placeholder="Ex.: Filial Sul" className="input mt-1" />
          </label>
          <label className="text-xs font-medium text-slate-600">Login
            <input name="email" required maxLength={120} placeholder="ex.: haniersul" autoCapitalize="none" autoCorrect="off" className="input mt-1" />
          </label>
          <label className="text-xs font-medium text-slate-600">Papel
            <select name="papel" defaultValue="VENDEDOR" className="input mt-1 w-auto">
              {(Object.keys(NOME_PAPEL) as Papel[]).map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">Senha <span className="font-normal text-slate-400">(mín. 8)</span>
            <input name="senha" type="password" required minLength={8} autoComplete="new-password" className="input mt-1" />
          </label>
          <button className="btn">Criar</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">Login sem @ vira login@hanier.local. Administrador vê e edita tudo.</p>
      </details>

      {usuarios.map((u) => {
        const ef = permissoesEfetivas(u);
        return (
          <form key={u.id} action={salvarUsuario} className="card space-y-3">
            <input type="hidden" name="id" value={u.id} />
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-48">
                <div className="font-medium">{u.nome}</div>
                <div className="text-xs text-slate-500">{u.email}{u.vendedor ? ` · carteira ${u.vendedor.codigo}` : ""}</div>
                {u.papel !== "ADMIN" && !ef.has("dados.empresa_toda") && !u.vendedor && (
                  <div className="text-xs text-amber-700">Sem carteira ligada e sem “empresa toda”: não vê nenhum valor.</div>
                )}
              </div>
              <select name="papel" defaultValue={u.papel} className="input w-auto">
                {(Object.keys(NOME_PAPEL) as Papel[]).map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
              </select>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="ativo" defaultChecked={u.ativo} /> Ativo</label>
              <div className="ml-auto flex items-center gap-1">
                {u.id !== eu.id && <BotaoExcluirUsuario nome={u.nome} acao={excluirUsuario} />}
                <button className="btn">Salvar</button>
              </div>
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
            <details>
              <summary className="cursor-pointer text-sm text-slate-600">Trocar senha</summary>
              <div className="mt-2 flex gap-2">
                <input name="senha" type="password" minLength={8} autoComplete="new-password" placeholder="Nova senha (mín. 8)" aria-label={`Nova senha de ${u.nome}`} className="input max-w-64" />
                <button formAction={redefinirSenha} className="btn-sec">Salvar senha</button>
              </div>
            </details>
          </form>
        );
      })}
    </div>
  );
}
