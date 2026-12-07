"use client";

import { useActionState } from "react";
import { previaAniversarios } from "./importar";

type Estado = Awaited<ReturnType<typeof previaAniversarios>>;
async function enviar(a: Estado, f: FormData): Promise<Estado> {
  try { return await previaAniversarios(a, f); } catch (e) {
    if (e instanceof TypeError) return { erro: "A conexão caiu durante o envio. Tente de novo." };
    throw e;
  }
}

/** "Importar planilha": envia a lista de aniversários em Excel e abre a prévia. */
export function ImportarAniversarios() {
  const [estado, acao, pendente] = useActionState(enviar, null);
  return (
    <details className="card group" open={!!estado?.erro}>
      <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
        ⇪ Importar lista de aniversários (Excel)
        <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
      </summary>
      <form action={acao} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex-1 text-xs font-medium text-slate-600">Planilha com as colunas Empresa, Contato e Data
          <input name="arquivo" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="input mt-1" />
        </label>
        <button className="btn" disabled={pendente}>{pendente ? "Lendo planilha..." : "Ver prévia"}</button>
      </form>
      <p className="mt-2 text-xs text-slate-500">Nada é gravado antes de você conferir as empresas. Quem já está cadastrado na mesma empresa não é duplicado.</p>
      {estado?.erro && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{estado.erro}</p>}
    </details>
  );
}
