/**
 * Notificações do app instalado (Web Push): iPhone (iOS 16.4+, só com o app na Tela de Início), Android e computador.
 * As chaves VAPID ficam só no .env do servidor (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY). Sem elas, fica desligado.
 * Os avisos são os mesmos do Telegram (enviarRegistrado em telegram/avisos.ts chama enviarPushDoAviso).
 */
import webpush from "web-push";
import { prisma } from "./db";

export const chavePublicaPush = () => process.env.VAPID_PUBLIC_KEY?.trim() || null;
const chavePrivada = () => process.env.VAPID_PRIVATE_KEY?.trim() || null;
export const pushLigado = () => Boolean(chavePublicaPush() && chavePrivada());

let configurado = false;
function configurar() {
  if (configurado) return true;
  if (!pushLigado()) return false;
  // A Apple exige um contato válido (mailto: ou https://) no "subject"
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || "mailto:avisos@sales-erp.invalid", chavePublicaPush()!, chavePrivada()!);
  configurado = true;
  return true;
}

export interface Notificacao {
  titulo: string;
  corpo: string;
  /** Página aberta ao tocar na notificação */
  url?: string;
  /** Mesma tag substitui a notificação anterior em vez de empilhar */
  tag?: string;
}

/** Manda para todos os aparelhos do usuário. Retorna quantos receberam. Aparelho que saiu (404/410) é apagado. */
export async function enviarPush(usuarioId: string, n: Notificacao): Promise<number> {
  if (!configurar()) return 0;
  const aparelhos = await prisma.pushAssinatura.findMany({ where: { usuarioId } });
  if (!aparelhos.length) return 0;
  const payload = JSON.stringify({ titulo: n.titulo, corpo: n.corpo, url: n.url ?? "/", tag: n.tag });
  let ok = 0;
  await Promise.all(aparelhos.map(async (a) => {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, payload, { TTL: 12 * 3600, urgency: "normal" });
      ok++;
      await prisma.pushAssinatura.update({ where: { id: a.id }, data: { ultimoEnvioEm: new Date() } }).catch(() => undefined);
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await prisma.pushAssinatura.delete({ where: { id: a.id } }).catch(() => undefined);
      else console.warn("[push] falhou:", status ?? "", (e as Error).message.slice(0, 200));
    }
  }));
  return ok;
}

// ---------- Do texto do Telegram (HTML) para a notificação ----------

const ENTIDADES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&#39;": "'" };
const semHtml = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&(lt|gt|amp|quot|#39);/g, (m) => ENTIDADES[m]);

/** Linhas que só fazem sentido no Telegram (ex.: "responda esta mensagem…") não vão para a notificação. */
const SO_TELEGRAM = /\bresponda\b|\bresponder\b|(^|\s)\/[a-z_]{3,}\b/i;

/**
 * Regra do Jorge: aviso objetivo e simples. Título = 1ª linha; corpo = até 4 linhas seguintes, curto.
 * O texto completo continua no Telegram e na tela do sistema.
 */
export function notificacaoDoHtml(html: string): { titulo: string; corpo: string } {
  const linhas = semHtml(html).split("\n").map((l) => l.trim()).filter(Boolean);
  const titulo = (linhas.shift() ?? "Sales ERP").slice(0, 80);
  const resto = linhas.filter((l) => !SO_TELEGRAM.test(l));
  const mostrar = resto.slice(0, 4);
  let corpo = mostrar.join("\n");
  if (resto.length > mostrar.length) corpo += `\n+${resto.length - mostrar.length} no app`;
  return { titulo, corpo: corpo.slice(0, 300) };
}

/** Página do sistema que a notificação abre, por tipo de aviso. */
const PAGINA: Record<string, string> = {
  manha: "/",
  resumo: "/",
  programado: "/",
  agenda_pergunta: "/",
  visitas: "/vendas/planejamento",
  ritmo: "/produtos/acompanhamento",
  amostra_cobranca: "/clientes/amostras",
  amostra_sem_telegram: "/clientes/amostras",
};

/** Chamado a cada aviso do Telegram enviado: manda o mesmo aviso, resumido, para os aparelhos da pessoa. */
export async function enviarPushDoAviso(usuarioId: string, tipo: string, html: string) {
  if (!pushLigado()) return 0;
  const { titulo, corpo } = notificacaoDoHtml(html);
  return enviarPush(usuarioId, { titulo, corpo, url: PAGINA[tipo] ?? "/", tag: tipo === "programado" || tipo === "manual" ? undefined : tipo });
}
