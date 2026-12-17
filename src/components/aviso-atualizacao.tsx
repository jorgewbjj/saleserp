"use client";

import { useEffect, useState } from "react";
import { eErroDeVersaoAntiga, recarregarUmaVez } from "@/lib/atualizacao";

const MINHA_VERSAO = process.env.NEXT_PUBLIC_VERSAO ?? "";

/**
 * Avisa quando o sistema foi atualizado enquanto a tela estava aberta (a cada 2 min e ao voltar para a aba),
 * para a pessoa recarregar antes de clicar em algo e dar erro. Se o erro de versão antiga acontecer
 * fora da tela de erro (botão que chama o servidor), recarrega sozinho.
 */
export function AvisoAtualizacao() {
  const [nova, setNova] = useState(false);

  useEffect(() => {
    let parado = false;
    async function conferir() {
      if (parado || document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/versao", { cache: "no-store" });
        if (!r.ok) return;
        const { versao } = (await r.json()) as { versao?: string };
        if (versao && MINHA_VERSAO && versao !== MINHA_VERSAO) setNova(true);
      } catch {
        // sem rede ou servidor reiniciando: tenta de novo depois
      }
    }
    const t = setInterval(conferir, 120_000);
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener("focus", conferir);

    function aoFalhar(ev: PromiseRejectionEvent | ErrorEvent) {
      const erro = "reason" in ev ? ev.reason : ev.error ?? ev.message;
      if (eErroDeVersaoAntiga(erro) && !recarregarUmaVez()) setNova(true);
    }
    window.addEventListener("unhandledrejection", aoFalhar);
    window.addEventListener("error", aoFalhar);
    return () => {
      parado = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", conferir);
      window.removeEventListener("focus", conferir);
      window.removeEventListener("unhandledrejection", aoFalhar);
      window.removeEventListener("error", aoFalhar);
    };
  }, []);

  if (!nova) return null;
  return (
    <div className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg lg:bottom-6">
      <span className="flex-1">O sistema foi atualizado. Recarregue para continuar sem erro.</span>
      <button onClick={() => window.location.reload()} className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold hover:bg-blue-500">
        Recarregar
      </button>
    </div>
  );
}
