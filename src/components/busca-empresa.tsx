"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface OpcaoEmpresa { id: string; nome: string; codigo?: string | null; /** Também entra na busca (ex.: razão social completa). */ completo?: string | null }

/** Minúsculas e sem acento, para "cotemin" achar "COTEMINAS" e "fabrica" achar "FÁBRICA". */
export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Todas as palavras digitadas precisam aparecer (em qualquer ordem). Quem começa com o termo vem primeiro. */
export function filtrarEmpresas<T extends OpcaoEmpresa>(lista: T[], termo: string, max = 50): T[] {
  const t = normalizar(termo.trim());
  if (!t) return lista.slice(0, max);
  const partes = t.split(/\s+/);
  const achados: { o: T; peso: number }[] = [];
  for (const o of lista) {
    const alvo = normalizar(`${o.nome} ${o.codigo ?? ""} ${o.completo ?? ""}`);
    if (!partes.every((p) => alvo.includes(p))) continue;
    const nome = normalizar(o.nome);
    achados.push({ o, peso: nome.startsWith(t) ? 0 : nome.split(/\s+/).some((w) => w.startsWith(partes[0])) ? 1 : 2 });
  }
  return achados.sort((a, b) => a.peso - b.peso || a.o.nome.localeCompare(b.o.nome)).slice(0, max).map((x) => x.o);
}

/** Destaca no nome o trecho digitado. */
function Realce({ texto, termo }: { texto: string; termo: string }) {
  const t = normalizar(termo.trim().split(/\s+/)[0] ?? "");
  const i = t ? normalizar(texto).indexOf(t) : -1;
  if (i < 0) return <>{texto}</>;
  return <>{texto.slice(0, i)}<mark className="rounded bg-yellow-100 px-0 text-inherit">{texto.slice(i, i + t.length)}</mark>{texto.slice(i + t.length)}</>;
}

/**
 * Campo de empresa com busca ao digitar.
 * - modo "id": grava o id da empresa escolhida num campo escondido (`name`).
 * - modo "nome": o próprio texto é o valor (aceita empresa nova, como no programado).
 */
