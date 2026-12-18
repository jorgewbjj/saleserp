import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { pushLigado } from "@/lib/push";
import { Notificacoes } from "./notificacoes";

export const dynamic = "force-dynamic";

const data = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** Ícone do botão Compartilhar do Safari (quadrado com seta para cima). */
function IconeCompartilhar() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-4 w-4 -translate-y-px text-blue-600" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-label="Compartilhar">
      <path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

function Passo({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

export default async function PaginaApp() {
  const { usuario, permissoes } = await exigir();
  const admin = permissoes.has("usuario.gerenciar");
  const [meus, eu, quem] = await Promise.all([
    prisma.pushAssinatura.findMany({ where: { usuarioId: usuario.id }, orderBy: { criadoEm: "desc" }, select: { id: true, aparelho: true, criadoEm: true, ultimoEnvioEm: true } }),
    prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id }, select: { telegramChatId: true } }),
    admin
      ? prisma.usuario.findMany({ where: { ativo: true, pushAssinaturas: { some: {} } }, orderBy: { nome: "asc" }, select: { id: true, nome: true, _count: { select: { pushAssinaturas: true } } } })
      : Promise.resolve([]),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-extrabold sm:text-[28px]">App no celular</h1>
      <p className="text-sm text-slate-600">
        Instale o Sales ERP na Tela de Início: abre em tela cheia, como um aplicativo, e recebe os avisos do sistema como notificação.
      </p>

      <section className="card space-y-3">
        <h2 className="font-bold">Notificações</h2>
        <p className="text-sm text-slate-600">
          Chegam os mesmos avisos do Telegram, resumidos: bom dia com tarefas e aniversariantes, programado novo, resumo do dia e outros.
          Você escolhe quais na tela <a href="/telegram" className="font-medium text-blue-600">Telegram</a>.
          {!eu.telegramChatId && " Funciona mesmo sem ter o Telegram ligado."}
        </p>
        <Notificacoes servidorLigado={pushLigado()} />
        {meus.length > 0 && (
          <ul className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
            {meus.map((a) => (
              <li key={a.id} className="flex justify-between gap-3 py-2">
                <span>{a.aparelho ?? "Aparelho"} <span className="text-slate-400">· ativado em {data(a.criadoEm)}</span></span>
                <span className="text-slate-500">{a.ultimoEnvioEm ? `último aviso ${data(a.ultimoEnvioEm)}` : "sem avisos ainda"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">Como instalar no iPhone</h2>
        <ol className="space-y-3 text-sm">
          <Passo n={1}>Abra o sistema no <b>Safari</b> (não funciona pelo link dentro do WhatsApp ou do Telegram).</Passo>
          <Passo n={2}>
            Toque em <b>Compartilhar</b> <IconeCompartilhar />. No iOS 26, ele fica no menu <b>•••</b> ao lado do endereço.
          </Passo>
          <Passo n={3}>Role a lista e toque em <b>Adicionar à Tela de Início</b>.</Passo>
          <Passo n={4}>Deixe o nome <b>Sales ERP</b> e toque em <b>Adicionar</b>.</Passo>
          <Passo n={5}>Abra pelo novo ícone, entre com seu usuário e volte nesta tela (menu <b>Mais › App no celular</b>) para tocar em <b>Ativar notificações</b>.</Passo>
        </ol>
        <p className="text-xs text-slate-500">Notificações no iPhone precisam do iOS 16.4 ou mais novo e só funcionam com o app aberto pelo ícone.</p>
      </section>

      <details className="card">
        <summary className="cursor-pointer font-bold">Android e computador</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
          <li><b>Android (Chrome):</b> menu <b>⋮</b> › <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>. As notificações funcionam também pelo navegador.</li>
          <li><b>Computador (Chrome ou Edge):</b> ícone de instalar na barra de endereço. Dá para ativar as notificações direto nesta tela.</li>
        </ul>
      </details>

      {admin && (
        <section className="card space-y-2">
          <h2 className="font-bold">Quem já ativou</h2>
          {quem.length ? (
            <ul className="text-sm">
              {quem.map((u) => <li key={u.id} className="flex justify-between py-1"><span>{u.nome}</span><span className="text-slate-500">{u._count.pushAssinaturas} {u._count.pushAssinaturas === 1 ? "aparelho" : "aparelhos"}</span></li>)}
            </ul>
          ) : <p className="text-sm text-slate-500">Ninguém ainda.</p>}
        </section>
      )}
    </div>
  );
}
