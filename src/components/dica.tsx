"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Mostra a explicação de cálculo de qualquer elemento com `data-dica="texto"` (helper `dica()` em lib/explicacoes):
 * - computador: parar o mouse em cima (~0,35 s);
 * - celular/tablet: tocar (o 1º toque mostra; tocar de novo ou fora fecha).
 * Um único ouvinte global (montado no layout) atende a página toda, então dá para usar
 * em tabelas grandes e em componentes do servidor sem custo extra. Use \\n para quebrar linha.
 */

type Aberta = { el: Element; texto: string; top?: number; bottom?: number; left: number };

const LARGURA = 272;

function posicionar(el: Element, texto: string): Aberta {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - LARGURA / 2), Math.max(8, vw - LARGURA - 8));
  // Perto do rodapé (barra do celular) abre para cima
  return r.bottom > vh * 0.6 ? { el, texto, bottom: vh - r.top + 6, left } : { el, texto, top: r.bottom + 6, left };
}

export function DicaGlobal() {
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const atual = useRef<Aberta | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const definir = (a: Aberta | null) => { atual.current = a; setAberta(a); };
    const parar = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
    const alvo = (t: EventTarget | null) => (t instanceof Element ? t.closest("[data-dica]") : null);

    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = alvo(e.target);
      if (!el || el === atual.current?.el) return;
      parar();
      timer.current = setTimeout(() => { const t = el.getAttribute("data-dica"); if (t && el.isConnected) definir(posicionar(el, t)); }, 350);
    };
    const out = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = alvo(e.target);
      if (!el) return;
      const para = e.relatedTarget instanceof Node ? e.relatedTarget : null;
      if (para && el.contains(para)) return;
      parar();
      if (atual.current?.el === el) definir(null);
    };
    let toque = false;
    const down = (e: PointerEvent) => {
      toque = e.pointerType !== "mouse";
      // Toque/clique fora fecha
      if (atual.current && !atual.current.el.contains(e.target as Node)) definir(null);
    };
    const click = (e: MouseEvent) => {
      if (!toque) return;
      const el = alvo(e.target);
      if (!el) return;
      if (atual.current?.el === el) { definir(null); return; } // 2º toque: segue o clique normal (link etc.)
      const t = el.getAttribute("data-dica");
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      definir(posicionar(el, t));
    };
    const fechar = () => { parar(); if (atual.current) definir(null); };

    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("click", click, true);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    return () => {
      parar();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("click", click, true);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, []);

  if (!aberta) return null;
  const { texto, top, bottom, left } = aberta;
  return (
    <div
      role="tooltip"
      style={{ top, bottom, left, width: LARGURA }}
      className="pointer-events-none fixed z-[60] max-w-[calc(100vw-16px)] whitespace-pre-line rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-600 shadow-lg"
    >
      <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Como é calculado</span>
      {texto}
    </div>
  );
}
