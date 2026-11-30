"use client";

import { useActionState } from "react";
import { enviarPdf } from "./actions";

export function FormularioImportacao() {
  const [estado, acao, pendente] = useActionState(enviarPdf, null);
  return (
    <form action={acao} className="card grid gap-3 md:grid-cols-4 md:items-end">
      <label className="text-sm">
        Relatório
        <select name="tipo" className="input mt-1">
          <option value="VENDAS_PRODUTO">Relatório de vendas por produto (diário ou período)</option>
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
      {estado?.erro && (
        <div className="space-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 md:col-span-4">
          <p>{estado.erro}</p>
          {estado.diagnostico && (
            <>
              <p className="text-slate-700">Baixe o texto que o sistema leu do PDF e me mande, para eu ajustar a leitura:</p>
              <button type="button" className="btn-sec"
                onClick={() => {
                  const url = URL.createObjectURL(new Blob([estado.diagnostico!], { type: "text/plain;charset=utf-8" }));
                  const a = document.createElement("a");
                  a.href = url; a.download = "diagnostico-leitura.txt"; a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}>
                Baixar texto lido (diagnóstico)
              </button>
            </>
          )}
        </div>
      )}
    </form>
  );
}
