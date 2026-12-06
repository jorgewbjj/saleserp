import Link from "next/link";
import { qs } from "./filtros";

/** Abas da área de produtos (mantêm o período e os filtros). */
export function AbasProdutos({ atual, sp }: { atual: "lista" | "abc" | "acompanhamento"; sp: Record<string, string | undefined> }) {
  const f = qs({ ...sp, q: undefined });
  const aba = (href: string, nome: string, ativa: boolean) => (
    <Link href={href} aria-current={ativa ? "page" : undefined}
      className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold sm:px-3 ${ativa ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{nome}</Link>
  );
  return (
    <nav className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
      {aba(`/produtos${f}`, "Produtos", atual === "lista")}
      {aba(`/produtos/curva-abc${f}`, "Curva ABC", atual === "abc")}
      {aba(`/produtos/acompanhamento${f}`, "Acompanhamento", atual === "acompanhamento")}
    </nav>
  );
}
