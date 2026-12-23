/**
 * Bot do Telegram rodando dentro do próprio servidor do ERP.
 * - Recebe mensagens por "long polling" (getUpdates): não precisa abrir porta nem mexer no Caddy.
 * - Agenda os avisos (manhã, ritmo de compra, resumo do fim da tarde e programado novo) verificando a cada minuto.
 * Só liga se TELEGRAM_BOT_TOKEN estiver no .env do servidor.
 */
import { comEscopo, prisma } from "../db";
import { chave, ehDiaUtil } from "../dias-uteis";
import { hojeBR } from "../datas";
import { chamar, digitando, enviarTexto, enviarTextoComId, token, type Atualizacao } from "./api";
import { esquecerConversa, iaLigada, perguntarIA } from "./ia";
import { estadoBot } from "./estado";
import { COMANDOS, agoraSP, ehCodigo, esc, interpretar, minutosDe, naJanela } from "./formato";
import { vincularPorCodigo, desvincular } from "./vinculo";
import { aguardandoAgenda, pareceConsulta, perguntarAgenda, registrarAgendaDoDia } from "./agenda-dia";
import { amostraDaMensagem, cobrarAmostras, falaDeResultado, responderAmostras } from "./amostras-cobranca";
import { listaDaMensagem, listarPendentes, pedeAmostras, pedeMais, proximaPagina, type RespostaComRef } from "./amostras-lista";
import { enviarRitmo, responderRitmo, ritmoDaMensagem } from "./ritmo-aviso";
import { responderTarefas, tarefasDaMensagem } from "./tarefas-resposta";
import { esquecerRascunho, pedeTarefaNova, rascunhoDe, tratarTarefaNova } from "./tarefa-nova";
import { ErroVoz, transcrever, vozLigada, type Audio } from "./voz";
import {
  SEM_PERMISSAO, contextoPorChat, podeComando, textoAgenda, textoAniversariantes, textoCliente,
  textoAjuda, textoFaturado, textoProgramado, textoTarefas, type Contexto,
} from "./consultas";
import { enviarPendenciasVisitas } from "./visitas-pendencias";
import { ehComandoGrupo, enviarAgendaGrupo, gravarGrupo, lerGrupo } from "./agenda-grupo";
import { AVISOS, avisarProgramadosNovos, avisoLigado, enviarManha, enviarResumo, lerHorarios, registrarConversa } from "./avisos";

const NAO_VINCULADO =
  "Este Telegram ainda não está ligado ao Sales ERP.\n\n" +
  "No sistema, abra o menu <b>Telegram</b>, toque em <b>Gerar código</b> e mande o código aqui (ou toque no link que aparece lá).";

// ---------- Respostas ----------

