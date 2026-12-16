"use client";

import { BarraPresenca, SeloEditando, anelEditando, useFocoAoVivo, type PessoaPresente } from "@/components/presenca";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TipoProjeto } from "@prisma/client";
import type { LinhaProjeto } from "@/lib/projetos";
import { BuscaEmpresa, type OpcaoEmpresa } from "@/components/busca-empresa";
import { FECHADAS, normalizar } from "@/lib/planejamento-filtro";
import { dica } from "@/lib/explicacoes";
import { brl0, CampoTexto, CampoValor, ESPERA_TEXTO, Pilula, Responsaveis, STATUS } from "../planejamento";

type Campo = "titulo" | "tipo" | "produto" | "clientes" | "descricao" | "status" | "responsaveis" | "prazo" | "potencial";
type Valores = Partial<Pick<LinhaProjeto, Campo>>;

const TIPOS: Record<TipoProjeto, { nome: string; cor: string; dica: string }> = {
  PRODUTO_NOVO: { nome: "Produto novo", cor: "bg-violet-100 text-violet-800", dica: "Produtos que ainda não temos e precisam ser criados." },
  DESENVOLVIMENTO: { nome: "Desenvolvimento", cor: "bg-blue-100 text-blue-800", dica: "Produtos em desenvolvimento ou adaptação para um cliente ou aplicação." },
  ESTUDO: { nome: "Estudo", cor: "bg-amber-100 text-amber-800", dica: "Produtos ou mercados que precisam ser estudados antes de decidir." },
  MELHORIA: { nome: "Melhoria", cor: "bg-teal-100 text-teal-800", dica: "Melhorias em produtos que já vendemos (custo, desempenho, embalagem…)." },
  OUTRO: { nome: "Outro", cor: "bg-slate-100 text-slate-700", dica: "Outros projetos do ano." },
};
const ORDEM_TIPOS = Object.keys(TIPOS) as TipoProjeto[];
const COLUNAS = "lg:grid-cols-[1.25rem_minmax(0,3fr)_minmax(0,1.3fr)_8.5rem_8rem_8.5rem_7.5rem_2rem]";

