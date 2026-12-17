/**
 * Pendências do Planejamento dos clientes visitados hoje (pedido do Jorge, 2026-12-16).
 * Nos dias úteis, no horário "visitas" (padrão 08:00), quem tem agenda num cliente cadastrado recebe
 * as tarefas do Planejamento ainda abertas (a fazer / em andamento) daquele cliente, de qualquer responsável.
 * Uma mensagem por cliente visitado; cliente do mesmo grupo (Clientes > Grupos) traz as tarefas do grupo todo.
 * Agenda lançada depois do horário (até 3 h depois) também recebe, na próxima volta.
 * Sem valores (potencial fica de fora): técnicos e laboratório também podem receber.
 */
import { ESCOPO_SISTEMA, comEscopo, prisma } from "../db";
import { chave } from "../dias-uteis";
import { chaveCliente } from "../grupos-cliente";
import { nomeCliente } from "../nome-curto";
import { avisoLigado, enviarRegistrado } from "./avisos";
import { contextoPorUsuario, linhaTarefa } from "./consultas";
import { dataBR, esc, listar } from "./formato";
import { DICA_RESPONDER, refTarefas } from "./tarefas-resposta";

export interface TarefaVisita {
  id?: string;
  titulo: string;
  produto: string | null;
  status: "A_FAZER" | "EM_ANDAMENTO";
  prazo: Date | null;
  /** Nomes dos responsáveis (Equipe) */
  responsaveis: string[];
  /** Nome do cliente da tarefa, quando é outro cliente do mesmo grupo */
  outroCliente: string | null;
}

/** Ordem: vencidas e com prazo primeiro (mais antigo antes), sem prazo no fim. */
export function ordenarTarefas<T extends { prazo: Date | null }>(lista: T[]) {
  return [...lista].sort((a, b) => (a.prazo?.getTime() ?? Infinity) - (b.prazo?.getTime() ?? Infinity));
}

export const linhaTarefaVisita = (hoje: Date, euNome: string | null) => (t: TarefaVisita) => {
  const h = chave(hoje), k = t.prazo ? chave(t.prazo) : null;
  const marca = !k ? "•" : k < h ? `⚠️ venceu ${dataBR(t.prazo!)}` : k === h ? "⏰ hoje" : `📌 ${dataBR(t.prazo!)}`;
  const status = t.status === "EM_ANDAMENTO" ? " <i>(em andamento)</i>" : "";
  const outros = t.responsaveis.filter((n) => n !== euNome);
  const resp = outros.length ? ` · resp.: ${esc(t.responsaveis.join(", "))}` : "";
  return `${marca} ${t.outroCliente ? `[${esc(t.outroCliente)}] ` : ""}${esc(t.titulo)}${t.produto ? ` (${esc(t.produto)})` : ""}${status}${resp}`;
};

const MAX_VISITA = 15;

/** Ids das tarefas na ordem em que aparecem na mensagem (para a resposta atualizar o Planejamento). */
export const idsPendenciasVisita = (tarefas: TarefaVisita[]) =>
  ordenarTarefas(tarefas).slice(0, MAX_VISITA).map((t) => t.id).filter((x): x is string => Boolean(x));

export function textoPendenciasVisita(
  cliente: string, assunto: string | null, tarefas: TarefaVisita[], hoje: Date, euNome: string | null,
) {
  return [
    `<b>🚗 Visita hoje: ${esc(cliente)}</b>${assunto ? ` · ${esc(assunto)}` : ""}`,
    `Pendências do Planejamento (${tarefas.length}):`,
    listar(ordenarTarefas(tarefas), linhaTarefaVisita(hoje, euNome), MAX_VISITA),
    DICA_RESPONDER,
  ].join("\n");
}

