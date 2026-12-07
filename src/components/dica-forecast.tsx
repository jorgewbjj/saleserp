"use client";

import { useEffect, useRef, useState } from "react";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Valor do forecast automático; parando o mouse 1 s em cima (ou tocando, no celular)
 * mostra o forecast pelo cálculo manual: faturado ÷ dias úteis passados × dias úteis do mês.
 */
export function DicaForecast({ texto, faturado, decorridos, total, meta }: {
  texto: string; faturado: number; decorridos: number; total: number; meta: number;
}) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const aberta = pos !== null;
  const abrir = () => { const r = raiz.current?.getBoundingClientRect(); if (!r) return; const right = Math.max(8, window.innerWidth - r.right);
    // Perto do rodapé (barra do celular) abre para cima
    setPos(r.bottom > window.innerHeight * 0.55 ? { bottom: window.innerHeight - r.top + 6, right } : { top: r.bottom + 6, right }); };
  const setAberta = (v: boolean) => (v ? abrir() : setPos(null));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const raiz = useRef<HTMLSpanElement>(null);
  const toque = useRef(false);

  useEffect(() => {
    if (!aberta) return;
    const fora = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setPos(null); };
    const fechar = () => setPos(null);
    document.addEventListener("pointerdown", fora);
    window.addEventListener("scroll", fechar, true);
    return () => { document.removeEventListener("pointerdown", fora); window.removeEventListener("scroll", fechar, true); };
  }, [aberta]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const parar = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const linear = decorridos > 0 ? (faturado / decorridos) * total : null;
  const porDia = decorridos > 0 ? faturado / decorridos : null;

  return (
    <span
      ref={raiz}
      className="relative inline-block cursor-help border-b border-dotted border-slate-400"
      onPointerEnter={(e) => { if (e.pointerType !== "mouse") return; parar(); timer.current = setTimeout(() => setAberta(true), 1000); }}
      onPointerLeave={(e) => { if (e.pointerType !== "mouse") return; parar(); setAberta(false); }}
      onPointerDown={(e) => { toque.current = e.pointerType !== "mouse"; }}
      onClick={() => { if (toque.current) setAberta(!aberta); }}
    >
      {texto}
      {aberta && (
        <span role="tooltip" style={pos ?? undefined} className="fixed z-50 block w-64 max-w-[calc(100vw-16px)] rounded-lg border border-slate-200 bg-white p-3 text-left text-xs font-normal text-slate-600 shadow-lg">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">Forecast pelo cálculo manual</span>
          {linear === null ? (
            <span className="mt-1 block">Ainda não há dia útil passado no mês.</span>
          ) : (
            <>
              <span className="mt-1 block font-display text-base font-extrabold tabular-nums text-slate-900">{brl(linear)}</span>
              {meta > 0 && <span className="block tabular-nums text-slate-500">{(linear / meta * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da meta</span>}
              <span className="mt-2 block border-t border-slate-100 pt-2 tabular-nums leading-relaxed">
                {brl(faturado)} faturado ÷ {decorridos} d.u. passados<br />
                = {brl(porDia!)} por dia útil<br />
                × {total} d.u. do mês = <b className="text-slate-800">{brl(linear)}</b>
              </span>
            </>
          )}
        </span>
      )}
    </span>
  );
}
