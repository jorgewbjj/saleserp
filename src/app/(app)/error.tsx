"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Em vez da tela branca de erro: explica, mostra o código e deixa tentar de novo. */
export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      <h1 className="text-xl font-extrabold">Algo deu errado nesta tela</h1>
      <p className="text-sm text-slate-600">
        Tente de novo. Se continuar, me mande um print desta mensagem.
      </p>
      <p className="break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
        {error.message || "Erro sem mensagem"}{error.digest ? ` · código ${error.digest}` : ""}
      </p>
      <div className="flex justify-center gap-2">
        <button onClick={() => reset()} className="btn">Tentar de novo</button>
        <Link href="/importar" className="btn-sec">Ir para Importar</Link>
      </div>
    </div>
  );
}
