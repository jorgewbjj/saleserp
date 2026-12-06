"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** Caixa de busca que filtra a página enquanto se digita (atualiza ?q= sem precisar apertar Buscar). */
export function BuscaAoVivo({ placeholder, className = "", param = "q" }: { placeholder: string; className?: string; param?: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [texto, setTexto] = useState(sp.get(param) ?? "");
  const [pendente, iniciar] = useTransition();
  const primeira = useRef(true);

  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    const t = setTimeout(() => {
      const q = new URLSearchParams(sp.toString());
      if (texto.trim()) q.set(param, texto.trim()); else q.delete(param);
      q.delete("ok");
      iniciar(() => router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false }));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  return (
    <div className={`relative ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={placeholder}
        autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        className="input pl-9 pr-9" aria-label={placeholder} />
      {pendente && <span className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" aria-label="Buscando" />}
    </div>
  );
}