async function responderComando(ctx: Contexto, texto: string, chatId: bigint, respondeA?: number): Promise<string | RespostaComRef> {
  registrarConversa(ctx.usuario.id);
  // "Responder" numa cobrança de amostra: atualiza aquela amostra
  const amostraRespondida = await amostraDaMensagem(ctx.usuario.id, respondeA);
  if (amostraRespondida) {
    const parar = manterDigitando(chatId);
    try { return (await responderAmostras(ctx, texto, hojeBR(), { amostra: amostraRespondida }))!; } finally { parar(); }
  }
  // "Responder" na lista de amostras pendentes: "1 aprovada, 2 reprovada"
  const listaRespondida = texto.startsWith("/") || pedeMais(texto) ? null : await listaDaMensagem(ctx.usuario.id, respondeA);
  if (listaRespondida) {
    const parar = manterDigitando(chatId);
    try {
      const r = await responderAmostras(ctx, texto, hojeBR(), { lista: listaRespondida });
      if (r) return r;
    } finally { parar(); }
  }
  // "Responder" num aviso de ritmo de compra: confirma ou corrige o ritmo dos itens
  const ritmoRespondido = await ritmoDaMensagem(ctx.usuario.id, respondeA);
  if (ritmoRespondido) {
    const parar = manterDigitando(chatId);
    try { return await responderRitmo(ctx, texto, ritmoRespondido); } finally { parar(); }
  }
  // "Responder" num aviso com tarefas do Planejamento (manhã ou visita): atualiza as tarefas
  const tarefasRespondidas = await tarefasDaMensagem(ctx.usuario.id, respondeA);
  if (tarefasRespondidas) {
    const parar = manterDigitando(chatId);
    try { return (await responderTarefas(ctx, texto, hojeBR(), tarefasRespondidas))!; } finally { parar(); }
  }
  // Criar tarefa no Planejamento ("cria uma tarefa na Malwee…") ou responder ao que o bot perguntou dela
  if (texto.startsWith("/")) esquecerRascunho(ctx.usuario.id);
  else if (rascunhoDe(ctx.usuario.id) || pedeTarefaNova(texto)) {
    const parar = manterDigitando(chatId);
    try {
      const r = await tratarTarefaNova(ctx, texto, hojeBR());
      if (r) return r;
    } finally { parar(); }
  }
  // "Quais amostras tenho pendentes?": lista numerada para atualizar; "mais" traz a próxima página
  if (podeComando(ctx, "amostras")) {
    const r = pedeAmostras(texto) ? await listarPendentes(ctx, texto, hojeBR()) : pedeMais(texto) ? await proximaPagina(ctx, hojeBR()) : null;
    if (r) return r;
  }
  // Resultado de amostra ("a da Karsten aprovou") não pode virar visita na agenda: vem antes da pergunta da manhã
  const resultado = !pareceConsulta(texto) && falaDeResultado(texto);
  if (resultado) {
    const parar = manterDigitando(chatId);
    try {
      const r = await responderAmostras(ctx, texto, hojeBR(), null);
      if (r) return r;
    } finally { parar(); }
  }
  // Resposta à pergunta da manhã ("qual a programação de hoje?") vira visitas na agenda
  if (!pareceConsulta(texto) && await aguardandoAgenda(ctx.usuario.id, hojeBR())) {
    const parar = manterDigitando(chatId);
    try { return await registrarAgendaDoDia(ctx, texto, hojeBR()); } finally { parar(); }
  }
  // Mensagem solta sobre amostras da última lista ou cobradas (ex.: "na 2 o cliente pediu mais prazo")
  if (!pareceConsulta(texto)) {
    const parar = manterDigitando(chatId);
    try {
      const r = resultado ? null : await responderAmostras(ctx, texto, hojeBR(), null);
      if (r) return r;
      // Mensagem solta sobre tarefas avisadas nos últimos dias (ex.: "a cotação da Karsten está feita")
      const t = await responderTarefas(ctx, texto, hojeBR(), null);
      if (t) return t;
    } finally { parar(); }
  }
  // Pergunta livre (sem barra) vai para o Claude quando a IA está ligada
  if (iaLigada() && !texto.startsWith("/")) {
    const parar = manterDigitando(chatId);
    try { return (await perguntarIA(ctx, texto, hojeBR())).html; } finally { parar(); }
  }
  const pedido = interpretar(texto);
  if (!pedido) return "Não entendi. 🤔\n\n" + textoAjuda(ctx);
  const { cmd, arg } = pedido;
  if (!podeComando(ctx, cmd)) return SEM_PERMISSAO;
  const hoje = hojeBR();
  switch (cmd) {
    case "start":
    case "ajuda": return textoAjuda(ctx);
    case "faturado": return textoFaturado(ctx, hoje);
    case "programado": return textoProgramado(ctx, hoje);
    case "agenda": return textoAgenda(ctx, hoje, arg);
    case "aniversariantes": return textoAniversariantes(ctx, hoje);
    case "tarefas": return textoTarefas(ctx, hoje);
    case "amostras": return (await listarPendentes(ctx, arg, hoje, true))!;
    case "cliente": return textoCliente(ctx, hoje, arg);
    case "avisos": {
      const { manha, resumo } = await lerHorarios();
      return ["<b>🔔 Seus avisos automáticos</b>", "",
        ...AVISOS.filter((a) => ctx.permissoes.has(a.permissao)).map((a) => `${avisoLigado(ctx, a.id) ? "✅" : "⛔"} ${esc(a.nome)} (${a.quando})`),
        "", `Manhã: ${manha} · Fim da tarde: ${resumo} (dias úteis).`,
        "Para ligar ou desligar, abra o menu <b>Telegram</b> no sistema."].join("\n");
    }
    case "sair":
      esquecerConversa(ctx.usuario.id);
      await desvincular(ctx.usuario.id, ctx.usuario.id);
      return "👋 Pronto, este Telegram foi desligado do Sales ERP. Para ligar de novo, gere um código no sistema.";
  }
}