export function BuscaEmpresa({
  opcoes, name, valor, aoMudar, modo = "id", placeholder = "Digite para buscar a empresa", obrigatorio, autoFocus,
  extras = [], vazio, className = "", criar, nomeItem = "empresa", classeCampo, semIcone, desabilitado, rotulo, aoEscolher,
}: {
  opcoes: OpcaoEmpresa[]; name?: string; valor?: string | null; aoMudar?: (id: string, nome: string) => void;
  modo?: "id" | "nome"; placeholder?: string; obrigatorio?: boolean; autoFocus?: boolean;
  /** Opções fixas no fim da lista (ex.: "Outro"). */
  extras?: OpcaoEmpresa[];
  /** Opção para limpar (ex.: "Todos os clientes"). */
  vazio?: string;
  className?: string;
  /** Oferece "+ Cadastrar" quando o texto não bate com nenhuma opção. */
  criar?: { rotulo: string; acao: (texto: string) => void };
  /** Palavra usada nas mensagens ("empresa", "produto"). */
  nomeItem?: string;
  /** Classes do campo no lugar do estilo padrão (ex.: célula de planilha). */
  classeCampo?: string;
  semIcone?: boolean;
  desabilitado?: boolean;
  rotulo?: string;
  /** Modo lista (vários itens): chamado só ao escolher uma opção; o campo volta vazio para escolher outra. */
  aoEscolher?: (nome: string) => void;
}) {
  const todas = useMemo(() => [...opcoes, ...extras], [opcoes, extras]);
  const nomeDe = (id: string | null | undefined) => (modo === "nome" ? id ?? "" : todas.find((o) => o.id === id)?.nome ?? "");
  const [id, setId] = useState(modo === "id" ? valor ?? "" : "");
  const [texto, setTexto] = useState(nomeDe(valor));
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const listId = useId();

  // Com uma empresa escolhida e o texto igual ao nome dela, mostra a lista toda ao abrir
  const termo = modo === "id" && id && texto === nomeDe(id) ? "" : texto;
  const NOVO = "__novo__";
  const exato = !!termo.trim() && opcoes.some((o) => normalizar(o.nome).trim() === normalizar(termo).trim());
  const podeCriar = !!criar && !!termo.trim() && !exato;
  const achados = useMemo(() => {
    const f = filtrarEmpresas(opcoes, termo);
    return [...f, ...extras, ...(podeCriar ? [{ id: NOVO, nome: termo.trim() }] : [])];
  }, [opcoes, extras, termo, podeCriar]);

  useEffect(() => {
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) fechar(); };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  });
  useEffect(() => { lista.current?.children[ativo]?.scrollIntoView({ block: "nearest" }); }, [ativo]);
  // Modo nome: valor que muda por fora (ex.: outro usuário editou) entra quando o campo não está em uso
  useEffect(() => {
    if (modo === "nome" && !aberto && !aoEscolher) setTexto(valor ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  function escolher(o: OpcaoEmpresa | null) {
    if (o?.id === NOVO && criar) {
      const nome = o.nome.trim();
      setTexto(aoEscolher ? "" : nome); setAberto(false);
      criar.acao(nome);
      return;
    }
    if (aoEscolher) {
      setTexto(""); setAtivo(0);
      if (o) aoEscolher(o.nome);
      return;
    }
    const nid = o?.id ?? "", nnome = o?.nome ?? "";
    setId(nid); setTexto(nnome); setAberto(false);
    aoMudar?.(modo === "nome" ? nnome : nid, nnome);
  }
  function fechar() {
    if (!aberto) return;
    setAberto(false);
    // No modo id, texto que não bate com nenhuma empresa volta para a escolhida
    if (modo === "id") setTexto(nomeDe(id));
  }

  return (
    <div ref={caixa} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={modo === "id" ? id : texto} />}
      <div className="relative">
        {!semIcone && <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>}
        <input
          type="text" role="combobox" aria-expanded={aberto} aria-controls={listId} aria-autocomplete="list"
          value={texto} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" autoCorrect="off" spellCheck={false}
          required={obrigatorio && modo === "nome"} disabled={desabilitado} aria-label={rotulo}
          className={classeCampo ? `${classeCampo} scroll-mt-24 pr-7` : "input scroll-mt-24 pl-9 pr-8"}
          onFocus={(e) => {
            setAberto(true); setAtivo(0); e.target.select();
            // No celular, sobe o campo para a lista de empresas caber acima do teclado
            const el = e.target;
            if (window.innerWidth < 640) setTimeout(() => el.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
          }}
          onChange={(e) => {
            setTexto(e.target.value); setAberto(true); setAtivo(0);
            if (modo === "nome" && !aoEscolher) aoMudar?.(e.target.value, e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAberto(true); setAtivo((a) => Math.min(a + 1, achados.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && aberto && achados[ativo]) { e.preventDefault(); escolher(achados[ativo]); }
            else if (e.key === "Escape") { e.stopPropagation(); fechar(); }
          }}
        />
        {texto && !desabilitado && (
          <button type="button" aria-label="Limpar" onClick={() => { setTexto(""); setId(""); setAberto(true); if (!aoEscolher) aoMudar?.("", ""); }}
            className="absolute right-1 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-slate-400 hover:text-slate-700">✕</button>
        )}
      </div>
      {/* Campo escondido não valida "required": este impede enviar sem escolher */}
      {obrigatorio && modo === "id" && (
        <input tabIndex={-1} aria-hidden className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0" required value={id} onChange={() => {}} />
      )}
      {aberto && (
        <ul ref={lista} id={listId} role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {vazio && !termo && (
            <li role="option" aria-selected={!id} onPointerDown={(e) => { e.preventDefault(); escolher(null); }}
              className="cursor-pointer px-3 py-2 text-slate-500 hover:bg-slate-50">{vazio}</li>
          )}
          {achados.map((o, i) => (
            <li key={o.id} role="option" aria-selected={i === ativo}
              onPointerDown={(e) => { e.preventDefault(); escolher(o); }}
              onPointerEnter={() => setAtivo(i)}
              className={`cursor-pointer px-3 py-2 ${o.id === NOVO ? "border-t border-slate-100 font-semibold text-blue-700" : ""} ${i === ativo ? "bg-blue-50 text-blue-800" : ""} ${o.id === id ? "font-semibold" : ""}`}>
              {o.id === NOVO ? <>+ {criar?.rotulo} “{o.nome}”</> : <Realce texto={o.nome} termo={termo} />}
              {o.codigo && <span className="ml-1.5 text-xs text-slate-400">{o.codigo}</span>}
            </li>
          ))}
          {achados.length === extras.length && termo && !podeCriar && (
            <li className="px-3 py-2 text-slate-500">
              {modo === "nome" ? <>Nenhuma {nomeItem} com “{texto}”. Será criada como nova.</> : <>Nenhuma {nomeItem} com “{texto}”.</>}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
