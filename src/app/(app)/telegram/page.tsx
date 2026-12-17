import { prisma } from "@/lib/db";
import { exigir } from "@/lib/sessao";
import { NOME_PAPEL } from "@/lib/rbac";
import { token } from "@/lib/telegram/api";
import { estadoBot } from "@/lib/telegram/estado";
import { AVISOS, lerHorarios, lerRitmoVendedores } from "@/lib/telegram/avisos";
import { COMANDOS } from "@/lib/telegram/formato";
import { lerGrupo } from "@/lib/telegram/agenda-grupo";
import { iaLigada, limiteDiario, modeloAtual, provedor } from "@/lib/telegram/ia";
import {
  confirmarGrupo, definirAcessoTotal, enviarExemploTarefas, definirPerguntaAgenda, enviarAgendaAgora, removerGrupo, desligarMeuTelegram, desligarTelegramDe, enviarAvisoManual, gerarCodigoDe, gerarMeuCodigo, salvarHorarios, salvarMeusAvisos, definirRitmoVendedores,
} from "./actions";

export const dynamic = "force-dynamic";

const dataHora = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function Telegram({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { usuario, permissoes } = await exigir();
  const sp = await searchParams;
  const configurado = !!token();
  const admin = permissoes.has("usuario.gerenciar");
  const avisa = permissoes.has("telegram.avisar");

  const eu = await prisma.usuario.findUniqueOrThrow({
    where: { id: usuario.id },
    select: { telegramChatId: true, telegramNome: true, telegramVinculadoEm: true, telegramCodigo: true, telegramCodigoExpira: true, telegramAvisosDesligados: true },
  });
  const codigoValido = eu.telegramCodigo && eu.telegramCodigoExpira && eu.telegramCodigoExpira > new Date() ? eu.telegramCodigo : null;
  const linkBot = estadoBot.usuarioBot ? `https://t.me/${estadoBot.usuarioBot}` : null;

  const [grupo, grupoPendente] = admin ? await Promise.all([lerGrupo("confirmado"), lerGrupo("pendente")]) : [null, null];
  const ritmoVendedores = admin ? await lerRitmoVendedores() : false;
  const [pessoas, horarios, ultimos] = await Promise.all([
    avisa || admin
      ? prisma.usuario.findMany({
          where: { ativo: true },
          orderBy: [{ papel: "asc" }, { nome: "asc" }],
          select: { id: true, nome: true, papel: true, telegramAcessoTotal: true, telegramPerguntaAgenda: true, telegramChatId: true, telegramNome: true, telegramVinculadoEm: true, telegramCodigo: true, telegramCodigoExpira: true, vendedor: { select: { nome: true } } },
        })
      : Promise.resolve([]),
    lerHorarios(),
    avisa
      ? prisma.telegramEnvio.findMany({
          where: { tipo: "manual" }, orderBy: { criadoEm: "desc" }, take: 30,
          select: { id: true, criadoEm: true, ok: true, erro: true, texto: true, usuario: { select: { nome: true } }, enviadoPor: { select: { nome: true } } },
        })
      : Promise.resolve([]),
  ]);
  const ligados = pessoas.filter((p) => p.telegramChatId);
  const agora = new Date();
  const ia = iaLigada();
  const inicioMes = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [usoIa, ultimasPerguntas] = admin && ia
    ? await Promise.all([
        prisma.iaPergunta.aggregate({ where: { criadoEm: { gte: inicioMes } }, _count: true, _sum: { custoUsd: true } }),
        prisma.iaPergunta.findMany({ orderBy: { criadoEm: "desc" }, take: 20, select: { id: true, criadoEm: true, pergunta: true, resposta: true, ferramentas: true, erro: true, custoUsd: true, usuario: { select: { nome: true } } } }),
      ])
    : [null, []];
  const meusAvisos = AVISOS.filter((a) => permissoes.has(a.permissao));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold sm:text-[28px]">Telegram</h1>
      <p className="text-sm text-slate-600">
        Receba avisos do sistema no Telegram e consulte faturado, programado, agenda, aniversariantes e clientes conversando com o bot.
        O bot só mostra o que o seu usuário pode ver aqui no sistema.
      </p>
      {sp.ok && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok.slice(0, 300)}</p>}
      {sp.erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.erro.slice(0, 300)}</p>}

      {!configurado ? (
        <section className="card space-y-2">
          <h2 className="font-bold">O bot ainda não está configurado</h2>
          {admin ? (
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>No Telegram, abra o <b>@BotFather</b>, mande <code>/newbot</code>, escolha o nome e o usuário do bot (precisa terminar em &quot;bot&quot;).</li>
              <li>Ele responde com um <b>token</b>. Coloque no arquivo <code>.env</code> do servidor, na linha <code>TELEGRAM_BOT_TOKEN=</code>.</li>
              <li>Reinicie o sistema no servidor. Esta página passa a mostrar o bot ligado.</li>
            </ol>
          ) : (
            <p className="text-sm text-slate-600">Peça ao administrador para ligar o bot do Telegram.</p>
          )}
        </section>
      ) : admin && (
        <p className="text-sm text-slate-600">
          Bot: {estadoBot.usuarioBot ? <a className="font-semibold text-blue-600 hover:underline" href={linkBot!} target="_blank" rel="noreferrer">@{estadoBot.usuarioBot}</a> : "conectando…"}
          {estadoBot.ultimoContato && <> · último contato {dataHora(estadoBot.ultimoContato)}</>}
          {estadoBot.ultimoErro && <span className="text-red-600"> · erro: {estadoBot.ultimoErro}</span>}
        </p>
      )}

      {configurado && (
        <section className="card space-y-3">
          <h2 className="font-bold">Meu Telegram</h2>
          {eu.telegramChatId ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm">
                ✅ Ligado{eu.telegramNome ? <> a <b>{eu.telegramNome}</b></> : ""}{eu.telegramVinculadoEm ? ` desde ${dataHora(eu.telegramVinculadoEm)}` : ""}.
                {linkBot && <> Converse com o bot em <a className="font-semibold text-blue-600 hover:underline" href={linkBot} target="_blank" rel="noreferrer">@{estadoBot.usuarioBot}</a>.</>}
              </p>
              <form action={desligarMeuTelegram} className="ml-auto"><button className="btn-sec">Desligar</button></form>
            </div>
          ) : codigoValido ? (
            <div className="space-y-2 text-sm">
              {linkBot && (
                <a className="btn" href={`${linkBot}?start=${codigoValido}`} target="_blank" rel="noreferrer">Abrir o Telegram e ligar</a>
              )}
              <p>Ou abra o bot{estadoBot.usuarioBot ? <> <b>@{estadoBot.usuarioBot}</b></> : ""} no Telegram e mande este código:</p>
              <p className="font-mono text-2xl font-bold tracking-widest">{codigoValido}</p>
              <p className="text-xs text-slate-500">Vale até {dataHora(eu.telegramCodigoExpira!)} e só uma vez. Depois de mandar, atualize esta página.</p>
            </div>
          ) : (
            <form action={gerarMeuCodigo} className="space-y-2">
              <p className="text-sm text-slate-600">Gere um código e mande para o bot. É só uma vez por celular.</p>
              <button className="btn">Gerar código</button>
            </form>
          )}
        </section>
      )}

      {configurado && meusAvisos.length > 0 && (
        <form action={salvarMeusAvisos} className="card space-y-2">
          <h2 className="font-bold">Meus avisos automáticos</h2>
          <p className="text-xs text-slate-500">Dias úteis: manhã às {horarios.manha}, pendências das visitas às {horarios.visitas}, resumo às {horarios.resumo}. Avisos da gestão chegam sempre.</p>
          {meusAvisos.map((a) => (
            <label key={a.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="aviso" value={a.id} defaultChecked={!eu.telegramAvisosDesligados.includes(a.id)} />
              {a.nome} <span className="text-slate-400">({a.quando})</span>
            </label>
          ))}
          <button className="btn-sec">Salvar avisos</button>
        </form>
      )}

      {configurado && avisa && (
        <form action={enviarAvisoManual} className="card space-y-3">
          <h2 className="font-bold">Enviar aviso</h2>
          {ligados.length === 0 ? (
            <p className="text-sm text-slate-600">Ninguém ligou o Telegram ainda. Cada pessoa entra nesta página e toca em Gerar código.</p>
          ) : (
            <>
              <fieldset className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                <legend className="mb-1 text-xs font-medium text-slate-600">Para quem ({ligados.length} com Telegram ligado)</legend>
                {ligados.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="para" value={p.id} />
                    {p.nome} <span className="text-xs text-slate-400">{NOME_PAPEL[p.papel]}</span>
                  </label>
                ))}
              </fieldset>
              <label className="block text-xs font-medium text-slate-600">Mensagem
                <textarea name="texto" required maxLength={3000} rows={4} className="input mt-1" placeholder="Ex.: Reunião de vendas amanhã às 8h." />
              </label>
              <button className="btn">Enviar pelo Telegram</button>
            </>
          )}
        </form>
      )}

      {configurado && (
        <details className="card">
          <summary className="cursor-pointer font-bold">O que dá para perguntar ao bot</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {COMANDOS.map((c) => <li key={c.cmd}><code>/{c.cmd}</code> — {c.descricao}</li>)}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            {ia
              ? <>Também dá para perguntar do seu jeito, por exemplo &quot;quais clientes mais caíram este ano?&quot;. A IA responde só com o que o seu usuário pode ver. Limite de {limiteDiario()} perguntas por dia.</>
              : <>Também entende frases simples, como &quot;faturado do mês&quot; ou &quot;cliente malwee&quot;.</>}
          </p>
        </details>
      )}

      {admin && (
        <section className="card space-y-3">
          <h2 className="font-bold">Administração</h2>
          <form action={salvarHorarios} className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-slate-600">Aviso da manhã
              <input name="manha" type="time" defaultValue={horarios.manha} className="input mt-1 w-36" />
            </label>
            <label className="text-xs font-medium text-slate-600">Resumo do faturado
              <input name="resumo" type="time" defaultValue={horarios.resumo} className="input mt-1 w-36" />
            </label>
            <label className="text-xs font-medium text-slate-600">Cobrança de amostras
              <input name="amostras" type="time" defaultValue={horarios.amostras} className="input mt-1 w-36" />
            </label>
            <label className="text-xs font-medium text-slate-600">Pendências das visitas
              <input name="visitas" type="time" defaultValue={horarios.visitas} className="input mt-1 w-36" />
            </label>
            <label className="text-xs font-medium text-slate-600">Agenda no grupo
              <input name="grupo" type="time" defaultValue={horarios.grupo} className="input mt-1 w-36" />
            </label>
            <button className="btn-sec">Salvar horários</button>
          </form>
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
            <h3 className="font-bold">Produtos fora do ritmo de compra</h3>
            <p className="text-slate-600">
              Uma vez por mês, na manhã do dia útil que marca 3/4 dos dias úteis do mês, cada um recebe os clientes × produtos que passaram do ritmo de compra ou com época sazonal chegando. Cada falta sai uma vez só.
              {ritmoVendedores
                ? " Ligado para os vendedores: cada um recebe os clientes da carteira dele. Administradores recebem a empresa toda."
                : " Por enquanto só administradores recebem, para conferir antes de ligar para os vendedores."}
            </p>
            <form action={definirRitmoVendedores}>
              <input type="hidden" name="ligar" value={ritmoVendedores ? "0" : "1"} />
              <button className="btn-sec">{ritmoVendedores ? "Voltar a mandar só para administradores" : "Ligar para os vendedores"}</button>
            </form>
          </div>
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
            <h3 className="font-bold">Grupo da agenda de visitas</h3>
            <p className="text-slate-600">
              Nos dias úteis, às {horarios.grupo}, o bot manda no grupo uma imagem da agenda da semana (como a tela Programação, com o dia de hoje
              destacado), só a foto, sem texto. Só empresa e assunto, sem valores. No grupo o bot não responde perguntas.
            </p>
            {grupo ? (
              <div className="flex flex-wrap items-center gap-2">
                <span>✅ Enviando para <b>{grupo.titulo}</b></span>
                <form action={enviarAgendaAgora}><button className="btn-sec min-h-9 px-2 py-1">Enviar agora</button></form>
                <form action={removerGrupo}><input type="hidden" name="qual" value="confirmado" /><button className="text-sm text-red-600 hover:underline">Parar de enviar</button></form>
              </div>
            ) : (
              <p className="text-slate-500">Nenhum grupo cadastrado.</p>
            )}
            {grupoPendente && (
              <div className="flex flex-wrap items-center gap-2 rounded bg-amber-50 p-2">
                <span>Pedido do grupo <b>{grupoPendente.titulo}</b>{grupoPendente.pedidoPor ? ` (por ${grupoPendente.pedidoPor})` : ""}{grupoPendente.pedidoEm ? ` em ${dataHora(new Date(grupoPendente.pedidoEm))}` : ""}{grupo ? ". Confirmar troca o grupo atual." : "."}</span>
                <form action={confirmarGrupo}><button className="btn min-h-9 px-2 py-1">Confirmar</button></form>
                <form action={removerGrupo}><input type="hidden" name="qual" value="pendente" /><button className="text-sm text-red-600 hover:underline">Recusar</button></form>
              </div>
            )}
            {!grupo && !grupoPendente && (
              <p className="text-xs text-slate-500">
                Para cadastrar: no Telegram, adicione o bot{estadoBot.usuarioBot ? <> <b>@{estadoBot.usuarioBot}</b></> : ""} ao grupo, mande no grupo{" "}
                <code>/grupo{estadoBot.usuarioBot ? `@${estadoBot.usuarioBot}` : ""}</code> e depois recarregue esta página e toque em Confirmar.
              </p>
            )}
          </div>
          <div className="space-y-2 rounded-lg border p-3 text-sm">
            <h3 className="font-semibold">Exemplo dos avisos de tarefas</h3>
            <p className="text-slate-600">
              Manda para o <b>seu</b> Telegram como chegam aos vendedores as tarefas do Planejamento: o bloco da manhã
              (vencidas e para hoje) e o aviso de visita (pendências do cliente). Usa o cliente com mais tarefas abertas.
            </p>
            <form action={enviarExemploTarefas}><button className="btn-sec min-h-9 px-2 py-1">Enviar exemplo para mim</button></form>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <b>Perguntas livres (IA):</b>{" "}
            {ia ? (
              <>ligada · {provedor() === "groq" ? "Groq (grátis)" : "Claude"} · modelo {modeloAtual()} · limite {limiteDiario()} por pessoa por dia
                {usoIa && <> · este mês: {usoIa._count} perguntas{provedor() === "groq" ? "" : `, custo estimado US$ ${Number(usoIa._sum.custoUsd ?? 0).toFixed(2)}`}</>}</>
            ) : (
              <>desligada. Para ligar, coloque <code>GROQ_API_KEY=</code> (grátis, console.groq.com) ou <code>ANTHROPIC_API_KEY=</code> no <code>.env</code> do servidor e reinicie.</>
            )}
          </div>
          {ultimasPerguntas.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold">Últimas perguntas à IA</summary>
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {ultimasPerguntas.map((q) => (
                  <li key={q.id} className="py-1.5">
                    <span className="text-xs text-slate-500">{dataHora(q.criadoEm)} · {q.usuario?.nome ?? "?"} · US$ {Number(q.custoUsd).toFixed(3)}{q.erro ? ` · ❌ ${q.erro}` : ""}</span>
                    <p>{q.pergunta}</p>
                    <p className="text-xs text-slate-500">
                      Consultas: {q.ferramentas.length ? q.ferramentas.join(" → ") : "nenhuma"} · Resposta: {q.resposta.slice(0, 160)}{q.resposta.length > 160 ? "…" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-sm text-slate-500">
            <b>Gerar código</b>: para quem ainda não ligou o Telegram, gere aqui o código e mande o link (ou o código) para a pessoa,
            por exemplo pelo WhatsApp. Ela toca no link, depois em Iniciar, e fica ligada. Vale 24 horas e só uma vez.
            <br /><b>Acesso total no bot</b>: a pessoa vê a empresa toda e pode perguntar qualquer coisa à IA (só leitura, sem limite diário),
            mesmo sendo vendedor ou técnico. Vale também para os avisos dela. Não muda nada nas telas do sistema.
            <br /><b>Pergunta a programação do dia</b>: nos dias úteis, no horário do aviso da manhã, o bot pergunta empresa e assunto
            das visitas de hoje; a resposta (texto ou áudio, até 13h) é gravada na agenda da pessoa.
          </p>
          <div className="overflow-x-auto">
            <table className="tabela tabela-cards">
              <thead><tr><th>Usuário</th><th>Papel</th><th>Telegram</th><th title="Empresa toda, todos os assuntos, sem limite diário de perguntas e consulta livre só de leitura">Acesso total no bot</th><th title="Nos dias úteis, no horário do aviso da manhã, o bot pergunta a programação do dia e grava a resposta na agenda">Pergunta a programação do dia</th><th /></tr></thead>
              <tbody>
                {pessoas.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Usuário" className="principal">{p.nome}{p.vendedor ? <span className="text-xs text-slate-400"> · {p.vendedor.nome}</span> : null}</td>
                    <td data-label="Papel">{NOME_PAPEL[p.papel]}</td>
                    <td data-label="Telegram">
                      {p.telegramChatId ? `✅ ${p.telegramNome ?? "ligado"}` : (() => {
                        const cod = p.telegramCodigo && p.telegramCodigoExpira && p.telegramCodigoExpira > agora ? p.telegramCodigo : null;
                        if (!cod) {
                          return (
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <span className="text-slate-400">não ligado</span>
                              {configurado && (
                                <form action={gerarCodigoDe} className="inline">
                                  <input type="hidden" name="id" value={p.id} />
                                  <button className="text-sm text-blue-600 hover:underline" title="Gera um código para mandar à pessoa (vale 24 horas, uma vez)">Gerar código</button>
                                </form>
                              )}
                            </span>
                          );
                        }
                        const link = linkBot ? `${linkBot}?start=${cod}` : null;
                        const textoZap = `Olá, ${p.nome.split(" ")[0]}! Para ligar o Telegram ao sistema da Hanier, ${link ? `toque neste link e depois em Iniciar: ${link}` : `abra o bot no Telegram e mande o código ${cod}`}`;
                        return (
                          <span className="block space-y-0.5">
                            <span className="font-mono font-bold tracking-widest">{cod}</span>
                            {link && <span className="block select-all break-all text-xs text-slate-500">{link}</span>}
                            <span className="flex flex-wrap gap-3 text-xs">
                              <a className="text-green-700 hover:underline" href={`https://wa.me/?text=${encodeURIComponent(textoZap)}`} target="_blank" rel="noreferrer">Mandar pelo WhatsApp</a>
                              <span className="text-slate-400">vale até {dataHora(p.telegramCodigoExpira!)}</span>
                            </span>
                          </span>
                        );
                      })()}
                    </td>
                    <td data-label="Acesso total no bot">
                      <form action={definirAcessoTotal} className="inline">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="ligar" value={p.telegramAcessoTotal ? "0" : "1"} />
                        <button className={`text-sm hover:underline ${p.telegramAcessoTotal ? "font-semibold text-green-700" : "text-blue-600"}`}>
                          {p.telegramAcessoTotal ? "✅ Ligado (desligar)" : "Ligar"}
                        </button>
                      </form>
                    </td>
                    <td data-label="Pergunta a programação do dia">
                      <form action={definirPerguntaAgenda} className="inline">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="ligar" value={p.telegramPerguntaAgenda ? "0" : "1"} />
                        <button className={`text-sm hover:underline ${p.telegramPerguntaAgenda ? "font-semibold text-green-700" : "text-blue-600"}`}>
                          {p.telegramPerguntaAgenda ? "✅ Ligado (desligar)" : "Ligar"}
                        </button>
                      </form>
                    </td>
                    <td className="direita">
                      {p.telegramChatId && (
                        <form action={desligarTelegramDe}><input type="hidden" name="id" value={p.id} /><button className="text-sm text-red-600 hover:underline">Desligar</button></form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {avisa && ultimos.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-bold">Últimos avisos enviados</summary>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {ultimos.map((e) => (
              <li key={e.id} className="py-2">
                <span className="text-xs text-slate-500">{dataHora(e.criadoEm)} · {e.enviadoPor?.nome ?? "?"} → {e.usuario?.nome ?? "?"} {e.ok ? "✅" : `❌ ${e.erro ?? ""}`}</span>
                <p className="whitespace-pre-wrap">{e.texto.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
