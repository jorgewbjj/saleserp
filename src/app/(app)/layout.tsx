import Link from "next/link";
import { exigir } from "@/lib/sessao";
import { NOME_PAPEL, type Permissao } from "@/lib/rbac";
import { sair } from "../login/actions";
import { BarraInferior, MenuLateral, type ItemMenu } from "./navegacao";
import { DicaGlobal } from "@/components/dica";
import { SugestaoProduto } from "@/components/sugestao-produto";
import { AvisoAtualizacao } from "@/components/aviso-atualizacao";
import { AppInstalado } from "@/components/app-instalado";

const MENU: (ItemMenu & { permissao: Permissao | null })[] = [
  { href: "/", rotulo: "Programação", icone: "agenda", permissao: "agenda.ver" },
  { href: "/vendas", rotulo: "Vendas", icone: "vendas", permissao: "faturamento.ver" },
  { href: "/produtos", rotulo: "Produtos", icone: "produtos", permissao: "faturamento.ver" },
  { href: "/clientes", rotulo: "Clientes", icone: "clientes", permissao: "cliente.ver" },
  { href: "/painel", rotulo: "Painel", icone: "painel", permissao: "painel.ver" },
  { href: "/metas", rotulo: "Metas", icone: "metas", permissao: "meta.definir" },
  { href: "/importar", rotulo: "Importar", icone: "importar", permissao: "importacao.executar" },
  { href: "/equipe", rotulo: "Equipe", icone: "equipe", permissao: "equipe.gerenciar" },
  { href: "/usuarios", rotulo: "Usuários", icone: "usuarios", permissao: "usuario.gerenciar" },
  // Todo usuário liga o próprio Telegram
  { href: "/telegram", rotulo: "Telegram", icone: "telegram", permissao: null },
  // Instalar no celular e ativar notificações (todos)
  { href: "/app", rotulo: "App no celular", icone: "celular", permissao: null },
];

/** Logo horizontal oficial (símbolo S + "Sales ERP"). */
function Logo({ className = "h-8" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/marca/sales-erp-horizontal.svg" alt="Sales ERP" className={`${className} w-auto`} />;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { usuario, permissoes } = await exigir();
  const itens = MENU.filter((m) => !m.permissao || permissoes.has(m.permissao)).map(({ href, rotulo, icone }) => ({ href, rotulo, icone }));
  const inicial = usuario.nome.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="min-h-dvh lg:pl-52">
      {/* Computador: menu lateral como no brand book */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-52 flex-col border-r border-slate-200 bg-white px-3 py-6 lg:flex">
        <Link href="/" className="mb-8 px-2"><Logo className="h-8" /></Link>
        <MenuLateral itens={itens} />
        <div className="mt-auto flex items-center gap-3 border-t border-slate-100 px-2 pt-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">{inicial}</span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-semibold">{usuario.nome}</div>
            <div className="truncate text-xs text-slate-500">{NOME_PAPEL[usuario.papel]}</div>
          </div>
          <form action={sair}><button className="text-sm font-medium text-slate-500 hover:text-blue-600">Sair</button></form>
        </div>
        <p className="mt-3 px-2 text-[11px] text-slate-400">Versão {process.env.NEXT_PUBLIC_VERSAO}</p>
      </aside>

      {/* Celular e tablet: topo com o logo */}
      <header className="safe-top sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <Link href="/"><Logo className="h-7" /></Link>
          <span className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white" title={`${usuario.nome} · ${NOME_PAPEL[usuario.papel]}`}>{inicial}</span>
        </div>
      </header>

      <main className="pb-seguro mx-auto max-w-7xl px-3 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 lg:pb-10"><AppInstalado />{children}</main>
      <DicaGlobal />
      <SugestaoProduto />
      <AvisoAtualizacao />
      <BarraInferior itens={itens} nome={usuario.nome} papel={NOME_PAPEL[usuario.papel]} sair={sair} />
    </div>
  );
}