/** Manda a resposta; a que tem referência (lista de amostras) fica registrada para reconhecer a resposta a ela. */
async function enviarResposta(ctx: Contexto, chatId: bigint, r: string | RespostaComRef, antes = "") {
  if (typeof r === "string") { await enviarTexto(chatId, antes + r); return; }
  const { erro, mensagemId } = await enviarTextoComId(chatId, antes + r.html);
  await prisma.telegramEnvio.create({ data: {
    usuarioId: ctx.usuario.id, tipo: r.tipo, texto: r.html.slice(0, 4000), ok: !erro, erro,
    mensagemId: mensagemId === null ? null : BigInt(mensagemId), referencia: r.referencia,
  } });
}

export async function tratarAtualizacao(a: Atualizacao) {
  const m = a.message;
  if (!m || m.from?.is_bot) return;
  if (m.chat.type === "group" || m.chat.type === "supergroup") { await tratarGrupo(m); return; }
  if (m.chat.type !== "private") return; // só conversa direta: dados de carteira não vão para grupos
  const chatId = BigInt(m.chat.id);
  const audio = m.voice ?? m.audio;
  if (!m.text && audio) { await tratarVoz(chatId, audio, m.reply_to_message?.message_id); return; }
  if (!m.text) return;
  const texto = m.text.trim().slice(0, 1500);

  const ctx = await contextoPorChat(chatId);
  if (ctx === "inativo") { await enviarTexto(chatId, "Seu acesso ao Sales ERP está desativado."); return; }

  // Vínculo: "/start CODIGO" (link) ou o código digitado
  const possivelCodigo = texto.replace(/^\/start(@\w+)?\s*/i, "");
  if ((texto.startsWith("/start") && possivelCodigo) || (!ctx && ehCodigo(texto))) {
    if (ehCodigo(possivelCodigo)) {
      const nomeTg = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") + (m.from?.username ? ` (@${m.from.username})` : "");
      const u = await vincularPorCodigo(possivelCodigo, chatId, nomeTg || "Telegram");
      if (u) {
        const novo = await contextoPorChat(chatId);
        await enviarTexto(chatId, `✅ Pronto! Este Telegram está ligado ao usuário <b>${esc(u.nome)}</b> no Sales ERP.\n\n` +
          (novo && novo !== "inativo" ? textoAjuda(novo) : ""));
        return;
      }
      await enviarTexto(chatId, "Esse código não vale mais (passou de 30 minutos ou já foi usado). Gere outro no sistema, no menu <b>Telegram</b>.");
      return;
    }
  }

  if (!ctx) { await enviarTexto(chatId, NAO_VINCULADO); return; }
  try {
    await enviarResposta(ctx, chatId, await responderComando(ctx, texto, chatId, m.reply_to_message?.message_id));
  } catch (e) {
    console.warn("[telegram] erro na consulta:", (e as Error).message);
    await enviarTexto(chatId, "Deu um erro ao buscar essa informação. Tente de novo em instantes.");
  }
}

/**
 * No grupo o bot não responde perguntas (dados de carteira não vão para grupos).
 * Só entende /grupo (pede para receber a agenda de visitas; um administrador confirma na tela Telegram)
 * e a troca de id quando o grupo vira supergrupo.
 */
async function tratarGrupo(m: NonNullable<Atualizacao["message"]>) {
  const chatId = String(m.chat.id);
  if (m.migrate_to_chat_id) {
    for (const qual of ["confirmado", "pendente"] as const) {
      const g = await lerGrupo(qual);
      if (g && g.chatId === chatId) await gravarGrupo(qual, { ...g, chatId: String(m.migrate_to_chat_id) });
    }
    return;
  }
  if (!m.text || !ehComandoGrupo(m.text)) return;
  const atual = await lerGrupo();
  if (atual?.chatId === chatId) {
    await enviarTexto(chatId, "✅ Este grupo já recebe a agenda de visitas do Sales ERP.");
    return;
  }
  const quem = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") + (m.from?.username ? ` (@${m.from.username})` : "");
  await gravarGrupo("pendente", { chatId, titulo: m.chat.title ?? "grupo", pedidoEm: new Date().toISOString(), pedidoPor: quem || null });
  await enviarTexto(chatId,
    "📅 Pedido recebido. Para este grupo receber a <b>agenda de visitas</b> nos dias úteis, um administrador precisa confirmar no Sales ERP, menu <b>Telegram</b>.");
}

