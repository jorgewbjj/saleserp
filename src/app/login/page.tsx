"use client";

import { useActionState } from "react";
import { entrar } from "./actions";

export default function Login() {
  const [estado, acao, pendente] = useActionState(entrar, null);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/sales-erp-horizontal.svg" alt="Sales ERP" className="h-11 w-auto" />
          <p className="font-display text-lg font-bold text-slate-900">Venda com clareza.</p>
        </div>
        <form action={acao} className="card space-y-4 sm:p-6">
          <label className="block text-sm font-medium">
            Login ou e-mail
            <input name="email" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required className="input mt-1" autoComplete="username" />
          </label>
          <label className="block text-sm font-medium">
            Senha
            <input name="senha" type="password" required className="input mt-1" autoComplete="current-password" />
          </label>
          {estado?.erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{estado.erro}</p>}
          <button className="btn w-full justify-center" disabled={pendente}>
            {pendente ? "Entrando..." : "Entrar"}
          </button>
        </form>
      </div>
    </main>
  );
}
