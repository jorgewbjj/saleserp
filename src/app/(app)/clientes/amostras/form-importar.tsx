"use client";

import { useActionState } from "react";
import { previaAmostras } from "./importar";

type Estado = Awaited<ReturnType<typeof previaAmostras>>;
async function enviar(a: Estado, f: FormData): Promise<Estado> {
  try { return await previaAmostras(a, f); } catch (e) {
    if (e instanceof TypeError) return { erro: "A conexão caiu durante o envio. Tente de novo." };
    throw e;
  }
}

/** Botão "Importar relatório": envia o PDF de amostras e abre a prévia. */
export function ImportarAmostras() {
  const [estado, acao, pendente] = useActionState(enviar, null);
  return (
    <details className="card group" open={!!estado?.erro}>
      <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
        ⇪ Importar relatório de amostras (PDF)
        <span className="text-xs text-slate-400 group-open:rotate-180">▾</span>
      </summary>
      <form action={acao} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex-1 text-xs font-medium text-slate-600">Relatório de solicitações de amostra (ou o de acompanhamento por cliente, tipo CFOP: amostras)
          <input name="arquivo" type="file" accept="application/pdf" required className="input mt-1" />
        </label>
        <button className="btn" disabled={pendente}>{pendente ? "Lendo PDF..." : "Ver prévia"}</button>
      </form>
      <p className="mt-2 text-xs text-slate-500">Nada é gravado antes de você conferir. Amostra que já existe não é duplicada: é atualizada (situação e resultado).</p>
      {estado?.erro && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{estado.erro}</p>}
    </details>
  );
}