/** Nomes curtos dos clientes da carteira (os que mais compram primeiro), para o Whisper acertar a grafia. */
async function nomesDeClientes(ctx: Contexto) {
  try {
    const lista = await comEscopo(ctx.escopo, (tx) => tx.cliente.findMany({ select: { razaoSocial: true, nomeCurto: true }, take: 400 }));
    const nomes = [...new Set(lista.map((c) => (c.nomeCurto || c.razaoSocial.split(/\s+/).slice(0, 2).join(" ")).trim()))].filter(Boolean);
    let s = "";
    for (const n of nomes) { if (s.length + n.length > 520) break; s += (s ? ", " : "") + n; }
    return s;
  } catch { return ""; }
}

/** Mensagem de voz: só para quem já está ligado; transcreve e responde como pergunta escrita. */
async function tratarVoz(chatId: bigint, audio: Audio, respondeA?: number) {
  const ctx = await contextoPorChat(chatId);
  if (ctx === "inativo") { await enviarTexto(chatId, "Seu acesso ao Sales ERP está desativado."); return; }
  if (!ctx) { await enviarTexto(chatId, NAO_VINCULADO); return; }
  if (!vozLigada()) { await enviarTexto(chatId, "🎤 Ainda não entendo áudio por aqui. Mande a pergunta escrita, por favor."); return; }
  const parar = manterDigitando(chatId);
  let texto: string;
  try {
    texto = (await transcrever(audio, await nomesDeClientes(ctx))).slice(0, 1500);
  } catch (e) {
    parar();
    const msg = e instanceof ErroVoz ? e.message : "Não consegui ouvir o áudio agora.";
    if (!(e instanceof ErroVoz)) console.warn("[telegram] voz:", (e as Error).message);
    await enviarTexto(chatId, `🎤 ${esc(msg)} Se preferir, mande a pergunta escrita.`);
    return;
  }
  parar();
  if (!texto) { await enviarTexto(chatId, "🎤 Não consegui entender o áudio. Pode repetir ou escrever?"); return; }
  // Comandos que mexem no vínculo não valem por voz (evita desligar sem querer)
  const seguro = texto.replace(/^\/+/, "");
  try {
    const pedido = iaLigada() ? null : interpretar(seguro);
    const resposta = pedido && (pedido.cmd === "sair" || pedido.cmd === "start")
      ? "Por voz eu só respondo perguntas. Para sair, digite /sair."
      : await responderComando(ctx, seguro, chatId, respondeA);
    await enviarResposta(ctx, chatId, resposta, `🎤 <i>Entendi:</i> "${esc(texto)}"\n\n`);
  } catch (e) {
    console.warn("[telegram] erro na consulta por voz:", (e as Error).message);
    await enviarTexto(chatId, "Deu um erro ao buscar essa informação. Tente de novo em instantes.");
  }
}

/** "digitando…" some depois de 5 s no Telegram: renova enquanto a IA trabalha. */
function manterDigitando(chatId: bigint) {
  void digitando(chatId);
  const t = setInterval(() => void digitando(chatId), 4_500);
  return () => clearInterval(t);
}

// ---------- Recebimento (long polling) ----------

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ciclo() {
  let offset = 0;
  let falhas = 0;
  while (token()) {
    try {
      const lista = await chamar<Atualizacao[]>("getUpdates", { offset, timeout: 50, allowed_updates: ["message"] }, 65_000);
      estadoBot.ultimoContato = new Date();
      estadoBot.ultimoErro = null;
      falhas = 0;
      for (const a of lista) {
        offset = a.update_id + 1;
        try { await tratarAtualizacao(a); } catch (e) { console.warn("[telegram] mensagem com erro:", (e as Error).message); }
      }
    } catch (e) {
      falhas++;
      estadoBot.ultimoErro = (e as Error).message.slice(0, 200);
      console.warn("[telegram] getUpdates falhou:", estadoBot.ultimoErro);
      await espera(Math.min(60_000, 5_000 * falhas));
    }
  }
  estadoBot.rodando = false;
}

