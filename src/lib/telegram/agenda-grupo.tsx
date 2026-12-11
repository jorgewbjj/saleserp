/**
 * Agenda de visitas da semana enviada como imagem num grupo do Telegram (pedido do Jorge, 2026-12-11).
 * - Parece um print da grade "Agenda da semana" da tela Programação: dias nas linhas, pessoas nas colunas.
 * - Só empresa + assunto: nada de valores (técnicos podem estar no grupo).
 * - O grupo é cadastrado com /grupo dentro dele e confirmado por um administrador na tela Telegram.
 * - No grupo o bot não responde perguntas: só posta este aviso.
 */
import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { ESCOPO_SISTEMA, prisma } from "../db";
import { chave } from "../dias-uteis";
import { DIAS_SEMANA, ddmm, segundaDaSemana } from "../datas";
import { dadosProgramacao, type ItemAgenda } from "../programacao";
import { chamarArquivo } from "./api";

// ---------- Grupo cadastrado ----------

export interface GrupoTelegram {
  chatId: string;
  titulo: string;
  pedidoEm: string;
  pedidoPor: string | null;
}

/** Grupo que recebe a agenda (confirmado) e pedido feito com /grupo esperando confirmação, guardados à parte:
 * um /grupo de outro grupo nunca desliga o que já está valendo. */
const CHAVES = { confirmado: "telegram.grupo", pendente: "telegram.grupo.pendente" } as const;
type Situacao = keyof typeof CHAVES;

export async function lerGrupo(qual: Situacao = "confirmado"): Promise<GrupoTelegram | null> {
  const c = await prisma.configuracao.findUnique({ where: { chave: CHAVES[qual] } });
  const v = c?.valor as Partial<GrupoTelegram> | undefined;
  return v?.chatId ? { chatId: v.chatId, titulo: v.titulo ?? "grupo", pedidoEm: v.pedidoEm ?? "", pedidoPor: v.pedidoPor ?? null } : null;
}

export async function gravarGrupo(qual: Situacao, g: GrupoTelegram | null) {
  const k = CHAVES[qual];
  if (!g) { await prisma.configuracao.deleteMany({ where: { chave: k } }); return; }
  const valor = { ...g };
  await prisma.configuracao.upsert({ where: { chave: k }, create: { chave: k, valor }, update: { valor } });
}

/** "/grupo" ou "/grupo@NomeDoBot" (no grupo o Telegram costuma acrescentar o @ do bot). */
export const ehComandoGrupo = (texto: string) => /^\/grupo(@\w+)?(\s|$)/i.test(texto.trim());

// ---------- Imagem ----------

interface Dia { chave: string; nome: string; ddmm: string; util: boolean; feriado: string | null; hoje: boolean }
interface Pessoa { id: string; nome: string; tipo: string }
export interface DadosGrade { dias: Dia[]; pessoas: Pessoa[]; celulas: Record<string, ItemAgenda[]>; titulo: string }

const ROTULO_TIPO: Record<string, string> = { TECNICO: "técnico", LABORATORIO: "laboratório" };
const LARGURA = 1280;
const COL_DIA = 120;
/** Todos os vendedores numa tabela só (até 10); acima disso divide. */
const MAX_POR_TABELA = 10;

/** Divide as pessoas em tabelas de até `max` colunas, equilibradas (11 = 6 + 5), como na tela. */
export const gruposDe = <T,>(xs: T[], max: number) => {
  const k = Math.max(1, Math.ceil(xs.length / max)), n = Math.ceil(xs.length / k);
  return Array.from({ length: k }, (_, i) => xs.slice(i * n, i * n + n)).filter((g) => g.length);
};

/** Vendedores em cima; técnicos e laboratório numa tabela à parte embaixo (pedido do Jorge, 2026-12-11). */
export const tabelasDe = <T extends { tipo: string }>(pessoas: T[]) => [
  ...gruposDe(pessoas.filter((p) => p.tipo === "VENDEDOR"), MAX_POR_TABELA),
  ...gruposDe(pessoas.filter((p) => p.tipo !== "VENDEDOR"), MAX_POR_TABELA),
];

/** Linhas que um texto ocupa numa coluna (estimativa: largura média de letra da Inter). */
const linhas = (texto: string, largura: number, fonte: number, fator = 0.58) =>
  Math.max(1, Math.ceil((texto.length * fonte * fator) / Math.max(40, largura - 16)));

const ALT_CAB = 92, ALT_TOPO_TABELA = 46, ESPACO = 18, RODAPE = 34;
const LH_EMPRESA = 22, LH_ASSUNTO = 19, MIN_CELULA = 52;

function alturaLinha(dia: Dia, grupo: Pessoa[], celulas: DadosGrade["celulas"], largura: number) {
  let max = MIN_CELULA;
  for (const pe of grupo) {
    const itens = celulas[`${pe.id}|${dia.chave}`] ?? [];
    const h = itens.reduce((s, c) => s + 8 + linhas(c.descricao.toUpperCase(), largura, 16, 0.64) * LH_EMPRESA + (c.assunto ? linhas(c.assunto, largura, 14) * LH_ASSUNTO : 0), 12);
    max = Math.max(max, h);
  }
  return max;
}

