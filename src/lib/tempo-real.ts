import { EventEmitter } from "node:events";

/**
 * Avisos em tempo real dentro do servidor (um processo só, no Docker).
 * As telas abertas recebem só "mudou" e buscam de novo pela API, que aplica a carteira (RLS):
 * assim ninguém recebe dado de cliente que não pode ver.
 */
export interface AvisoMudanca { canal: string; id: string | null; tipo: "criou" | "editou" | "excluiu"; por: string; porNome: string }
export interface Presenca { canal: string; nomes: string[] }

const g = globalThis as unknown as { __barramento?: EventEmitter; __presenca?: Map<string, Map<string, { nome: string; n: number }>> };
export const barramento = (g.__barramento ??= new EventEmitter().setMaxListeners(500));
const presenca = (g.__presenca ??= new Map());

export function avisar(a: AvisoMudanca) { barramento.emit("mudanca", a); }

function emitirPresenca(canal: string) {
  const m = presenca.get(canal);
  barramento.emit("presenca", { canal, nomes: m ? [...m.values()].map((x) => x.nome) : [] } satisfies Presenca);
}
export function entrar(canal: string, usuarioId: string, nome: string) {
  const m = presenca.get(canal) ?? new Map();
  const atual = m.get(usuarioId);
  m.set(usuarioId, { nome, n: (atual?.n ?? 0) + 1 });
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
export function quemEsta(canal: string) {
  return [...(presenca.get(canal)?.values() ?? [])].map((x) => x.nome);
}