async function prepararBot() {
  // Se um dia alguém configurou webhook, o getUpdates não funciona: desliga.
  await chamar("deleteWebhook", { drop_pending_updates: false }).catch(() => undefined);
  const eu = await chamar<{ username?: string; first_name?: string }>("getMe");
  estadoBot.usuarioBot = eu.username ?? null;
  estadoBot.nomeBot = eu.first_name ?? null;
  await chamar("setMyCommands", {
    commands: COMANDOS.map((c) => ({ command: c.cmd, description: c.descricao.slice(0, 256) })),
    language_code: "pt",
  }).catch(() => undefined);
  await chamar("setMyCommands", { commands: COMANDOS.map((c) => ({ command: c.cmd, description: c.descricao.slice(0, 256) })) }).catch(() => undefined);
  // Nos grupos o menu mostra só o /grupo
  await chamar("setMyCommands", {
    commands: [{ command: "grupo", description: "Receber a agenda de visitas neste grupo" }],
    scope: { type: "all_group_chats" },
  }).catch(() => undefined);
}

// ---------- Agenda dos avisos ----------

let rodandoAgenda = false;
async function verificarAgenda() {
  if (rodandoAgenda || !token()) return;
  rodandoAgenda = true;
  try {
    const hoje = hojeBR();
    await avisarProgramadosNovos(hoje);
    const { minutos } = agoraSP();
    const extras = new Set((await prisma.diaNaoUtil.findMany({ where: { data: hoje } })).map((d) => chave(d.data)));
    if (!ehDiaUtil(hoje, extras)) return;
    const h = await lerHorarios();
    const manha = minutosDe(h.manha), resumo = minutosDe(h.resumo);
    // Janela: do horário até 3 horas depois (se o servidor ficou fora, não manda bom-dia à noite)
    if (manha !== null && naJanela(minutos, manha, manha + 180)) {
      await enviarManha(hoje);
      await perguntarAgenda(hoje);
      await enviarRitmo(hoje);
    }
    const amostras = minutosDe(h.amostras);
    if (amostras !== null && naJanela(minutos, amostras, amostras + 180)) await cobrarAmostras(hoje);
    if (resumo !== null && naJanela(minutos, resumo, resumo + 180)) await enviarResumo(hoje);
    const visitas = minutosDe(h.visitas);
    if (visitas !== null && naJanela(minutos, visitas, visitas + 180)) await enviarPendenciasVisitas(hoje);
    const grupo = minutosDe(h.grupo);
    if (grupo !== null && naJanela(minutos, grupo, grupo + 180)) await enviarAgendaGrupo(hoje);
  } catch (e) {
    console.warn("[telegram] agenda de avisos:", (e as Error).message);
  } finally {
    rodandoAgenda = false;
  }
}

/** Chamado uma vez ao subir o servidor (src/instrumentation.ts). */
export function iniciarTelegram() {
  const g = globalThis as { __telegramIniciado?: boolean };
  if (g.__telegramIniciado || !token()) return;
  g.__telegramIniciado = true;
  estadoBot.rodando = true;
  void (async () => {
    for (let tentativa = 1; ; tentativa++) {
      try { await prepararBot(); break; } catch (e) {
        estadoBot.ultimoErro = (e as Error).message.slice(0, 200);
        console.warn("[telegram] não conectou:", estadoBot.ultimoErro);
        if (/unauthorized|not found/i.test(estadoBot.ultimoErro)) { estadoBot.rodando = false; return; } // token errado
        await espera(Math.min(300_000, 15_000 * tentativa));
      }
    }
    console.log(`[telegram] bot @${estadoBot.usuarioBot} ligado`);
    void ciclo();
    setTimeout(() => void verificarAgenda(), 15_000).unref?.();
    setInterval(() => void verificarAgenda(), 60_000).unref?.();
  })();
}
