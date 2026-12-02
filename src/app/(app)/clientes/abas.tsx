import Link from "next/link";

/** Abas da área de clientes: lista e aniversariantes. */
export function AbasClientes({ atual }: { atual: "clientes" | "aniversariantes" }) {
  const aba = (href: string, nome: string, ativa: boolean) => (
    <Link href={href} aria-current={ativa ? "page" : undefined}
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${ativa ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{nome}</Link>
  );
  return (
    <nav className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
      {aba("/clientes", "Clientes", atual === "clientes")}
      {aba("/clientes/aniversariantes", "Aniversariantes", atual === "aniversariantes")}
    </nav>
  );
}
