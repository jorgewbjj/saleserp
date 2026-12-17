"use client";

import { BarraPresenca, SeloEditando, anelEditando, useFocoAoVivo, type PessoaPresente } from "@/components/presenca";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClienteBase, LinhaEstrategia } from "@/lib/planejamento";
import { BuscaEmpresa, type OpcaoEmpresa } from "@/components/busca-empresa";
import { BuscaProdutos } from "@/components/busca-produtos";
import { juntarProdutos } from "@/lib/lista-produtos";
import { FECHADAS, FILTRO_PADRAO, filtroParaQuery, normalizar, passaFiltro, type FiltroPlanejamento } from "@/lib/planejamento-filtro";
import { dica, EXPLICA } from "@/lib/explicacoes";
import { chaveCliente } from "@/lib/grupos-cliente";
import { crescimento } from "@/lib/clientes-abc";
import { SetaCrescimento } from "@/components/seta-crescimento";

type Campo = "titulo" | "produto" | "descricao" | "status" | "prioridade" | "responsaveis" | "prazo" | "potencial";
type Valores = Partial<Pick<LinhaEstrategia, Campo>>;

export const STATUS = {
  A_FAZER: { nome: "A fazer", cor: "bg-slate-100 text-slate-700" },
  EM_ANDAMENTO: { nome: "Em andamento", cor: "bg-blue-100 text-blue-800" },
  CONCLUIDA: { nome: "Concluída", cor: "bg-green-100 text-green-800" },
  PAUSADA: { nome: "Pausada", cor: "bg-amber-100 text-amber-800" },
  CANCELADA: { nome: "Cancelada", cor: "bg-rose-100 text-rose-700" },
} as const;
/** Espera depois da última tecla antes de salvar. */
export const ESPERA_TEXTO = 700;

export const brl0 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const lerValor = (s: string) => {
  const t = s.replace(/[R$\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/\.(?=\d{3}(\D|$))/g, ""));
  return Number.isFinite(n) ? n : NaN;
};

