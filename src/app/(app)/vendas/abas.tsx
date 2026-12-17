import Link from "next/link";

/** Abas da área de vendas. */
export function AbasVendas({ atual }: { atual: "vendas" | "anos" | "previsao" | "planejamento" }) {
  const aba = (href: string, nome: string, ativa: boolean) => (
    <Link href={href} aria-current={ativa ? "page" : undefined}
      className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold sm:px-3 ${ativa ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{nome}</Link>
  );
  return (
    <nav className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {aba("/vendas", "Vendas", atual === "vendas")}
      {aba("/vendas/anos", "Comparar anos", atual === "anos")}
      {aba("/vendas/previsao", "Previsão de vendas", atual === "previsao")}
      {aba("/vendas/planejamento", "Planejamento", atual === "planejamento")}
    </nav>
  );
}
