import Link from "next/link";

/** Subpáginas do Planejamento: estratégias por cliente, projetos comerciais (clientes grandes do ano) e projetos de produtos. */
export function SubAbasPlanejamento({ ano, atual }: { ano: number; atual: "clientes" | "comerciais" | "projetos" }) {
  const aba = (href: string, nome: string, ativa: boolean) => (
    <Link href={href} aria-current={ativa ? "page" : undefined}
      className={`shrink-0 whitespace-nowrap border-b-2 px-1 pb-1.5 text-sm font-semibold ${ativa ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{nome}</Link>
  );
  return (
    <nav className="-mx-3 flex gap-4 overflow-x-auto border-b border-slate-200 px-3 sm:mx-0 sm:px-0">
      {aba(`/vendas/planejamento?ano=${ano}`, "Clientes", atual === "clientes")}
      {aba(`/vendas/planejamento/comerciais?ano=${ano}`, "Projetos comerciais", atual === "comerciais")}
      {aba(`/vendas/planejamento/projetos?ano=${ano}`, "Projetos de produtos", atual === "projetos")}
    </nav>
  );
}
