"use client";

/** Botão de excluir com confirmação. */
export function BotaoExcluir({ id, nome, acao, extra, pergunta }: {
  id: string; nome: string; acao: (f: FormData) => Promise<void>; extra?: Record<string, string>; pergunta?: string;
}) {
  return (
    <form action={acao} className="inline" onSubmit={(e) => { if (!confirm(pergunta ?? `Excluir o aniversário de ${nome}?`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className="text-xs text-slate-400 hover:text-red-600" aria-label={`Excluir ${nome}`}>✕</button>
    </form>
  );
}
