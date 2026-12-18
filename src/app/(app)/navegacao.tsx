"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export interface ItemMenu { href: string; rotulo: string; icone: keyof typeof ICONES }

/** Ícones simples (traço) para a barra do aplicativo. */
const ICONES = {
  agenda: "M8 2v3M16 2v3M3.5 9h17M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V6A1.5 1.5 0 0 1 5 4.5Z",
  painel: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  metas: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 12h.01",
  vendas: "M3 17l6-6 4 4 8-8M14 7h7v7",
  clientes: "M16 20v-1.5A3.5 3.5 0 0 0 12.5 15h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.15a3.5 3.5 0 0 1 0 6.7",
  produtos: "M21 8l-9-5-9 5 9 5 9-5ZM3 8v8l9 5 9-5V8M12 13v8",
  importar: "M12 3v12M7 10l5 5 5-5M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17",
  equipe: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  usuarios: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3Z",
  telegram: "M21.5 3.5 2.5 11l6.5 2.5 2.5 7 3.5-4.5 5 3.5 1.5-16ZM9 13.5l12.5-10",
  celular: "M8 2.5h8A1.5 1.5 0 0 1 17.5 4v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5ZM11 18.5h2",
  mais: "M5 12h.01M12 12h.01M19 12h.01",
} as const;

export function Icone({ nome, className = "h-6 w-6" }: { nome: keyof typeof ICONES; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={nome === "mais" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONES[nome]} />
    </svg>
  );
}

/** Bolinha girando no item clicado enquanto a página nova carrega: mostra na hora que o clique pegou. */
function Girando({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span aria-hidden className={`h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent ${className}`} />;
}

const ativo = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

/** Menu lateral do computador. Item ativo em Azul 50 com texto Azul Sales. */
export function MenuLateral({ itens }: { itens: ItemMenu[] }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="Menu principal">
      {itens.map((m) => {
        const a = ativo(path, m.href);
        return (
          <Link key={m.href} href={m.href} aria-current={a ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition ${a ? "bg-blue-50 font-semibold text-blue-600" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
            <Icone nome={m.icone} className="h-5 w-5" />
            {m.rotulo}
            <Girando className="ml-auto" />
          </Link>
        );
      })}
    </nav>
  );
}

/** Barra inferior do celular/tablet, como num aplicativo. Até 4 atalhos + "Mais". */
export function BarraInferior({ itens, nome, papel, sair }: { itens: ItemMenu[]; nome: string; papel: string; sair: () => Promise<void> }) {
  const path = usePathname();
  const [aberto, setAberto] = useState(false);
  useEffect(() => setAberto(false), [path]);
  const principais = itens.slice(0, 4);
  const extras = itens.slice(4);
  const extraAtivo = extras.some((m) => ativo(path, m.href));

  return (
    <>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" aria-label="Menu principal">
        <div className="mx-auto flex max-w-2xl">
          {principais.map((m) => {
            const a = ativo(path, m.href);
            return (
              <Link key={m.href} href={m.href} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${a ? "font-semibold text-blue-600" : "text-slate-500"}`}>
                <span className={`relative rounded-full px-4 py-0.5 transition ${a ? "bg-blue-50 text-blue-600" : ""}`}><Icone nome={m.icone} className="h-5 w-5" /><Girando className="absolute -right-0.5 top-0" /></span>
                {m.rotulo}
              </Link>
            );
          })}
          {(
            <button onClick={() => setAberto(true)} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${extraAtivo ? "font-semibold text-blue-600" : "text-slate-500"}`}>
              <span className={`rounded-full px-4 py-0.5 ${extraAtivo ? "bg-blue-50 text-blue-600" : ""}`}><Icone nome="mais" className="h-5 w-5" /></span>
              Mais
            </button>
          )}
        </div>
      </nav>
      {aberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 lg:hidden" onClick={() => setAberto(false)}>
          <div className="safe-bottom absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
            <p className="mb-2 px-1 text-sm text-slate-500">{nome} · {papel}</p>
            <div className="grid grid-cols-3 gap-2">
              {extras.map((m) => (
                <Link key={m.href} href={m.href} className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs ${ativo(path, m.href) ? "border-blue-200 bg-blue-50 font-semibold text-blue-600" : "border-slate-200"}`}>
                  <Icone nome={m.icone} /> {m.rotulo}
                  <Girando />
                </Link>
              ))}
            </div>
            <form action={sair} className="mt-3"><button className="btn-sec w-full">Sair</button></form>
            <p className="mt-2 text-center text-[11px] text-slate-400">Versão {process.env.NEXT_PUBLIC_VERSAO}</p>
          </div>
        </div>
      )}
    </>
  );
}