export function alturaImagem(d: DadosGrade) {
  const tabelas = tabelasDe(d.pessoas);
  let h = ALT_CAB + RODAPE;
  for (const g of tabelas) {
    const larg = (LARGURA - 32 - COL_DIA) / g.length;
    h += ALT_TOPO_TABELA + ESPACO + d.dias.reduce((s, dia) => s + alturaLinha(dia, g, d.celulas, larg), 0);
  }
  return Math.ceil(h);
}

function Grade({ d }: { d: DadosGrade }) {
  const tabelas = tabelasDe(d.pessoas);
  const borda = "1px solid #cbd5e1";
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#f1f5f9", fontFamily: "Inter", color: "#0f172a", padding: "0 16px" }}>
      <div style={{ display: "flex", alignItems: "center", height: ALT_CAB, gap: 14 }}>
        <div style={{ display: "flex", width: 52, height: 52, borderRadius: 12, background: "#2150E8", alignItems: "center", justifyContent: "center" }}>
          <svg width={40} height={40} viewBox="0 0 64 64">
            <path d="M41 18H26a7 7 0 0 0 0 14h12a7 7 0 0 1 0 14H23" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M36 18H41" fill="none" stroke="#10B981" strokeWidth="7" strokeLinecap="round" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 28, fontWeight: 800 }}>Agenda de visitas</div>
          <div style={{ fontSize: 17, color: "#475569" }}>{d.titulo}</div>
        </div>
      </div>
      {tabelas.map((grupo, gi) => {
        const larg = (LARGURA - 32 - COL_DIA) / grupo.length;
        return (
          <div key={gi} style={{ display: "flex", flexDirection: "column", background: "#fff", border: borda, borderRadius: 10, marginBottom: ESPACO, overflow: "hidden" }}>
            <div style={{ display: "flex", height: ALT_TOPO_TABELA, background: "#e2e8f0" }}>
              <div style={{ display: "flex", width: COL_DIA, alignItems: "center", paddingLeft: 10, fontSize: 15, fontWeight: 700, color: "#475569" }}>Dia</div>
              {grupo.map((pe) => (
                <div key={pe.id} style={{ display: "flex", width: larg, alignItems: "center", justifyContent: "center", borderLeft: borda, fontSize: 17, fontWeight: 800, textTransform: "uppercase" }}>
                  <span>{pe.nome.trim().split(/\s+/)[0]}</span>
                  {ROTULO_TIPO[pe.tipo] && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 700, textTransform: "none", color: "#92400e", background: "#fef3c7", borderRadius: 4, padding: "1px 5px" }}>{ROTULO_TIPO[pe.tipo]}</span>}
                </div>
              ))}
            </div>
            {d.dias.map((dia) => {
              const fundo = dia.hoje ? "#dbeafe" : dia.util ? "#ffffff" : "#f1f5f9";
              return (
                <div key={dia.chave} style={{ display: "flex", height: alturaLinha(dia, grupo, d.celulas, larg), borderTop: borda, background: fundo }}>
                  <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: COL_DIA, paddingLeft: 10, background: dia.hoje ? "#2150E8" : "transparent", color: dia.hoje ? "#fff" : dia.util ? "#334155" : "#94a3b8" }}>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{`${dia.nome}${dia.hoje ? " · hoje" : ""}`}</div>
                    <div style={{ fontSize: 13, color: dia.hoje ? "#dbeafe" : "#64748b" }}>{dia.ddmm}</div>
                    {dia.feriado && <div style={{ fontSize: 11, color: dia.hoje ? "#dbeafe" : "#94a3b8" }}>{dia.feriado.slice(0, 18)}</div>}
                  </div>
                  {grupo.map((pe) => {
                    const itens = d.celulas[`${pe.id}|${dia.chave}`] ?? [];
                    return (
                      <div key={pe.id} style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: larg, borderLeft: borda, padding: "6px 8px", gap: 8 }}>
                        {itens.map((c) => (
                          <div key={c.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
                            <div style={{ fontSize: 16, fontWeight: 700, textTransform: "uppercase", lineHeight: `${LH_EMPRESA}px`, color: dia.util ? "#0f172a" : "#94a3b8" }}>{c.descricao}</div>
                            {c.assunto && <div style={{ fontSize: 14, lineHeight: `${LH_ASSUNTO}px`, color: "#475569" }}>{c.assunto}</div>}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
      <div style={{ display: "flex", fontSize: 13, color: "#94a3b8" }}>Sales ERP · tela Programação</div>
    </div>
  );
}

let fontes: { name: string; data: Buffer; weight: 400 | 700 | 800; style: "normal" }[] | null = null;
function lerFontes() {
  if (fontes) return fontes;
  const pasta = path.join(process.cwd(), "public", "fontes");
  try {
    fontes = ([400, 700, 800] as const).map((w) => ({ name: "Inter", data: readFileSync(path.join(pasta, `inter-${w}.ttf`)), weight: w, style: "normal" as const }));
  } catch {
    fontes = []; // sem as fontes, usa a padrão do gerador (sem negrito)
  }
  return fontes;
}

export async function imagemAgenda(d: DadosGrade): Promise<Buffer> {
  const r = new ImageResponse(<Grade d={d} />, { width: LARGURA, height: alturaImagem(d), fonts: lerFontes() });
  return Buffer.from(await r.arrayBuffer());
}

// ---------- Dados e envio ----------

/** Agenda da semana de `hoje`, de todas as pessoas ativas (igual à tela Programação de quem vê a empresa toda). */
export async function dadosAgendaSemana(hoje: Date): Promise<DadosGrade> {
  const segunda = segundaDaSemana(hoje);
  const d = await dadosProgramacao(ESCOPO_SISTEMA, segunda, hoje);
  const dias = d.dias.map((x, i) => ({ chave: x.chave, nome: DIAS_SEMANA[i], ddmm: ddmm(x.data), util: x.util, feriado: x.feriado, hoje: x.hoje }));
  return {
    dias,
    pessoas: d.pessoas.map((p) => ({ id: p.id, nome: p.nome, tipo: p.tipo })),
    celulas: d.celulas,
    titulo: `Semana de ${dias[0].ddmm} a ${dias[4].ddmm}`,
  };
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Visitas de hoje em texto: vai só para o registro de envios (Jorge pediu a foto sem texto no grupo). */
export function legendaAgenda(d: DadosGrade) {
  const hoje = d.dias.find((x) => x.hoje);
  const titulo = `📅 <b>Agenda de visitas</b>${hoje ? ` · ${hoje.nome.toLowerCase()}, ${hoje.ddmm}` : ""}`;
  if (!hoje) return titulo;
  const linhasHoje = d.pessoas.flatMap((pe) => {
    const itens = d.celulas[`${pe.id}|${hoje.chave}`] ?? [];
    if (!itens.length) return [];
    return [`<b>${escHtml(pe.nome.trim().split(/\s+/)[0])}</b>: ${itens.map((c) => escHtml(c.descricao) + (c.assunto ? ` (${escHtml(c.assunto)})` : "")).join("; ")}`];
  });
  let s = titulo + (linhasHoje.length ? "\n" : "\nNinguém com visita marcada para hoje.");
  for (const l of linhasHoje) {
    if (s.length + l.length + 30 > 1000) { s += "\n… (veja a imagem)"; break; }
    s += "\n" + l;
  }
  return s;
}

/**
 * Envia a agenda ao grupo confirmado. Uma vez por dia (chave), a não ser que `manual`.
 * Retorna null se enviou, ou o motivo de não ter enviado.
 */
export async function enviarAgendaGrupo(hoje: Date, opcoes: { manual?: boolean; enviadoPorId?: string } = {}): Promise<string | null> {
  const grupo = await lerGrupo();
  if (!grupo) return "Nenhum grupo confirmado.";
  const k = `grupo-agenda:${chave(hoje)}`;
  if (!opcoes.manual && await prisma.telegramEnvio.findUnique({ where: { chave: k }, select: { id: true } })) return "Já enviada hoje.";
  if (!opcoes.manual) {
    // Falhou 3 vezes hoje (ex.: bot tirado do grupo): para até amanhã, em vez de tentar a cada minuto
    const falhas = await prisma.telegramEnvio.count({ where: { tipo: "grupo-agenda", ok: false, criadoEm: { gte: new Date(Date.now() - 6 * 3600_000) } } });
    if (falhas >= 3) return "Falhou 3 vezes hoje.";
  }
  const d = await dadosAgendaSemana(hoje);
  const temVisita = Object.values(d.celulas).some((l) => l.length);
  if (!temVisita && !opcoes.manual) {
    await prisma.telegramEnvio.create({ data: { usuarioId: null, tipo: "grupo-agenda", texto: "(agenda da semana vazia)", ok: true, chave: k } }).catch(() => undefined);
    return "Agenda da semana vazia.";
  }
  const legenda = legendaAgenda(d);
  let erro: string | null = null;
  let mensagemId: number | null = null;
  try {
    const png = await imagemAgenda(d);
    const r = await chamarArquivo<{ message_id?: number }>("sendPhoto", { chat_id: grupo.chatId }, "photo", png, "agenda.png");
    mensagemId = r?.message_id ?? null;
  } catch (e) {
    erro = (e as Error).message.slice(0, 300);
  }
  await prisma.telegramEnvio.create({
    data: {
      usuarioId: null, tipo: "grupo-agenda", texto: legenda.slice(0, 4000), ok: !erro, erro,
      chave: erro || opcoes.manual ? null : k, enviadoPorId: opcoes.enviadoPorId ?? null,
      mensagemId: mensagemId === null ? null : BigInt(mensagemId), referencia: `grupo:${grupo.chatId}`,
    },
  }).catch(() => undefined);
  if (erro) console.warn("[telegram] agenda do grupo falhou:", erro);
  return erro;
}
