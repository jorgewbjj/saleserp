"use client";

/** Botão de excluir com confirmação. */
export function BotaoExcluir({ id, nome, acao }: { id: string; nome: string; acao: (f: FormData) => Promise<void> }) {
  return (
    <form action={acao} className="inline" onSubmit={(e) => { if (!confirm(`Excluir o aniversário de ${nome}?`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-slate-400 hover:text-red-600" aria-label={`Excluir ${nome}`}>✕</button>
    </form>
  );
}
