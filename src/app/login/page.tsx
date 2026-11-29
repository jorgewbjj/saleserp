"use client";

import { useActionState } from "react";
import { entrar } from "./actions";

export default function Login() {
  const [estado, acao, pendente] = useActionState(entrar, null);
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={acao} className="card w-full max-w-sm space-y-4">
        <h1 className="text-xl font-semibold">Hanier ERP</h1>
        <label className="block text-sm">
          E-mail
          <input name="email" type="email" required className="input mt-1" autoComplete="username" />
        </label>
        <label className="block text-sm">
          Senha
          <input name="senha" type="password" required className="input mt-1" autoComplete="current-password" />
        </label>
        {estado?.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
        <button className="btn w-full justify-center" disabled={pendente}>
          {pendente ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </main>
  );
}