/** Manda, a cada pessoa com Telegram, as pendências dos clientes da agenda de hoje. Devolve quantas mensagens saíram. */
export async function enviarPendenciasVisitas(hoje: Date) {
  const usuarios = await prisma.usuario.findMany({
    where: { ativo: true, telegramChatId: { not: null }, vendedorId: { not: null } },
    select: { id: true, telegramChatId: true, vendedorId: true, vendedor: { select: { nome: true } } },
  });
  if (!usuarios.length) return 0;
  const porVendedor = new Map(usuarios.map((u) => [u.vendedorId!, u]));

  // Lê tudo numa transação curta; os envios ficam fora dela
  const dados = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const visitas = await tx.agendaVisita.findMany({
      where: { data: hoje, clienteId: { not: null }, pessoaId: { in: [...porVendedor.keys()] } },
      orderBy: { criadoEm: "asc" },
      select: { pessoaId: true, assunto: true, cliente: { select: { id: true, razaoSocial: true, nomeCurto: true, grupo: true } } },
    });
    if (!visitas.length) return null;
    // Clientes visitados + os do mesmo grupo
    const grupos = [...new Set(visitas.map((v) => v.cliente!.grupo).filter((g): g is string => Boolean(g)))];
    const membros = grupos.length
      ? await tx.cliente.findMany({ where: { grupo: { in: grupos, mode: "insensitive" } }, select: { id: true, razaoSocial: true, nomeCurto: true, grupo: true } })
      : [];
    const todos = new Map([...visitas.map((v) => v.cliente!), ...membros].map((c) => [c.id, c]));
    const tarefas = await tx.estrategia.findMany({
      where: { clienteId: { in: [...todos.keys()] }, status: { in: ["A_FAZER", "EM_ANDAMENTO"] } },
      select: { id: true, clienteId: true, titulo: true, produto: true, status: true, prazo: true, responsaveis: true },
    });
    if (!tarefas.length) return null;
    const nomes = new Map((await tx.vendedor.findMany({
      where: { id: { in: [...new Set(tarefas.flatMap((t) => t.responsaveis))] } }, select: { id: true, nome: true },
    })).map((v) => [v.id, v.nome]));
    return { visitas, todos, tarefas, nomes };
  });
  if (!dados) return 0;
  const { visitas, todos, tarefas, nomes } = dados;

  let n = 0;
  const feitos = new Set<string>(); // pessoa + cliente (ou grupo): duas visitas no mesmo dia = uma mensagem
  for (const v of visitas) {
    const u = porVendedor.get(v.pessoaId)!;
    const c = v.cliente!;
    const k = chaveCliente(c);
    if (feitos.has(`${u.id}:${k}`)) continue;
    feitos.add(`${u.id}:${k}`);
    const daqui = tarefas.filter((t) => { const tc = todos.get(t.clienteId); return tc && chaveCliente(tc) === k; });
    if (!daqui.length) continue;
    const chaveEnvio = `visitas:${chave(hoje)}:${u.id}:${k}`;
    if (await prisma.telegramEnvio.findUnique({ where: { chave: chaveEnvio }, select: { id: true } })) continue;
    try {
      const ctx = await contextoPorUsuario(u.id);
      if (!ctx || !avisoLigado(ctx, "visitas")) continue;
      const lista: TarefaVisita[] = daqui.map((t) => ({
        id: t.id, titulo: t.titulo, produto: t.produto, status: t.status as TarefaVisita["status"], prazo: t.prazo,
        responsaveis: t.responsaveis.map((id) => nomes.get(id)).filter((x): x is string => Boolean(x)),
        outroCliente: t.clienteId !== c.id ? nomeCliente(todos.get(t.clienteId)!) : null,
      }));
      const texto = textoPendenciasVisita(nomeCliente(c), v.assunto, lista, hoje, u.vendedor?.nome ?? null);
      if (!(await enviarRegistrado({ usuarioId: u.id, chatId: u.telegramChatId! }, "visitas", texto, { chave: chaveEnvio, referencia: refTarefas(idsPendenciasVisita(lista)) }))) n++;
    } catch (e) {
      console.warn("[telegram] pendências da visita falharam:", (e as Error).message);
    }
  }
  return n;
}

/**
 * Exemplo para o administrador ver como chegam as mensagens (Telegram > Administração > Enviar exemplo).
 * Usa o cliente com mais tarefas abertas e o vendedor da carteira dele. Não guarda a referência das tarefas:
 * responder ao exemplo não altera nada.
 */
export async function textosExemploTarefas(hoje: Date) {
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const abertas = await tx.estrategia.groupBy({
      by: ["clienteId"], where: { status: { in: ["A_FAZER", "EM_ANDAMENTO"] } },
      _count: { _all: true }, orderBy: { _count: { clienteId: "desc" } }, take: 1,
    });
    if (!abertas.length) return null;
    const cliente = await tx.cliente.findUniqueOrThrow({
      where: { id: abertas[0].clienteId }, select: { id: true, razaoSocial: true, nomeCurto: true, vendedorId: true },
    });
    const tarefas = await tx.estrategia.findMany({
      where: { clienteId: cliente.id, status: { in: ["A_FAZER", "EM_ANDAMENTO"] } },
      select: { id: true, titulo: true, produto: true, status: true, prazo: true, responsaveis: true },
    });
    const vid = cliente.vendedorId;
    const daCarteira = vid ? await tx.estrategia.findMany({
      where: { status: { in: ["A_FAZER", "EM_ANDAMENTO"] }, prazo: { not: null, lte: hoje }, responsaveis: { has: vid } },
      orderBy: [{ prazo: "asc" }, { prioridade: "desc" }], take: 100,
      select: { id: true, titulo: true, prazo: true, produto: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
    }) : [];
    const nomes = new Map((await tx.vendedor.findMany({ select: { id: true, nome: true } })).map((v) => [v.id, v.nome]));
    const vendedor = vid ? nomes.get(vid) ?? null : null;
    const lista: TarefaVisita[] = tarefas.map((t) => ({
      id: t.id, titulo: t.titulo, produto: t.produto, status: t.status as TarefaVisita["status"], prazo: t.prazo,
      responsaveis: t.responsaveis.map((id) => nomes.get(id)).filter((x): x is string => Boolean(x)), outroCliente: null,
    }));
    const aviso = `🧪 <i>Exemplo do que ${vendedor ? `o ${esc(vendedor)} recebe` : "o vendedor recebe"}. Responder a este exemplo não altera nada.</i>`;
    const visita = `${aviso}\n\n${textoPendenciasVisita(nomeCliente(cliente), "assunto da visita", lista, hoje, vendedor)}`;
    const manha = daCarteira.length
      ? `${aviso}\n\n☀️ <b>Bom dia, ${esc((vendedor ?? "").split(/\s+/)[0])}!</b>\n\n<b>📋 Planejamento: vencidas e para hoje</b>\n${listar(daCarteira, linhaTarefa(hoje), 20)}\n${DICA_RESPONDER}`
      : null;
    return { manha, visita };
  });
}
