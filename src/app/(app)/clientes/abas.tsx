import Link from "next/link";

/** Abas da área de clientes. */
export function AbasClientes({ atual }: { atual: "clientes" | "abc" | "aniversariantes" | "amostras" }) {
  const aba = (href: string, nome: string, ativa: boolean) => (
    <Link href={href} aria-current={ativa ? "page" : undefined}
      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold ${ativa ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{nome}</Link>
  );
  return (
    <nav className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
      {aba("/clientes", "Clientes", atual === "clientes")}
      {aba("/clientes/curva-abc", "Curva ABC", atual === "abc")}
      {aba("/clientes/aniversariantes", "Aniversariantes", atual === "aniversariantes")}
      {aba("/clientes/amostras", "Amostras", atual === "amostras")}
    </nav>
  );
}
