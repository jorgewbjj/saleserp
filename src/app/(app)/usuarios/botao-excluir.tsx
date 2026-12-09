"use client";

/** Botão "Excluir" dentro do formulário do usuário, com confirmação. */
export function BotaoExcluirUsuario({ nome, acao }: { nome: string; acao: (f: FormData) => Promise<void> }) {
  return (
    <button
      formAction={acao}
      formNoValidate
      onClick={(e) => { if (!confirm(`Excluir o usuário ${nome}? Ele perde o acesso ao sistema. Esta ação não pode ser desfeita.`)) e.preventDefault(); }}
      className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
    >
      Excluir
    </button>
  );
}