/** Campo de texto "invisível" (estilo planilha): o que se digita fica local até salvar; mudanças de outros entram quando não está em foco. */
export function CampoTexto({ valor, aoMudar, placeholder, className = "", autoFocus, multilinha, rotulo, desabilitado }: {
  valor: string | null; aoMudar: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean;
  /** "notas": caixa grande; "cresce": uma linha que cresce com o texto (Enter não quebra linha). */
  multilinha?: "notas" | "cresce"; rotulo: string; desabilitado?: boolean;
}) {
  const [v, setV] = useState(valor ?? "");
  const foco = useRef(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!foco.current) setV(valor ?? ""); }, [valor]);
  // Altura acompanha o texto
  useEffect(() => {
    const el = ref.current;
    if (!el || multilinha !== "cresce") return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [v, multilinha]);
  const comum = {
    value: v, placeholder, "aria-label": rotulo, disabled: desabilitado, autoFocus,
    onFocus: () => { foco.current = true; },
    onBlur: () => { foco.current = false; },
  };
  if (multilinha) {
    return <textarea {...comum} ref={ref} rows={multilinha === "cresce" ? 1 : 3}
      className={`celula ${multilinha === "cresce" ? "resize-none overflow-hidden leading-snug" : ""} ${className}`}
      onKeyDown={(e) => { if (multilinha === "cresce" && e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
      onChange={(e) => { const t = multilinha === "cresce" ? e.target.value.replace(/\n/g, " ") : e.target.value; setV(t); aoMudar(t); }} />;
  }
  return <input {...comum} type="text" autoComplete="off" className={`celula ${className}`} onChange={(e) => { setV(e.target.value); aoMudar(e.target.value); }}
    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

export function CampoValor({ valor, aoMudar, desabilitado, rotulo = "Potencial em R$" }: { valor: number | null; aoMudar: (v: number | null) => void; desabilitado?: boolean; rotulo?: string }) {
  const fmt = (n: number | null) => (n === null ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
  const [v, setV] = useState(fmt(valor));
  const [foco, setFoco] = useState(false);
  const [erro, setErro] = useState(false);
  useEffect(() => { if (!foco) setV(fmt(valor)); }, [valor, foco]);
  return (
    <input type="text" inputMode="decimal" aria-label={rotulo} disabled={desabilitado} placeholder="R$"
      value={foco ? v : valor === null ? "" : brl0(valor)}
      onFocus={(e) => { setFoco(true); setV(fmt(valor)); requestAnimationFrame(() => e.target.select()); }}
      onBlur={() => setFoco(false)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      onChange={(e) => {
        setV(e.target.value);
        const n = lerValor(e.target.value);
        setErro(Number.isNaN(n));
        if (!Number.isNaN(n)) aoMudar(n);
      }}
      className={`celula text-right tabular-nums ${erro ? "!border-red-400" : ""}`} />
  );
}

export function Pilula<K extends string>({ valor, opcoes, aoMudar, rotulo, desabilitado }: {
  valor: K; opcoes: Record<K, { nome: string; cor: string }>; aoMudar: (v: K) => void; rotulo: string; desabilitado?: boolean;
}) {
  return (
    <select value={valor} aria-label={rotulo} disabled={desabilitado} onChange={(e) => aoMudar(e.target.value as K)}
      className={`w-full cursor-pointer appearance-none truncate rounded-full border-0 px-3 py-1.5 text-center text-xs font-bold outline-none ring-blue-500 focus:ring-2 disabled:cursor-default ${opcoes[valor].cor}`}>
      {(Object.keys(opcoes) as K[]).map((k) => <option key={k} value={k}>{opcoes[k].nome}</option>)}
    </select>
  );
}

/** Vários responsáveis: chips com os nomes; toque abre a lista da Equipe para marcar/desmarcar. */
export function Responsaveis({ ids, equipe, aoMudar, desabilitado }: {
  ids: string[]; equipe: { id: string; nome: string }[]; aoMudar: (ids: string[]) => void; desabilitado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto]);
  const nomes = ids.map((id) => equipe.find((e) => e.id === id)?.nome).filter((n): n is string => !!n);
  const alternar = (id: string) => aoMudar(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <div ref={caixa} className="relative min-w-0">
      <button type="button" disabled={desabilitado} onClick={() => setAberto((a) => !a)} aria-haspopup="listbox" aria-expanded={aberto}
        aria-label={`Responsáveis: ${nomes.join(", ") || "nenhum"}`}
        className="celula flex items-center gap-1 overflow-hidden text-left disabled:cursor-default">
        {nomes.length === 0 && <span className="text-slate-400">Responsável</span>}
        {nomes.length > 0 && (
          <>
            {/* Bolinhas com as iniciais (até 3) + primeiro nome e quantos mais */}
            <span className="flex shrink-0 -space-x-1.5">
              {nomes.slice(0, 3).map((n) => (
                <span key={n} title={n} className="flex size-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white ring-2 ring-white">{n.slice(0, 1).toUpperCase()}</span>
              ))}
            </span>
            <span className="min-w-0 truncate text-sm font-semibold text-indigo-900">{nomes[0]}</span>
            {nomes.length > 1 && <span className="shrink-0 text-xs font-bold text-slate-500">+{nomes.length - 1}</span>}
          </>
        )}
      </button>
      {aberto && (
        <ul role="listbox" aria-multiselectable className="absolute left-0 z-30 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {equipe.map((p) => {
            const marcado = ids.includes(p.id);
            return (
              <li key={p.id} role="option" aria-selected={marcado}>
                <button type="button" onClick={() => alternar(p.id)} className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 ${marcado ? "font-semibold text-indigo-800" : ""}`}>
                  <span className={`flex size-4 items-center justify-center rounded border text-[10px] ${marcado ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300"}`}>{marcado && "✓"}</span>
                  {p.nome}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Cartão de um cliente (ou de um grupo de clientes) no Planejamento. */
interface CartaoCli {
  chave: string; cliente: string; nomes: string[]; principalId: string; vendedorId: string | null; vendedor: string | null;
  fat: Record<number, number>; comp: [number, number]; margem: [number, number]; grupo: string | null; maior: number; itens: LinhaEstrategia[]; todos: LinhaEstrategia[];
}

const MES_CURTO = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function Planejamento({ ano, ateMes, anosFat, anoMargem, inicial, clientes: clientesIniciais, base, verValores, equipe, produtos: produtosIniciais, podeEditar, eu, filtroInicial }: {
  ano: number; inicial: LinhaEstrategia[]; clientes: OpcaoEmpresa[]; equipe: { id: string; nome: string }[];
  /** Clientes do Relatório 12 nos 2 anos antes do plano (aparecem mesmo sem estratégia). */
  base: ClienteBase[]; verValores: boolean;
  /** Crescimento compara jan até este mês nos dois anos (0 = sem comparação). */
  ateMes: number;
  /** Anos de faturado mostrados em cada cliente: ano atual + 4 anteriores. */
  anosFat: number[];
  /** Ano do faturado que pondera a margem (MLR) de cada cliente; null = sem permissão para ver margem. */
  anoMargem: number | null;
  produtos: OpcaoEmpresa[]; filtroInicial: FiltroPlanejamento;
  podeEditar: boolean; eu: string;
}) {
  const [linhas, setLinhas] = useState(inicial);
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [clientes, setClientes] = useState(clientesIniciais);
  const [salvando, setSalvando] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [aoVivo, setAoVivo] = useState<"conectando" | "ok" | "caiu">("conectando");
  const [presentes, setPresentes] = useState<PessoaPresente[]>([]);
  const foco = useFocoAoVivo(ano, "planejamento");
  const [destaque, setDestaque] = useState<Record<string, string>>({});
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [abertos, setAbertos] = useState<Set<string>>(new Set()); // detalhes da linha
  const [novo, setNovo] = useState<string | null>(null);
  const [f, setF] = useState<FiltroPlanejamento>(filtroInicial);
  const filtrar = (m: Partial<FiltroPlanejamento>) => setF((x) => ({ ...x, ...m }));
  const query = filtroParaQuery(f, ano);
  // Filtros ficam no endereço: recarregar ou mandar o link mantém a mesma visão
  useEffect(() => { window.history.replaceState(null, "", `/vendas/planejamento?${query}`); }, [query]);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [addCliente, setAddCliente] = useState(false);

  // Alterações ainda não salvas, por estratégia; ficam por cima do que vem do servidor
  const pendentes = useRef(new Map<string, Valores>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const sobrepor = useCallback((ls: LinhaEstrategia[]) =>
    ls.map((l) => { const p = pendentes.current.get(l.id); return p ? { ...l, ...p } : l; }), []);

  const recarregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/planejamento?ano=${ano}`, { cache: "no-store" });
      if (!r.ok) return;
      const { linhas: ls } = (await r.json()) as { linhas: LinhaEstrategia[] };
      setLinhas(sobrepor(ls));
    } catch { /* sem rede: tenta de novo no próximo aviso */ }
  }, [ano, sobrepor]);

  const enviar = useCallback(async (id: string) => {
    timers.current.delete(id);
    const campos = pendentes.current.get(id);
    if (!campos) return;
    pendentes.current.delete(id);
    setSalvando((n) => n + 1);
    try {
      const r = await fetch(`/api/planejamento/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 404) { setLinhas((ls) => ls.filter((l) => l.id !== id)); setErro("Essa estratégia foi excluída por outra pessoa."); return; }
      if (!r.ok) { setErro(j.erro ?? "Não consegui salvar."); return; }
      setErro(null);
      setLinhas((ls) => ls.map((l) => (l.id === id ? { ...j.linha, ...pendentes.current.get(id) } : l)));
    } catch {
      // Sem rede: devolve para a fila e tenta de novo
      pendentes.current.set(id, { ...campos, ...pendentes.current.get(id) });
      setErro("Sem conexão. Vou tentar salvar de novo…");
      timers.current.set(id, setTimeout(() => enviar(id), 3000));
    } finally {
      setSalvando((n) => n - 1);
    }
  }, []);

  const mudar = useCallback((id: string, campo: Campo, valor: unknown, imediato = false) => {
    pendentes.current.set(id, { ...pendentes.current.get(id), [campo]: valor });
    setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, [campo]: valor } : l)));
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => enviar(id), imediato ? 0 : ESPERA_TEXTO));
  }, [enviar]);

  // Antes de sair da página, manda o que falta
  useEffect(() => {
    const salvarTudo = () => {
      for (const [id, campos] of pendentes.current) {
        fetch(`/api/planejamento/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos), keepalive: true });
      }
      pendentes.current.clear();
    };
    const aviso = (e: BeforeUnloadEvent) => { if (pendentes.current.size) { salvarTudo(); e.preventDefault(); } };
    const esconder = () => { if (document.visibilityState === "hidden") salvarTudo(); };
    window.addEventListener("beforeunload", aviso);
    document.addEventListener("visibilitychange", esconder);
    return () => { window.removeEventListener("beforeunload", aviso); document.removeEventListener("visibilitychange", esconder); salvarTudo(); };
  }, []);

  // Tempo real: o servidor avisa quando alguém mexe; a tela busca de novo (respeitando a carteira de cada um)
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const es = new EventSource(`/api/planejamento/ao-vivo?ano=${ano}`);
    es.onopen = () => { setAoVivo("ok"); recarregar(); };
    es.onerror = () => setAoVivo("caiu");
    es.addEventListener("presenca", (e) => setPresentes(JSON.parse((e as MessageEvent).data)));
    es.addEventListener("mudou", (e) => {
      const a = JSON.parse((e as MessageEvent).data) as { id: string | null; tipo: string; por: string; porNome: string };
      if (a.por !== eu && a.id) {
        setDestaque((d) => ({ ...d, [a.id!]: a.porNome }));
        setTimeout(() => setDestaque((d) => { const n = { ...d }; delete n[a.id!]; return n; }), 2500);
      }
      clearTimeout(espera);
      espera = setTimeout(recarregar, 150);
    });
    // Rede de segurança: se o aviso falhar, confere a cada 30 s com a tela visível
    const poll = setInterval(() => { if (document.visibilityState === "visible") recarregar(); }, 30_000);
    return () => { es.close(); clearInterval(poll); clearTimeout(espera); };
  }, [ano, eu, recarregar]);

  async function criar(clienteId: string, chave = clienteId) {
    setSalvando((n) => n + 1);
    try {
      const r = await fetch("/api/planejamento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ano, clienteId, titulo: "" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não consegui criar."); return; }
      setErro(null);
      setLinhas((ls) => (ls.some((l) => l.id === j.linha.id) ? ls : [...ls, j.linha]));
      setFechados((f) => { const n = new Set(f); n.delete(chave); return n; });
      setNovo(j.linha.id);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando((n) => n - 1); }
  }

  /** Cadastra o cliente digitado (sem duplicar) e já abre a primeira estratégia dele. */
  async function cadastrarCliente(nome: string) {
    setSalvando((n) => n + 1);
    try {
      const r = await fetch("/api/clientes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não consegui cadastrar o cliente."); return; }
      const c = j.cliente as { id: string; nome: string };
      setClientes((cs) => (cs.some((x) => x.id === c.id) ? cs : [...cs, { id: c.id, nome: c.nome }].sort((a, b) => a.nome.localeCompare(b.nome))));
      setAddCliente(false);
      await criar(c.id);
    } catch { setErro("Sem conexão. Cliente não cadastrado."); } finally { setSalvando((n) => n - 1); }
  }

  /** Cadastra o produto digitado no banco (sem duplicar) e já usa na estratégia. */
  async function cadastrarProduto(id: string, nome: string, atuais: string[] = []) {
    setSalvando((n) => n + 1);
    try {
      const r = await fetch("/api/produtos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não consegui cadastrar o produto."); return; }
      const p = j.produto as { id: string; descricao: string };
      setProdutos((ps) => (ps.some((x) => x.id === p.id) ? ps : [...ps, { id: p.id, nome: p.descricao }].sort((a, b) => a.nome.localeCompare(b.nome))));
      mudar(id, "produto", juntarProdutos([...atuais, p.descricao]), true);
    } catch { setErro("Sem conexão. Produto não cadastrado."); } finally { setSalvando((n) => n - 1); }
  }

  async function excluir(l: LinhaEstrategia) {
    setExcluindo(null);
    clearTimeout(timers.current.get(l.id));
    pendentes.current.delete(l.id);
    setLinhas((ls) => ls.filter((x) => x.id !== l.id));
    try {
      const r = await fetch(`/api/planejamento/${l.id}?ano=${ano}`, { method: "DELETE" });
      if (!r.ok && r.status !== 404) { setErro("Não consegui excluir."); recarregar(); }
    } catch { setErro("Sem conexão. Não excluí."); recarregar(); }
  }

  // Ordem dos cartões: faturamento do ano atual do calendário (padrão, maior primeiro) ou nome (A–Z); vale dentro de cada vendedor também
  const anoFat = anosFat[anosFat.length - 1];
  const [ordenar, setOrdenar] = useState<"nome" | "faturamento">("faturamento");
  const filtradas = useMemo(() => linhas.filter((l) => passaFiltro(l, f) || l.id === novo), [linhas, f, novo]);
  const grupos = useMemo(() => {
    const m = new Map<string, CartaoCli>();
    const novoCartao = (chave: string, nome: string): CartaoCli =>
      ({ chave, cliente: nome, nomes: [], principalId: "", vendedorId: null, vendedor: null, fat: {}, comp: [0, 0], margem: [0, 0], grupo: null, maior: -1, itens: [], todos: [] });
    // Todos os clientes do Relatório 12 dos 2 anos anteriores; os do mesmo grupo viram um cartão só
    for (const c of base) {
      const chave = chaveCliente(c);
      const g = m.get(chave) ?? novoCartao(chave, c.grupo ?? c.nome);
      g.nomes.push(c.nome);
      if (c.grupo) g.grupo = c.grupo;
      g.comp = [g.comp[0] + c.comp[0], g.comp[1] + c.comp[1]];
      g.margem = [g.margem[0] + c.margem[0], g.margem[1] + c.margem[1]];
      for (const [a, v] of Object.entries(c.fat)) g.fat[Number(a)] = (g.fat[Number(a)] ?? 0) + v;
      // O cliente que mais comprou é o "principal": vendedor do cartão e quem recebe as estratégias novas
      const soma = (c.fat[ano - 2] ?? 0) + (c.fat[ano - 1] ?? 0);
      if (soma > g.maior) Object.assign(g, { maior: soma, principalId: c.id, vendedorId: c.vendedorId, vendedor: c.vendedor });
      m.set(chave, g);
    }
    const chaveDe = (l: LinhaEstrategia) => chaveCliente({ id: l.clienteId, grupo: l.grupo });
    for (const l of linhas) {
      const chave = chaveDe(l);
      const g = m.get(chave) ?? Object.assign(novoCartao(chave, l.grupo ?? l.cliente), { principalId: l.clienteId, vendedorId: l.vendedorId, vendedor: l.vendedor });
      if (!g.nomes.includes(l.cliente)) g.nomes.push(l.cliente);
      g.todos.push(l);
      m.set(chave, g);
    }
    for (const l of filtradas) m.get(chaveDe(l))!.itens.push(l);
    // Cartão sem estratégia aparece quando não há filtro de tarefa (situação/responsável) e passa vendedor e busca
    const t = normalizar(f.q.trim());
    const mostraVazio = (g: CartaoCli) => f.mostrar !== "com" && f.situacao === "todas" && !f.resp
      && (f.vendedor === "sem" ? g.vendedorId === null : !f.vendedor || g.vendedorId === f.vendedor)
      && (!t || normalizar(`${g.cliente} ${g.nomes.join(" ")}`).includes(t));
    return [...m.values()]
      .filter((g) => (g.todos.length ? g.itens.length > 0 && f.mostrar !== "sem" : mostraVazio(g)))
      .sort((a, b) => (ordenar === "faturamento"
        ? (b.fat[anoFat] ?? 0) - (a.fat[anoFat] ?? 0) || (b.fat[anoFat - 1] ?? 0) - (a.fat[anoFat - 1] ?? 0)
        : 0) || a.cliente.localeCompare(b.cliente));
  }, [base, linhas, filtradas, f, ordenar, ano, anoFat]);
  // Agrupamento padrão: vendedor da carteira > cliente > estratégias (na ordem da Equipe; "Sem vendedor" por último)
  const [agrupar, setAgrupar] = useState<"vendedor" | "cliente">("vendedor");
  const porVendedor = useMemo(() => {
    const ordem = new Map(equipe.map((e, i) => [e.id, i]));
    const m = new Map<string, { chave: string; nome: string; clientes: typeof grupos }>();
    for (const g of grupos) {
      const chave = g.vendedorId ?? "sem";
      const v = m.get(chave) ?? { chave, nome: g.vendedor ?? "Sem vendedor", clientes: [] };
      v.clientes.push(g); m.set(chave, v);
    }
    const pos = (k: string) => (k === "sem" ? 1e6 : ordem.get(k) ?? 1e5);
    return [...m.values()].sort((a, b) => pos(a.chave) - pos(b.chave) || a.nome.localeCompare(b.nome));
  }, [grupos, equipe]);

  const anoAtual = new Date().getFullYear();
  const total = filtradas.length;
  const concluidas = filtradas.filter((l) => l.status === "CONCLUIDA").length;
  const potencial = filtradas.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
  const nomeResp = (id: string | null) => equipe.find((e) => e.id === id)?.nome;

  const linha = (l: LinhaEstrategia) => {
    const quem = destaque[l.id];
    const editando = presentes.filter((p) => p.alvo === l.id && p.id !== eu);
    const det = abertos.has(l.id);
    const ro = !podeEditar;
    return (
      <div key={l.id} {...foco(l.id)} className={`group/l relative border-t border-slate-100 transition-colors duration-700 ${quem ? "bg-yellow-50" : "bg-white"} ${anelEditando(editando)}`}>
        <SeloEditando pessoas={editando} />
        {quem && <span className="absolute -top-2.5 right-2 z-10 rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-bold text-yellow-950 shadow">{quem} editou</span>}
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 px-2 py-2 lg:grid-cols-[1.25rem_minmax(0,3fr)_minmax(0,1.2fr)_8.5rem_8rem_8.5rem_7.5rem_2rem] lg:items-center lg:gap-y-0 lg:py-1">
          <button type="button" onClick={() => setAbertos((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })}
            aria-label={det ? "Esconder detalhes" : "Mostrar detalhes"} aria-expanded={det}
            className={`hidden size-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 lg:flex ${l.descricao ? "text-blue-600" : ""}`}>
            <span className={`text-xs transition ${det ? "rotate-90" : ""}`}>▶</span>
          </button>
          <div className="col-span-2 flex items-start gap-1 lg:col-span-1">
            <CampoTexto multilinha="cresce" rotulo="Estratégia" valor={l.titulo} aoMudar={(v) => mudar(l.id, "titulo", v)} placeholder="Descreva a estratégia…"
              autoFocus={novo === l.id} className="font-semibold" desabilitado={ro} />
            <button type="button" onClick={() => setAbertos((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })}
              className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold lg:hidden ${l.descricao ? "bg-blue-50 text-blue-700" : "text-slate-500"}`}>{det ? "Fechar" : "Notas"}</button>
            {podeEditar && (
              <button type="button" onClick={() => (excluindo === l.id ? excluir(l) : setExcluindo(l.id))} onBlur={() => setExcluindo(null)}
                className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold lg:hidden ${excluindo === l.id ? "bg-red-600 text-white" : "text-slate-400"}`}>{excluindo === l.id ? "Excluir?" : "✕"}</button>
            )}
          </div>
          <div className="col-span-2 lg:col-span-1">
            <BuscaProdutos opcoes={produtos} valor={l.produto} desabilitado={ro}
              aoMudar={(v) => mudar(l.id, "produto", v, true)}
              cadastrar={podeEditar ? (nome, atuais) => cadastrarProduto(l.id, nome, atuais) : undefined} />
          </div>
          <Pilula rotulo="Situação" valor={l.status} opcoes={STATUS} aoMudar={(v) => mudar(l.id, "status", v, true)} desabilitado={ro} />
          <Responsaveis ids={l.responsaveis} equipe={equipe} desabilitado={ro} aoMudar={(ids) => mudar(l.id, "responsaveis", ids, true)} />
          <input type="date" aria-label="Prazo" value={l.prazo ?? ""} disabled={ro} onChange={(e) => mudar(l.id, "prazo", e.target.value || null, true)}
            className={`celula ${l.prazo ? "" : "text-slate-400"} ${l.prazo && l.prazo < new Date().toISOString().slice(0, 10) && !FECHADAS.has(l.status) ? "!text-red-600 font-semibold" : ""}`} />
          <CampoValor valor={l.potencial} aoMudar={(v) => mudar(l.id, "potencial", v)} desabilitado={ro} />
          {podeEditar && (
            <button type="button" onClick={() => (excluindo === l.id ? excluir(l) : setExcluindo(l.id))} onBlur={() => setExcluindo(null)}
              aria-label="Excluir estratégia" title="Excluir"
              className={`hidden h-7 items-center justify-center rounded-md text-xs font-bold lg:flex ${excluindo === l.id ? "w-16 bg-red-600 text-white" : "text-slate-300 opacity-0 hover:bg-red-50 hover:text-red-600 group-hover/l:opacity-100 focus:opacity-100"}`}>
              {excluindo === l.id ? "Excluir?" : "✕"}
            </button>
          )}
        </div>
        {det && (
          <div className="px-2 pb-2 lg:pl-9">
            <CampoTexto multilinha="notas" rotulo="Notas da estratégia" valor={l.descricao} aoMudar={(v) => mudar(l.id, "descricao", v)}
              placeholder="Detalhes, próximos passos, contatos…" className="bg-slate-50" desabilitado={ro} />
            <p className="mt-1 text-[11px] text-slate-400">
              {l.atualizadoPor && <>Última alteração: {l.atualizadoPor}, {new Date(l.atualizadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</>}
              {l.responsaveis.length > 0 && <> · {l.responsaveis.length === 1 ? "responsável" : "responsáveis"}: {l.responsaveis.map(nomeResp).filter(Boolean).join(", ")}</>}
            </p>
          </div>
        )}
      </div>
    );
  };

  const cartaoCliente = (g: (typeof grupos)[number]) => {
        const fechado = fechados.has(g.chave);
        const feitas = g.todos.filter((l) => l.status === "CONCLUIDA").length;
        const pot = g.todos.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
        return (
          <section key={g.chave} className="card p-0">
            <header className="flex items-center gap-2 rounded-t-[inherit] bg-slate-50 px-3 py-2">
              <button type="button" onClick={() => setFechados((f) => { const n = new Set(f); if (n.has(g.chave)) n.delete(g.chave); else n.add(g.chave); return n; })}
                className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={!fechado}>
                <span className={`text-xs text-slate-400 transition ${fechado ? "" : "rotate-90"}`}>▶</span>
                <span className="min-w-0">
                  <span className="block truncate font-extrabold">{g.cliente}</span>
                  {g.nomes.length > 1 && <span className="block truncate text-[11px] font-semibold text-indigo-700">Grupo: {g.nomes.join(" · ")}</span>}
                  <span className="block text-[11px] text-slate-500">
                    {g.todos.length ? <>{feitas}/{g.todos.length} concluídas</> : "Sem estratégia ainda"}{pot > 0 && <> · {brl0(pot)}</>}{agrupar === "cliente" && g.vendedor && <> · {g.vendedor}</>}
                  </span>
                  {verValores && (
                  <span className="block text-[11px] text-slate-500">
                    {anosFat.map((a, i) => (
                      <Fragment key={a}>{i > 0 && " · "}<span className="whitespace-nowrap">{a}: <span {...dica(EXPLICA.fatPlanejamento(a, a >= anoAtual), true)} className="font-semibold tabular-nums text-slate-700">{brl0(g.fat[a] ?? 0)}</span></span></Fragment>
                    ))}
                    {ateMes > 0 && (
                      <> · <span className="whitespace-nowrap"><SetaCrescimento c={crescimento(g.comp[0], g.comp[1])}
                        dica={dica(EXPLICA.crescPlanejamento(ateMes === 1 ? "jan" : `jan–${MES_CURTO[ateMes]}`, ano - 1, ano - 2, g.nomes.length > 1 ? g.grupo ?? g.cliente : null), true)} /></span></>
                    )}
                  </span>
                  )}
                </span>
              </button>
              {anoMargem !== null && (() => {
                const m = g.margem[1] > 0 ? g.margem[0] / g.margem[1] : null;
                return (
                  <span {...dica(EXPLICA.margemPlanejamento(anoMargem, g.nomes.length > 1 ? g.grupo ?? g.cliente : null), true)}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-right leading-tight">
                    <span className="block text-[10px] font-semibold uppercase text-slate-500">MLR {anoMargem}</span>
                    <span className={`block text-sm font-bold tabular-nums ${m === null ? "text-slate-400" : m < 0 ? "text-red-600" : "text-slate-800"}`}>
                      {m === null ? "—" : `${m.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}</span>
                  </span>
                );
              })()}
              {g.todos.length > 0 && (
                <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 sm:block" aria-hidden>
                  <div className="h-full bg-green-500" style={{ width: `${(feitas / g.todos.length) * 100}%` }} />
                </div>
              )}
              {podeEditar && <button type="button" onClick={() => criar(g.principalId, g.chave)} className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-blue-700 hover:bg-blue-50">+ Estratégia</button>}
            </header>
            {!fechado && g.itens.map(linha)}
          </section>
        );
      };

  return (
    <div className="space-y-3">
      {/* Barra fixa: busca, filtro, situação do salvamento e quem está vendo */}
      <div className="z-20 space-y-2 lg:sticky lg:top-0 lg:-mx-8 lg:border-b lg:border-slate-200 lg:bg-slate-50/95 lg:px-8 lg:py-2 lg:backdrop-blur">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
          <input type="search" value={f.q} onChange={(e) => filtrar({ q: e.target.value })} placeholder="Buscar cliente ou estratégia"
            className="input min-w-0 sm:max-w-xs sm:flex-1" aria-label="Buscar" />
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select value={f.situacao} onChange={(e) => filtrar({ situacao: e.target.value })} aria-label="Situação"
              className={`input min-w-0 px-2 text-sm sm:w-auto ${f.situacao !== "todas" ? "!border-blue-500 font-semibold text-blue-700" : ""}`}>
              <option value="todas">Situação</option>
              <option value="abertas">Em aberto</option>
              {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => <option key={k} value={k}>{STATUS[k].nome}</option>)}
            </select>
            <select value={f.vendedor} onChange={(e) => filtrar({ vendedor: e.target.value })} aria-label="Vendedor da carteira"
              className={`input min-w-0 px-2 text-sm sm:w-auto ${f.vendedor ? "!border-blue-500 font-semibold text-blue-700" : ""}`}>
              <option value="">Vendedor</option>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              <option value="sem">Sem vendedor</option>
            </select>
            <select value={f.resp} onChange={(e) => filtrar({ resp: e.target.value })} aria-label="Responsável"
              className={`input min-w-0 px-2 text-sm sm:w-auto ${f.resp ? "!border-blue-500 font-semibold text-blue-700" : ""}`}>
              <option value="">Responsável</option>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              <option value="ninguem">Sem responsável</option>
            </select>
            <select value={f.mostrar} onChange={(e) => filtrar({ mostrar: e.target.value })} aria-label="Clientes"
              className={`input min-w-0 px-2 text-sm sm:w-auto ${f.mostrar ? "!border-blue-500 font-semibold text-blue-700" : ""}`}>
              <option value="">Todos os clientes</option>
              <option value="com">Com estratégia</option>
              <option value="sem">Sem estratégia</option>
            </select>
          </div>
          <div className="flex items-center gap-2 sm:ml-auto">
            {(f.situacao !== "todas" || f.vendedor || f.resp || f.q || f.mostrar) && (
              <button type="button" onClick={() => setF(FILTRO_PADRAO)} className="text-xs font-semibold text-blue-700">Limpar filtros</button>
            )}
            <a href={`/api/planejamento/excel?${query}`} className="btn-sec ml-auto px-3 py-1.5 text-sm" download>⬇ Excel</a>
            <a href={`/relatorio/planejamento?${query}`} target="_blank" rel="noopener" className="btn-sec px-3 py-1.5 text-sm">⬇ PDF</a>
            {podeEditar && <button type="button" className="btn px-3 py-1.5 text-sm" onClick={() => setAddCliente((a) => !a)}>+ Cliente</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <BarraPresenca aoVivo={aoVivo} pessoas={presentes} eu={eu} descreverAlvo={(a) => linhas.find((l) => l.id === a)?.cliente} />
          <span className={`font-semibold ${erro ? "text-red-600" : salvando ? "text-slate-500" : "text-green-700"}`}>
            {erro ?? (salvando ? "Salvando…" : "✓ Tudo salvo")}
          </span>
        </div>
        {addCliente && (
          <div className="rounded-xl border border-blue-200 bg-white p-2">
            <p className="mb-1 text-xs font-semibold text-slate-600">Adicionar estratégia para o cliente:</p>
            <BuscaEmpresa opcoes={clientes} autoFocus placeholder="Digite o nome do cliente"
              aoMudar={(id) => { if (id) { setAddCliente(false); criar(id); } }}
              criar={{ rotulo: "Cadastrar cliente", acao: cadastrarCliente }} />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums"><span {...dica(EXPLICA.clientesPlanejamento(ano - 2, ano - 1))}>{grupos.length}</span></div><div className="text-[11px] text-slate-500">clientes</div></div>
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums">{total}</div><div className="text-[11px] text-slate-500">estratégias</div></div>
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums"><span {...dica("Estratégias concluídas ÷ total de estratégias na lista (com os filtros).")}>{total ? Math.round((concluidas / total) * 100) : 0}%</span></div><div className="text-[11px] text-slate-500">concluídas</div></div>
        <div className="card p-2"><div className="truncate font-display text-lg font-extrabold tabular-nums"><span {...dica("Soma do potencial (R$) informado nas estratégias da lista, menos as canceladas.")}>{brl0(potencial)}</span></div><div className="text-[11px] text-slate-500">potencial</div></div>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-500">Agrupar por</span>
        <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 font-semibold">
          {(["vendedor", "cliente"] as const).map((a) => (
            <button key={a} type="button" onClick={() => setAgrupar(a)}
              className={`rounded-lg px-2.5 py-1 ${agrupar === a ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>{a === "vendedor" ? "Vendedor" : "Cliente"}</button>
          ))}
        </div>
        {verValores && (
          <>
            <span className="ml-2 text-slate-500">Ordenar por</span>
            <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 font-semibold">
              {(["nome", "faturamento"] as const).map((o) => (
                <button key={o} type="button" onClick={() => setOrdenar(o)} aria-pressed={ordenar === o}
                  {...(o === "faturamento" ? dica(EXPLICA.ordemFatPlanejamento(anoFat, anoFat - 1)) : {})}
                  className={`rounded-lg px-2.5 py-1 ${ordenar === o ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>{o === "nome" ? "Nome" : `Faturamento ${anoFat}`}</button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Cabeçalho das colunas (tela grande) */}
      {grupos.length > 0 && (
        <div className="hidden grid-cols-[1.25rem_minmax(0,3fr)_minmax(0,1.2fr)_8.5rem_8rem_8.5rem_7.5rem_2rem] gap-x-2 px-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 lg:grid">
          <span /><span className="px-2">Estratégia</span><span className="px-2">Produto</span><span className="text-center">Situação</span>
          <span className="px-2">Responsável</span><span className="px-2">Prazo</span><span className="px-2 text-right">Potencial</span><span />
        </div>
      )}

      {agrupar === "cliente" ? grupos.map(cartaoCliente) : porVendedor.map((v) => {
        const chave = `v:${v.chave}`;
        const fechado = fechados.has(chave);
        const todas = v.clientes.flatMap((g) => g.itens);
        const feitas = todas.filter((l) => l.status === "CONCLUIDA").length;
        const pot = todas.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
        return (
          <div key={chave} className="space-y-2">
            <button type="button" aria-expanded={!fechado}
              onClick={() => setFechados((f) => { const n = new Set(f); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; })}
              className="group flex w-full items-center gap-2.5 border-b border-slate-200 px-1 pb-2 pt-3 text-left">
              <span className={`text-[10px] text-slate-400 transition ${fechado ? "" : "rotate-90"}`}>▶</span>
              <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${v.chave === "sem" ? "bg-slate-100 text-slate-500" : "bg-blue-50 text-blue-600"}`}>{v.nome.slice(0, 1).toUpperCase()}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                <span className="truncate text-[15px] font-bold text-slate-800 group-hover:text-blue-600">{v.nome}</span>
                <span className="text-xs text-slate-500">
                  {v.clientes.length} {v.clientes.length === 1 ? "cliente" : "clientes"} · {todas.length} {todas.length === 1 ? "estratégia" : "estratégias"}{todas.length > 0 && <> · {feitas}/{todas.length} concluídas</>}{pot > 0 && <> · {brl0(pot)}</>}
                </span>
              </span>
              <span className="hidden h-1 w-20 overflow-hidden rounded-full bg-slate-200 sm:block" aria-hidden>
                <span className="block h-full bg-green-500" style={{ width: `${todas.length ? (feitas / todas.length) * 100 : 0}%` }} />
              </span>
            </button>
            {!fechado && <div className="space-y-2 sm:pl-3">{v.clientes.map(cartaoCliente)}</div>}
          </div>
        );
      })}

      {grupos.length === 0 && (
        <div className="card text-center text-sm text-slate-500">
          {linhas.length === 0
            ? <>Nenhuma estratégia para {ano} ainda.{podeEditar && <> Toque em <b>+ Cliente</b> para começar.</>}</>
            : "Nada encontrado com esse filtro."}
        </div>
      )}
    </div>
  );
}
