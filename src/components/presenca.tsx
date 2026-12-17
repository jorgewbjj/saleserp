"use client";

import { useCallback, useEffect, useRef, type FocusEvent } from "react";

/** Quem está com a tela aberta agora (vem do /api/planejamento/ao-vivo). */
export interface PessoaPresente { id: string; nome: string; alvo: string | null }

// Cor fixa por pessoa (mesma pessoa = mesma cor em todas as telas)
const CORES = [
  { bola: "bg-blue-600", anel: "ring-blue-500", selo: "bg-blue-600 text-white" },
  { bola: "bg-emerald-600", anel: "ring-emerald-500", selo: "bg-emerald-600 text-white" },
  { bola: "bg-violet-600", anel: "ring-violet-500", selo: "bg-violet-600 text-white" },
  { bola: "bg-orange-500", anel: "ring-orange-400", selo: "bg-orange-500 text-white" },
  { bola: "bg-pink-600", anel: "ring-pink-500", selo: "bg-pink-600 text-white" },
  { bola: "bg-teal-600", anel: "ring-teal-500", selo: "bg-teal-600 text-white" },
  { bola: "bg-amber-600", anel: "ring-amber-500", selo: "bg-amber-600 text-white" },
  { bola: "bg-rose-600", anel: "ring-rose-500", selo: "bg-rose-600 text-white" },
  { bola: "bg-cyan-600", anel: "ring-cyan-500", selo: "bg-cyan-600 text-white" },
  { bola: "bg-indigo-600", anel: "ring-indigo-500", selo: "bg-indigo-600 text-white" },
];
export function corDe(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CORES[h % CORES.length];
}
const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "?") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
};
const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;

/**
 * Faixa sempre visível: "Ao vivo" + quem está na tela agora (bolinha com iniciais e nome),
 * e onde cada um está mexendo quando der para saber.
 */
export function BarraPresenca({ aoVivo, pessoas, eu, descreverAlvo }: {
  aoVivo: "conectando" | "ok" | "caiu";
  pessoas: PessoaPresente[];
  eu: string;
  /** Ex.: id da estratégia → nome do cliente. undefined = linha que esta pessoa não vê. */
  descreverAlvo?: (alvo: string) => string | undefined;
}) {
  // Eu primeiro, depois os outros em ordem alfabética
  const lista = [...pessoas].sort((a, b) => (a.id === eu ? -1 : b.id === eu ? 1 : a.nome.localeCompare(b.nome, "pt-BR")));
  const outros = lista.filter((p) => p.id !== eu).length;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className="flex items-center gap-1.5 text-slate-600">
        <span className={`size-2 rounded-full ${aoVivo === "ok" ? "animate-pulse bg-green-500" : aoVivo === "caiu" ? "bg-amber-500" : "bg-slate-300"}`} />
        {aoVivo === "ok" ? "Ao vivo" : aoVivo === "caiu" ? "Reconectando…" : "Conectando…"}
      </span>
      {aoVivo === "ok" && (
        <>
          <span className="text-slate-400">·</span>
          <span className="font-semibold text-slate-600">{outros === 0 ? "Só você nesta tela" : `${outros + 1} pessoas nesta tela:`}</span>
          <ul className="flex flex-wrap items-center gap-1.5" aria-label="Quem está nesta tela agora">
            {lista.map((p) => {
              const cor = corDe(p.id);
              const onde = p.alvo ? descreverAlvo?.(p.alvo) : undefined;
              return (
                <li key={p.id} title={`${p.nome}${p.id === eu ? " (você)" : ""}${p.alvo ? ` · editando${onde ? `: ${onde}` : ""}` : ""}`}
                  className={`flex max-w-[16rem] items-center gap-1 rounded-full bg-white py-0.5 pl-0.5 pr-2 shadow-sm ring-1 ${p.alvo ? cor.anel : "ring-slate-200"}`}>
                  <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${cor.bola}`}>{iniciais(p.nome)}</span>
                  <span className="truncate font-semibold text-slate-700">
                    {primeiroNome(p.nome)}{p.id === eu && <span className="font-normal text-slate-400"> (você)</span>}
                    {p.alvo && p.id !== eu && <span className="font-normal text-slate-500"> ✎ {onde ?? "editando"}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

/** Selo na linha que outra pessoa está editando agora. */
export function SeloEditando({ pessoas }: { pessoas: PessoaPresente[] }) {
  if (!pessoas.length) return null;
  const cor = corDe(pessoas[0].id);
  return (
    <span className={`absolute -top-2.5 left-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-bold shadow ${cor.selo}`}>
      ✎ {pessoas.map((p) => primeiroNome(p.nome)).join(", ")} editando…
    </span>
  );
}
export const anelEditando = (pessoas: PessoaPresente[]) => (pessoas.length ? `ring-2 ring-inset ${corDe(pessoas[0].id).anel}` : "");

/**
 * Avisa o servidor em que linha estou digitando. Use os retornos em onFocus/onBlur da linha
 * (o React propaga foco dos campos de dentro). Ao sair da linha espera um pouco, para pular
 * de um campo a outro da mesma linha sem piscar.
 */
export function useFocoAoVivo(ano: number, area: "planejamento" | "projetos" | "comerciais") {
  const atual = useRef<string | null>(null);
  const saida = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mandar = useCallback((alvo: string | null) => {
    if (atual.current === alvo) return;
    atual.current = alvo;
    fetch("/api/planejamento/ao-vivo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ano, area, alvo }), keepalive: true }).catch(() => {});
  }, [ano, area]);
  useEffect(() => () => { clearTimeout(saida.current); if (atual.current) mandar(null); }, [mandar]);
  return useCallback((id: string) => ({
    onFocus: () => { clearTimeout(saida.current); mandar(id); },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      clearTimeout(saida.current);
      saida.current = setTimeout(() => mandar(null), 600);
    },
  }), [mandar]);
}