export function Projetos({ ano, inicial, equipe, produtos: produtosIniciais, podeEditar, eu }: {
  ano: number; inicial: LinhaProjeto[]; equipe: { id: string; nome: string }[]; produtos: OpcaoEmpresa[]; podeEditar: boolean; eu: string;
}) {
  const [linhas, setLinhas] = useState(inicial);
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [salvando, setSalvando] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [aoVivo, setAoVivo] = useState<"conectando" | "ok" | "caiu">("conectando");
  const [presentes, setPresentes] = useState<PessoaPresente[]>([]);
  const foco = useFocoAoVivo(ano, "projetos");
  const [destaque, setDestaque] = useState<Record<string, string>>({});
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [novo, setNovo] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [situacao, setSituacao] = useState("todas");
  const [resp, setResp] = useState("");

  const pendentes = useRef(new Map<string, Valores>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sobrepor = useCallback((ls: LinhaProjeto[]) =>
    ls.map((l) => { const p = pendentes.current.get(l.id); return p ? { ...l, ...p } : l; }), []);

  const recarregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/projetos?ano=${ano}`, { cache: "no-store" });
      if (!r.ok) return;
      const { linhas: ls } = (await r.json()) as { linhas: LinhaProjeto[] };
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
      const r = await fetch(`/api/projetos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 404) { setLinhas((ls) => ls.filter((l) => l.id !== id)); setErro("Esse projeto foi excluído por outra pessoa."); return; }
      if (!r.ok) { setErro(j.erro ?? "Não consegui salvar."); return; }
      setErro(null);
      setLinhas((ls) => ls.map((l) => (l.id === id ? { ...j.linha, ...pendentes.current.get(id) } : l)));
    } catch {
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
        fetch(`/api/projetos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos), keepalive: true });
      }
      pendentes.current.clear();
    };
    const aviso = (e: BeforeUnloadEvent) => { if (pendentes.current.size) { salvarTudo(); e.preventDefault(); } };
    const esconder = () => { if (document.visibilityState === "hidden") salvarTudo(); };
    window.addEventListener("beforeunload", aviso);
    document.addEventListener("visibilitychange", esconder);
    return () => { window.removeEventListener("beforeunload", aviso); document.removeEventListener("visibilitychange", esconder); salvarTudo(); };
  }, []);

  // Tempo real (mesmo esquema do Planejamento por cliente, canal próprio)
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const es = new EventSource(`/api/planejamento/ao-vivo?ano=${ano}&area=projetos`);
    es.onopen = () => { setAoVivo("ok"); recarregar(); };
    es.onerror = () => setAoVivo("caiu");
    es.addEventListener("presenca", (e) => setPresentes(JSON.parse((e as MessageEvent).data)));
    es.addEventListener("mudou", (e) => {
      const a = JSON.parse((e as MessageEvent).data) as { id: string | null; por: string; porNome: string };
      if (a.por !== eu && a.id) {
        setDestaque((d) => ({ ...d, [a.id!]: a.porNome }));
        setTimeout(() => setDestaque((d) => { const n = { ...d }; delete n[a.id!]; return n; }), 2500);
      }
      clearTimeout(espera);
      espera = setTimeout(recarregar, 150);
    });
    const poll = setInterval(() => { if (document.visibilityState === "visible") recarregar(); }, 30_000);
    return () => { es.close(); clearInterval(poll); clearTimeout(espera); };
  }, [ano, eu, recarregar]);

  async function criar(tipo: TipoProjeto) {
    setSalvando((n) => n + 1);
    try {
      const r = await fetch("/api/projetos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ano, tipo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não consegui criar."); return; }
      setErro(null);
      setLinhas((ls) => (ls.some((l) => l.id === j.linha.id) ? ls : [...ls, j.linha]));
      setFechados((f) => { const n = new Set(f); n.delete(tipo); return n; });
      setNovo(j.linha.id);
      setAbertos((s) => new Set(s).add(j.linha.id));
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando((n) => n - 1); }
  }

  async function cadastrarProduto(id: string, nome: string) {
    setSalvando((n) => n + 1);
    try {
      const r = await fetch("/api/produtos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não consegui cadastrar o produto."); return; }
      const p = j.produto as { id: string; descricao: string };
      setProdutos((ps) => (ps.some((x) => x.id === p.id) ? ps : [...ps, { id: p.id, nome: p.descricao }].sort((a, b) => a.nome.localeCompare(b.nome))));
      mudar(id, "produto", p.descricao, true);
    } catch { setErro("Sem conexão. Produto não cadastrado."); } finally { setSalvando((n) => n - 1); }
  }

  async function excluir(l: LinhaProjeto) {
    setExcluindo(null);
    clearTimeout(timers.current.get(l.id));
    pendentes.current.delete(l.id);
    setLinhas((ls) => ls.filter((x) => x.id !== l.id));
    try {
      const r = await fetch(`/api/projetos/${l.id}?ano=${ano}`, { method: "DELETE" });
      if (!r.ok && r.status !== 404) { setErro("Não consegui excluir."); recarregar(); }
    } catch { setErro("Sem conexão. Não excluí."); recarregar(); }
  }

  const filtradas = useMemo(() => {
    const t = normalizar(q.trim());
    return linhas.filter((l) => l.id === novo || (
      (situacao === "todas" || (situacao === "abertas" ? !FECHADAS.has(l.status) : l.status === situacao))
      && (!resp || (resp === "ninguem" ? l.responsaveis.length === 0 : l.responsaveis.includes(resp)))
      && (!t || normalizar(`${l.titulo} ${l.produto ?? ""} ${l.clientes ?? ""} ${l.descricao ?? ""}`).includes(t))));
  }, [linhas, q, situacao, resp, novo]);
  const porTipo = useMemo(() => ORDEM_TIPOS.map((tipo) => ({ tipo, itens: filtradas.filter((l) => l.tipo === tipo) })), [filtradas]);
  const comFiltro = situacao !== "todas" || !!resp || !!q;

  const total = filtradas.length;
  const concluidos = filtradas.filter((l) => l.status === "CONCLUIDA").length;
  const andamento = filtradas.filter((l) => l.status === "EM_ANDAMENTO").length;
  const potencial = filtradas.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
  const nomeResp = (id: string) => equipe.find((e) => e.id === id)?.nome;
  const hoje = new Date().toISOString().slice(0, 10);
  const alternarDet = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const linha = (l: LinhaProjeto) => {
    const quem = destaque[l.id];
    const editando = presentes.filter((p) => p.alvo === l.id && p.id !== eu);
    const det = abertos.has(l.id);
    const ro = !podeEditar;
    const temDet = !!(l.descricao || l.clientes);
    return (
      <div key={l.id} {...foco(l.id)} className={`group/l relative border-t border-slate-100 transition-colors duration-700 ${quem ? "bg-yellow-50" : "bg-white"} ${anelEditando(editando)}`}>
        <SeloEditando pessoas={editando} />
        {quem && <span className="absolute -top-2.5 right-2 z-10 rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-bold text-yellow-950 shadow">{quem} editou</span>}
        <div className={`grid grid-cols-2 gap-x-2 gap-y-1.5 px-2 py-2 ${COLUNAS} lg:items-center lg:gap-y-0 lg:py-1`}>
          <button type="button" onClick={() => alternarDet(l.id)} aria-label={det ? "Esconder detalhes" : "Mostrar detalhes"} aria-expanded={det}
            className={`hidden size-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 lg:flex ${temDet ? "text-blue-600" : ""}`}>
            <span className={`text-xs transition ${det ? "rotate-90" : ""}`}>▶</span>
          </button>
          <div className="col-span-2 flex items-start gap-1 lg:col-span-1">
            <CampoTexto multilinha="cresce" rotulo="Projeto" valor={l.titulo} aoMudar={(v) => mudar(l.id, "titulo", v)} placeholder="Nome do projeto…"
              autoFocus={novo === l.id} className="font-semibold" desabilitado={ro} />
            <button type="button" onClick={() => alternarDet(l.id)}
              className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold lg:hidden ${temDet ? "bg-blue-50 text-blue-700" : "text-slate-500"}`}>{det ? "Fechar" : "Notas"}</button>
            {podeEditar && (
              <button type="button" onClick={() => (excluindo === l.id ? excluir(l) : setExcluindo(l.id))} onBlur={() => setExcluindo(null)}
                className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold lg:hidden ${excluindo === l.id ? "bg-red-600 text-white" : "text-slate-400"}`}>{excluindo === l.id ? "Excluir?" : "✕"}</button>
            )}
          </div>
          <div className="col-span-2 lg:col-span-1">
            <BuscaEmpresa modo="nome" opcoes={produtos} valor={l.produto} rotulo="Produto" placeholder="Produto / linha"
              nomeItem="produto" semIcone classeCampo="celula text-slate-600" desabilitado={ro}
              aoMudar={(nome) => mudar(l.id, "produto", nome)}
              criar={podeEditar ? { rotulo: "Cadastrar produto", acao: (nome) => cadastrarProduto(l.id, nome) } : undefined} />
          </div>
          <Pilula rotulo="Situação" valor={l.status} opcoes={STATUS} aoMudar={(v) => mudar(l.id, "status", v, true)} desabilitado={ro} />
          <Responsaveis ids={l.responsaveis} equipe={equipe} desabilitado={ro} aoMudar={(ids) => mudar(l.id, "responsaveis", ids, true)} />
          <input type="date" aria-label="Prazo" value={l.prazo ?? ""} disabled={ro} onChange={(e) => mudar(l.id, "prazo", e.target.value || null, true)}
            className={`celula ${l.prazo ? "" : "text-slate-400"} ${l.prazo && l.prazo < hoje && !FECHADAS.has(l.status) ? "!text-red-600 font-semibold" : ""}`} />
          <CampoValor rotulo="Potencial de venda em R$ por ano" valor={l.potencial} aoMudar={(v) => mudar(l.id, "potencial", v)} desabilitado={ro} />
          {podeEditar && (
            <button type="button" onClick={() => (excluindo === l.id ? excluir(l) : setExcluindo(l.id))} onBlur={() => setExcluindo(null)}
              aria-label="Excluir projeto" title="Excluir"
              className={`hidden h-7 items-center justify-center rounded-md text-xs font-bold lg:flex ${excluindo === l.id ? "w-16 bg-red-600 text-white" : "text-slate-300 opacity-0 hover:bg-red-50 hover:text-red-600 group-hover/l:opacity-100 focus:opacity-100"}`}>
              {excluindo === l.id ? "Excluir?" : "✕"}
            </button>
          )}
        </div>
        {det && (
          <div className="space-y-1.5 px-2 pb-2 lg:pl-9">
            <div className="grid gap-1.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <select value={l.tipo} aria-label="Tipo do projeto" disabled={ro} onChange={(e) => mudar(l.id, "tipo", e.target.value, true)}
                className={`cursor-pointer rounded-full border-0 px-3 py-1.5 text-center text-xs font-bold outline-none ring-blue-500 focus:ring-2 disabled:cursor-default ${TIPOS[l.tipo].cor}`}>
                {ORDEM_TIPOS.map((t) => <option key={t} value={t}>{TIPOS[t].nome}</option>)}
              </select>
              <CampoTexto rotulo="Clientes ou mercado" valor={l.clientes} aoMudar={(v) => mudar(l.id, "clientes", v)}
                placeholder="Para quais clientes / mercado?" className="bg-slate-50" desabilitado={ro} />
            </div>
            <CampoTexto multilinha="notas" rotulo="Notas do projeto" valor={l.descricao} aoMudar={(v) => mudar(l.id, "descricao", v)}
              placeholder="Objetivo, testes, fornecedores, próximos passos…" className="bg-slate-50" desabilitado={ro} />
            <p className="text-[11px] text-slate-400">
              {l.atualizadoPor && <>Última alteração: {l.atualizadoPor}, {new Date(l.atualizadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</>}
              {l.responsaveis.length > 0 && <> · {l.responsaveis.length === 1 ? "responsável" : "responsáveis"}: {l.responsaveis.map(nomeResp).filter(Boolean).join(", ")}</>}
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="z-20 space-y-2 lg:sticky lg:top-0 lg:-mx-8 lg:border-b lg:border-slate-200 lg:bg-slate-50/95 lg:px-8 lg:py-2 lg:backdrop-blur">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar projeto, produto ou cliente"
            className="input min-w-0 sm:max-w-xs sm:flex-1" aria-label="Buscar" />
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação"
              className={`input min-w-0 px-2 text-sm sm:w-auto ${situacao !== "todas" ? "!border-blue-500 font-semibold text-blue-700" : ""}`}>
              <option value="todas">Situação</option>
              <option value="abertas">Em aberto</option>
              {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => <option key={k} value={k}>{STATUS[k].nome}</option>)}
            </select>
            <select value={resp} onChange={(e) => setResp(e.target.value)} aria-label="Responsável"
              className={`input min-w-0 px-2 text-sm sm:w-auto ${resp ? "!border-blue-500 font-semibold text-blue-700" : ""}`}>
              <option value="">Responsável</option>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              <option value="ninguem">Sem responsável</option>
            </select>
          </div>
          <div className="flex items-center gap-2 sm:ml-auto">
            {comFiltro && <button type="button" onClick={() => { setQ(""); setSituacao("todas"); setResp(""); }} className="text-xs font-semibold text-blue-700">Limpar filtros</button>}
            {podeEditar && <button type="button" className="btn px-3 py-1.5 text-sm" onClick={() => criar("PRODUTO_NOVO")}>+ Projeto</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <BarraPresenca aoVivo={aoVivo} pessoas={presentes} eu={eu} descreverAlvo={(a) => { const l = linhas.find((x) => x.id === a); return l ? l.titulo || "projeto sem nome" : undefined; }} />
          <span className={`font-semibold ${erro ? "text-red-600" : salvando ? "text-slate-500" : "text-green-700"}`}>
            {erro ?? (salvando ? "Salvando…" : "✓ Tudo salvo")}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums">{total}</div><div className="text-[11px] text-slate-500">projetos</div></div>
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums"><span {...dica("Projetos com situação \"Em andamento\" na lista (com os filtros).")}>{andamento}</span></div><div className="text-[11px] text-slate-500">em andamento</div></div>
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums"><span {...dica("Projetos concluídos ÷ total de projetos na lista (com os filtros).")}>{total ? Math.round((concluidos / total) * 100) : 0}%</span></div><div className="text-[11px] text-slate-500">concluídos</div></div>
        <div className="card p-2"><div className="truncate font-display text-lg font-extrabold tabular-nums"><span {...dica("Soma do potencial de venda por ano (R$) informado nos projetos da lista, menos os cancelados.")}>{brl0(potencial)}</span></div><div className="text-[11px] text-slate-500">potencial/ano</div></div>
      </div>

      {total > 0 && (
        <div className={`hidden gap-x-2 px-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 lg:grid ${COLUNAS}`}>
          <span /><span className="px-2">Projeto</span><span className="px-2">Produto</span><span className="text-center">Situação</span>
          <span className="px-2">Responsável</span><span className="px-2">Prazo</span><span className="px-2 text-right">Potencial/ano</span><span />
        </div>
      )}

      {porTipo.filter((g) => g.itens.length > 0 || (!comFiltro && podeEditar)).map(({ tipo, itens }) => {
        const fechado = fechados.has(tipo);
        const feitos = itens.filter((l) => l.status === "CONCLUIDA").length;
        const pot = itens.filter((l) => l.status !== "CANCELADA").reduce((s, l) => s + (l.potencial ?? 0), 0);
        return (
          <section key={tipo} className="card p-0">
            <header className="flex items-center gap-2 rounded-t-[inherit] bg-slate-50 px-3 py-2">
              <button type="button" aria-expanded={!fechado} className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => setFechados((f) => { const n = new Set(f); if (n.has(tipo)) n.delete(tipo); else n.add(tipo); return n; })}>
                <span className={`text-xs text-slate-400 transition ${fechado ? "" : "rotate-90"}`}>▶</span>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${TIPOS[tipo].cor}`}>{TIPOS[tipo].nome}</span>
                <span className="min-w-0 truncate text-[11px] text-slate-500">
                  {itens.length ? <>{itens.length} {itens.length === 1 ? "projeto" : "projetos"} · {feitos}/{itens.length} concluídos</> : TIPOS[tipo].dica}{pot > 0 && <> · {brl0(pot)}/ano</>}
                </span>
              </button>
              {itens.length > 0 && (
                <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 sm:block" aria-hidden>
                  <div className="h-full bg-green-500" style={{ width: `${(feitos / itens.length) * 100}%` }} />
                </div>
              )}
              {podeEditar && <button type="button" onClick={() => criar(tipo)} className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-blue-700 hover:bg-blue-50">+ Projeto</button>}
            </header>
            {!fechado && itens.map(linha)}
          </section>
        );
      })}

      {total === 0 && (comFiltro || !podeEditar) && (
        <div className="card text-center text-sm text-slate-500">
          {linhas.length === 0 ? <>Nenhum projeto para {ano} ainda.</> : "Nada encontrado com esse filtro."}
        </div>
      )}
    </div>
  );
}
