"use client";

import { useState } from "react";

const dd = (n: number) => String(n).padStart(2, "0");

export interface GrupoPrevia {
  i: number; empresa: string; tipo: "normal" | "ex" | "sem" | "interna";
  pessoas: { nome: string; dia: number; mes: number }[];
  sugestao: "exato" | "provavel" | "duvida" | "nenhum";
  cliente: string; opcoes: string[]; marcado: boolean;
}

const ROTULO_TIPO = { ex: "ex-funcionário / sem vínculo", sem: "sem empresa na planilha", interna: "equipe interna", normal: "" };

/** Uma empresa da planilha: marcar para importar e escolher a empresa cadastrada correspondente. */
export function LinhaGrupo({ g }: { g: GrupoPrevia }) {
  const [marcado, setMarcado] = useState(g.marcado);
  const [cliente, setCliente] = useState(g.cliente);
  const conhecido = g.opcoes.includes(cliente) || (g.sugestao !== "nenhum" && cliente === g.cliente);
  const aviso = !cliente.trim() ? "escolha a empresa" : g.sugestao === "duvida" && cliente === g.cliente ? `confira: também pode ser ${g.opcoes.filter((o) => o !== cliente).join(" ou ")}`
    : g.sugestao === "nenhum" && cliente === g.cliente && g.tipo !== "normal" ? `"${cliente}" ainda não existe: será cadastrada`
    : g.sugestao === "nenhum" && cliente === g.cliente ? "não achei no cadastro: marcando, cadastra como empresa nova" : "";
  return (
    <div className={`border-t border-slate-100 px-3 py-2 sm:px-4 ${marcado ? "" : "bg-slate-50/70"}`}>
      <div className="flex items-start gap-2">
        <input type="checkbox" name={`g${g.i}`} value="1" checked={marcado} onChange={(e) => setMarcado(e.target.checked)} className="mt-1 size-4 shrink-0" aria-label={`Importar ${g.empresa || "sem empresa"}`} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-bold uppercase">{g.empresa || "(sem empresa)"}</span>
            <span className="text-xs text-slate-500">{g.pessoas.length} {g.pessoas.length === 1 ? "pessoa" : "pessoas"}</span>
            {g.tipo !== "normal" && <span className="rounded bg-slate-200 px-1.5 text-[11px] font-semibold text-slate-600">{ROTULO_TIPO[g.tipo]}</span>}
          </div>
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-xs text-slate-400">→</span>
            <input name={`c${g.i}`} value={cliente} list="aniv-clientes" placeholder="Empresa cadastrada (busque ou digite)" maxLength={160}
              onChange={(e) => { setCliente(e.target.value); if (e.target.value.trim()) setMarcado(true); }}
              className={`input h-8 min-w-0 flex-1 py-1 text-sm ${conhecido && !aviso ? "border-emerald-300" : aviso ? "border-amber-300" : ""}`} />
          </div>
          {aviso && <p className="text-xs text-amber-700">{aviso}</p>}
          <details className="text-xs text-slate-600">
            <summary className="cursor-pointer text-slate-400">ver pessoas</summary>
            <p className="mt-1 leading-relaxed">{g.pessoas.map((p) => `${p.nome} (${dd(p.dia)}/${dd(p.mes)})`).join(" · ")}</p>
          </details>
        </div>
      </div>
    </div>
  );
}
