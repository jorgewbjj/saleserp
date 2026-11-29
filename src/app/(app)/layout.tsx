import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { NOME_PAPEL, type Permissao } from "@/lib/rbac";
import { sair } from "../login/actions";

const MENU: { href: string; rotulo: string; permissao: Permissao }[] = [
  { href: "/", rotulo: "Programação", permissao: "agenda.ver" },
  { href: "/painel", rotulo: "Painel", permissao: "painel.ver" },
  { href: "/vendas", rotulo: "Vendas", permissao: "faturamento.ver" },
  { href: "/clientes", rotulo: "Clientes", permissao: "cliente.ver" },
  { href: "/importar", rotulo: "Importar PDF", permissao: "importacao.executar" },
  { href: "/equipe", rotulo: "Equipe", permissao: "equipe.gerenciar" },
  { href: "/usuarios", rotulo: "Usuários", permissao: "usuario.gerenciar" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { usuario, permissoes } = await exigir();
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <span className="font-semibold">Hanier ERP</span>
          <nav className="flex flex-wrap gap-3 text-sm">
            {MENU.filter((m) => permissoes.has(m.permissao)).map((m) => (
              <Link key={m.href} href={m.href} className="text-slate-600 hover:text-slate-900">{m.rotulo}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-slate-600">{usuario.nome} · {NOME_PAPEL[usuario.papel]}</span>
            <form action={sair}><button className="btn-sec">Sair</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
