import Link from "next/link";

/** Subpáginas do Planejamento: estratégias por cliente e projetos do ano (produtos a desenvolver/estudar). */
export function SubAbasPlanejamento({ ano, atual }: { ano: number; atual: "clientes" | "projetos" }) {
  const aba = (href: string, nome: string, ativa: boolean) => (
    <Link href={href} aria-current={ativa ? "page" : undefined}
      className={`border-b-2 px-1 pb-1.5 text-sm font-semibold ${ativa ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{nome}</Link>
  );
  return (
    <nav className="flex gap-4 border-b border-slate-200">
      {aba(`/vendas/planejamento?ano=${ano}`, "Clientes", atual === "clientes")}
      {aba(`/vendas/planejamento/projetos?ano=${ano}`, "Projetos do ano", atual === "projetos")}
    </nav>
  );
}
