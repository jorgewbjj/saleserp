import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { NOME_PAPEL, type Permissao } from "@/lib/rbac";
import { sair } from "../login/actions";
import { BarraInferior, MenuTopo, type ItemMenu } from "./navegacao";

const MENU: (ItemMenu & { permissao: Permissao })[] = [
  { href: "/", rotulo: "Programação", icone: "agenda", permissao: "agenda.ver" },
  { href: "/vendas", rotulo: "Vendas", icone: "vendas", permissao: "faturamento.ver" },
  { href: "/produtos", rotulo: "Produtos", icone: "produtos", permissao: "faturamento.ver" },
  { href: "/clientes", rotulo: "Clientes", icone: "clientes", permissao: "cliente.ver" },
  { href: "/painel", rotulo: "Painel", icone: "painel", permissao: "painel.ver" },
  { href: "/importar", rotulo: "Importar", icone: "importar", permissao: "importacao.executar" },
  { href: "/equipe", rotulo: "Equipe", icone: "equipe", permissao: "equipe.gerenciar" },
  { href: "/usuarios", rotulo: "Usuários", icone: "usuarios", permissao: "usuario.gerenciar" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { usuario, permissoes } = await exigir();
  const itens = MENU.filter((m) => permissoes.has(m.permissao)).map(({ href, rotulo, icone }) => ({ href, rotulo, icone }));
  return (
    <div className="min-h-dvh">
      <header className="safe-top sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm text-white">H</span>
            <span>Hanier ERP</span>
          </Link>
          <MenuTopo itens={itens} />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-slate-600 sm:inline">{usuario.nome} · {NOME_PAPEL[usuario.papel]}</span>
            <form action={sair} className="hidden lg:block"><button className="btn-sec">Sair</button></form>
          </div>
        </div>
      </header>
      <main className="pb-seguro mx-auto max-w-7xl px-3 py-4 sm:px-4 sm:py-6 lg:pb-8">{children}</main>
      <BarraInferior itens={itens} nome={usuario.nome} papel={NOME_PAPEL[usuario.papel]} sair={sair} />
    </div>
  );
}
