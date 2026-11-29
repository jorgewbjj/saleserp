"use client";

import { useActionState } from "react";
import { enviarPdf } from "./actions";

export function FormularioImportacao() {
  const [estado, acao, pendente] = useActionState(enviarPdf, null);
  return (
    <form action={acao} className="card grid gap-3 sm:grid-cols-4 sm:items-end">
      <label className="text-sm">
        Relatório
        <select name="tipo" className="input mt-1">
          <option value="VENDAS_PRODUTO">Relatório diário de vendas por produto</option>
          <option value="FATURAMENTO">Faturamento (notas emitidas)</option>
          <option value="PROGRAMACAO">Programado</option>
          <option value="CLIENTES">Clientes</option>
        </select>
      </label>
      <label className="text-sm">
        Ano (para datas sem ano)
        <input name="ano" type="number" defaultValue={new Date().getFullYear()} className="input mt-1" />
      </label>
      <label className="text-sm">
        Arquivo PDF
        <input name="arquivo" type="file" accept="application/pdf" required className="input mt-1" />
      </label>
      <button className="btn justify-center" disabled={pendente}>{pendente ? "Lendo PDF..." : "Gerar prévia"}</button>
      {estado?.erro && <p className="text-sm text-red-600 sm:col-span-4">{estado.erro}</p>}
    </form>
  );
}
