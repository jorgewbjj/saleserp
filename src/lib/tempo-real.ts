import { EventEmitter } from "node:events";

/**
 * Avisos em tempo real dentro do servidor (um processo só, no Docker).
 * As telas abertas recebem só "mudou" e buscam de novo pela API, que aplica a carteira (RLS):
 * assim ninguém recebe dado de cliente que não pode ver.
 */
export interface AvisoMudanca { canal: string; id: string | null; tipo: "criou" | "editou" | "excluiu"; por: string; porNome: string }
/** Quem está com a tela aberta; `alvo` = id da linha (estratégia/projeto) em que a pessoa está digitando agora. */
export interface PessoaPresente { id: string; nome: string; alvo: string | null }
export interface Presenca { canal: string; pessoas: PessoaPresente[] }

interface Conexao { nome: string; n: number; alvo: string | null }
const g = globalThis as unknown as { __barramento?: EventEmitter; __presenca?: Map<string, Map<string, Conexao>> };
export const barramento = (g.__barramento ??= new EventEmitter().setMaxListeners(500));
const presenca = (g.__presenca ??= new Map());

export function avisar(a: AvisoMudanca) { barramento.emit("mudanca", a); }

function emitirPresenca(canal: string) {
  barramento.emit("presenca", { canal, pessoas: quemEsta(canal) } satisfies Presenca);
}
export function entrar(canal: string, usuarioId: string, nome: string) {
  const m = presenca.get(canal) ?? new Map();
  const atual = m.get(usuarioId);
  m.set(usuarioId, { nome, n: (atual?.n ?? 0) + 1, alvo: atual?.alvo ?? null });
  presenca.set(canal, m);
  emitirPresenca(canal);
}
export function sair(canal: string, usuarioId: string) {
  const m = presenca.get(canal);
  const atual = m?.get(usuarioId);
  if (!m || !atual) return;
  if (atual.n <= 1) m.delete(usuarioId); else atual.n--;
  emitirPresenca(canal);
}
/** Marca em que linha a pessoa está mexendo (null = em nenhuma). Só vale para quem está com a tela aberta. */
export function focar(canal: string, usuarioId: string, alvo: string | null) {
  const atual = presenca.get(canal)?.get(usuarioId);
  if (!atual || atual.alvo === alvo) return;
  atual.alvo = alvo;
  emitirPresenca(canal);
}
export function quemEsta(canal: string): PessoaPresente[] {
  return [...(presenca.get(canal)?.entries() ?? [])]
    .map(([id, x]) => ({ id, nome: x.nome, alvo: x.alvo }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
