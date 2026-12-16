"use client";

import { useEffect, useRef, useState } from "react";
import { aplicar, indexar, sugerir, type IndiceProdutos, type Sugestao } from "@/lib/sugestao-produto";

/**
 * Sugestão de nome de produto em qualquer campo de texto do sistema.
 * Um único ouvinte global (montado no layout, como a DicaGlobal): ao digitar algo que lembra um produto
 * ("hanierc", "preto enx", "red 20"), mostra até 6 nomes logo abaixo do campo.
 * - clique/toque, Enter ou Tab escolhe; ↑ ↓ navegam; Esc fecha;
 * - o trecho digitado é trocado pelo nome completo, o resto do texto fica igual;
 * - funciona em campos controlados pelo React (avisa a mudança com o evento "input").
 * Fica fora: campos que já têm lista própria (role=combobox, ex.: BuscaEmpresa), senha, e-mail, número, data
 * e qualquer campo (ou área) com data-sem-sugestao.
 */

type Campo = HTMLInputElement | HTMLTextAreaElement;
type Aberta = Sugestao & { campo: Campo; top?: number; bottom?: number; left: number; width: number };

const TIPOS = new Set(["text", "search", ""]);

function campoValido(el: EventTarget | null): el is Campo {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled && !el.closest("[data-sem-sugestao]");
  if (!(el instanceof HTMLInputElement)) return false;
  if (!TIPOS.has((el.getAttribute("type") ?? "").toLowerCase())) return false;
  if (el.readOnly || el.disabled || el.getAttribute("role") === "combobox" || el.hasAttribute("list")) return false;
  if (["email", "numeric", "decimal", "tel", "url"].includes(el.inputMode)) return false;
  if (/username|password|email|tel/.test(el.autocomplete)) return false;
  return !el.closest("[data-sem-sugestao]");
}

let cache: Promise<IndiceProdutos | null> | null = null;
function carregar() {
  cache ??= fetch("/api/produtos", { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { nomes?: string[] } | null) => (j?.nomes?.length ? indexar(j.nomes) : null))
    .catch(() => null)
    .then((i) => { if (!i) setTimeout(() => { cache = null; }, 60_000); return i; });
  return cache;
}

/** Troca o valor de um campo controlado pelo React de um jeito que o onChange perceba. */
function definirValor(campo: Campo, valor: string) {
  const proto = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

function posicionar(campo: Campo, s: Sugestao): Aberta {
  const r = campo.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(Math.max(r.width, 240), vw - 16);
  const left = Math.min(Math.max(8, r.left), vw - width - 8);
  // Perto do rodapé (teclado/barra do celular) abre para cima
  return r.bottom > vh * 0.6 ? { ...s, campo, bottom: vh - r.top + 4, left, width } : { ...s, campo, top: r.bottom + 4, left, width };
}

export function SugestaoProduto() {
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [ativo, setAtivo] = useState(0);
  const estado = useRef<{ aberta: Aberta | null; ativo: number; indice: IndiceProdutos | null; fechadoEm: string | null }>(
    { aberta: null, ativo: 0, indice: null, fechadoEm: null });

  useEffect(() => {
    const st = estado.current;
    const definir = (a: Aberta | null) => { st.aberta = a; st.ativo = 0; setAberta(a); setAtivo(0); };
    const mover = (i: number) => { st.ativo = i; setAtivo(i); };

    const avaliar = (campo: Campo) => {
      if (!st.indice || document.activeElement !== campo) return;
      const cur = campo.selectionStart ?? campo.value.length;
      if (campo.selectionEnd !== null && campo.selectionEnd !== cur) return definir(null);
      const s = sugerir(st.indice, campo.value, cur);
      // Depois do Esc não reabre para o mesmo trecho
      if (!s || st.fechadoEm === `${s.trecho.inicio}:${s.trecho.texto}`) return definir(null);
      st.fechadoEm = null;
      definir(posicionar(campo, s));
    };

    const focusin = (e: FocusEvent) => { if (campoValido(e.target)) carregar().then((i) => { st.indice = i; }); };
    const input = (e: Event) => {
      if (!campoValido(e.target)) return;
      const ev = e as InputEvent;
      // Apagando não sugere (deixa a pessoa corrigir em paz)
      if (ev.inputType?.startsWith("delete")) return definir(null);
      const campo = e.target;
      if (st.indice) avaliar(campo);
      else carregar().then((i) => { st.indice = i; avaliar(campo); });
    };
    const escolher = (nome: string) => {
      const a = st.aberta;
      if (!a) return;
      const r = aplicar(a.campo.value, a.trecho, nome);
      definir(null);
      definirValor(a.campo, r.valor);
      a.campo.focus();
      try { a.campo.setSelectionRange(r.cursor, r.cursor); } catch { /* campo sem seleção */ }
    };
    const keydown = (e: KeyboardEvent) => {
      const a = st.aberta;
      if (!a || e.target !== a.campo || e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        mover((st.ativo + (e.key === "ArrowDown" ? 1 : -1) + a.nomes.length) % a.nomes.length);
      } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault(); e.stopPropagation();
        escolher(a.nomes[st.ativo]);
      } else if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        st.fechadoEm = `${a.trecho.inicio}:${a.trecho.texto}`;
        definir(null);
      }
    };
    const fora = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.("[data-sugestao-produto]")) {
        e.preventDefault(); // não tira o foco do campo
        const nome = t.closest("[data-nome]")?.getAttribute("data-nome");
        if (nome) escolher(nome);
        return;
      }
      if (st.aberta && t !== st.aberta.campo) definir(null);
    };
    const focusout = (e: FocusEvent) => { if (st.aberta && e.target === st.aberta.campo) setTimeout(() => { if (document.activeElement !== st.aberta?.campo) definir(null); }, 0); };
    const rolar = () => {
      if (!st.aberta) return;
      if (!st.aberta.campo.isConnected) return definir(null);
      st.aberta = posicionar(st.aberta.campo, st.aberta); setAberta(st.aberta);
    };
    const cursorMudou = (e: Event) => { if (st.aberta && e.target === st.aberta.campo && e instanceof KeyboardEvent && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End")) definir(null); };

    document.addEventListener("focusin", focusin);
    document.addEventListener("focusout", focusout);
    document.addEventListener("input", input);
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("keyup", cursorMudou);
    document.addEventListener("pointerdown", fora, true);
    window.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", rolar);
    return () => {
      document.removeEventListener("focusin", focusin);
      document.removeEventListener("focusout", focusout);
      document.removeEventListener("input", input);
      document.removeEventListener("keydown", keydown, true);
      document.removeEventListener("keyup", cursorMudou);
      document.removeEventListener("pointerdown", fora, true);
      window.removeEventListener("scroll", rolar, true);
      window.removeEventListener("resize", rolar);
    };
  }, []);

  if (!aberta) return null;
  return (
    <ul data-sugestao-produto role="listbox" aria-label="Sugestões de produto"
      className="fixed z-[60] max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
      style={{ top: aberta.top, bottom: aberta.bottom, left: aberta.left, width: aberta.width }}>
      <li className="px-3 pb-1 pt-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">Produto · Enter ou toque para usar</li>
      {aberta.nomes.map((n, i) => (
        <li key={n} data-nome={n} role="option" aria-selected={i === ativo} onPointerEnter={() => { estado.current.ativo = i; setAtivo(i); }}
          className={`cursor-pointer truncate px-3 py-1.5 ${i === ativo ? "bg-blue-50 text-blue-700" : "text-slate-700"}`}>{n}</li>
      ))}
    </ul>
  );
}
