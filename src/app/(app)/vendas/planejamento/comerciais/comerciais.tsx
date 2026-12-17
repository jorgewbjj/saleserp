"use client";

import { BarraPresenca, SeloEditando, anelEditando, useFocoAoVivo, type PessoaPresente } from "@/components/presenca";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LinhaProjeto } from "@/lib/projetos";
import { BuscaEmpresa, type OpcaoEmpresa } from "@/components/busca-empresa";
import { BuscaProdutos } from "@/components/busca-produtos";
import { juntarProdutos } from "@/lib/lista-produtos";
import { FECHADAS } from "@/lib/planejamento-filtro";
import { dica } from "@/lib/explicacoes";
import { brl0, CampoTexto, CampoValor, ESPERA_TEXTO, Pilula, Responsaveis, STATUS } from "../planejamento";

type Campo = "titulo" | "produto" | "descricao" | "status" | "responsaveis" | "prazo" | "potencial" | "clienteId" | "ordem";
type Valores = Partial<Pick<LinhaProjeto, Campo>>;

/** Quantos clientes grandes o ano deve ter em foco. */
const FOCO = 5;
const COLUNAS = "lg:grid-cols-[minmax(0,3fr)_minmax(0,1.4fr)_8.5rem_8rem_8.5rem_8.5rem]";
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;

/** Projetos comerciais do ano: os clientes grandes (top 5), em ordem de prioridade, com meta e faturado. */
export function Comerciais({ ano, inicial, equipe, produtos: produtosIniciais, clientes, verValores, podeEditar, eu }: {
  ano: number; inicial: LinhaProjeto[]; equipe: { id: string; nome: string }[]; produtos: OpcaoEmpresa[]; clientes: OpcaoEmpresa[];
  verValores: boolean; podeEditar: boolean; eu: string;
}) {
  const [linhas, setLinhas] = useState(inicial);
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [salvando, setSalvando] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [aoVivo, setAoVivo] = useState<"conectando" | "ok" | "caiu">("conectando");
  const [presentes, setPresentes] = useState<PessoaPresente[]>([]);
  const foco = useFocoAoVivo(ano, "comerciais");
  const [destaque, setDestaque] = useState<Record<string, string>>({});
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [trocando, setTrocando] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);

  const pendentes = useRef(new Map<string, Valores>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sobrepor = useCallback((ls: LinhaProjeto[]) =>
    ls.map((l) => { const p = pendentes.current.get(l.id); return p ? { ...l, ...p } : l; }), []);

  const recarregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/projetos?ano=${ano}&area=COMERCIAL`, { cache: "no-store" });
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

  // Tempo real (mesmo esquema do Planejamento, canal próprio)
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const es = new EventSource(`/api/planejamento/ao-vivo?ano=${ano}&area=comerciais`);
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

  async function criar() {
    setSalvando((n) => n + 1);
    try {
      const r = await fetch("/api/projetos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ano, area: "COMERCIAL" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não consegui criar."); return; }
      setErro(null);
      setLinhas((ls) => (ls.some((l) => l.id === j.linha.id) ? ls : [...ls, j.linha]));
      setTrocando(j.linha.id);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando((n) => n - 1); }
  }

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

  async function excluir(l: LinhaProjeto) {
    setExcluindo(null);
    clearTimeout(timers.current.get(l.id));
    pendentes.current.delete(l.id);
    setLinhas((ls) => ls.filter((x) => x.id !== l.id));
    try {
      const r = await fetch(`/api/projetos/${l.id}?ano=${ano}&area=COMERCIAL`, { method: "DELETE" });
      if (!r.ok && r.status !== 404) { setErro("Não consegui excluir."); recarregar(); }
    } catch { setErro("Sem conexão. Não excluí."); recarregar(); }
  }

  // Ranking: posição na lista (1º, 2º…); ordem salva de 1 em diante
  const ordenadas = useMemo(() => [...linhas].sort((a, b) => a.ordem - b.ordem), [linhas]);
  function mover(i: number, d: -1 | 1) {
    const nova = [...ordenadas];
    const j = i + d;
    if (j < 0 || j >= nova.length) return;
    [nova[i], nova[j]] = [nova[j], nova[i]];
    nova.forEach((l, k) => { if (l.ordem !== k + 1) mudar(l.id, "ordem", k + 1, true); });
  }

  const ativos = ordenadas.filter((l) => l.status !== "CANCELADA");
  const meta = ativos.reduce((s, l) => s + (l.potencial ?? 0), 0);
  const fatAno = ativos.reduce((s, l) => s + (l.fat?.ano ?? 0), 0);
  const fatAnt = ativos.reduce((s, l) => s + (l.fat?.anterior ?? 0), 0);
  const andamento = ordenadas.filter((l) => l.status === "EM_ANDAMENTO").length;
  const nomeResp = (id: string) => equipe.find((e) => e.id === id)?.nome;
  const hoje = new Date().toISOString().slice(0, 10);
  const alternarDet = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const cartao = (l: LinhaProjeto, i: number) => {
    const quem = destaque[l.id];
    const editando = presentes.filter((p) => p.alvo === l.id && p.id !== eu);
    const det = abertos.has(l.id);
    const ro = !podeEditar;
    const escolhendo = podeEditar && (trocando === l.id || !l.clienteId);
    const atingido = l.fat && l.potencial ? (l.fat.ano / l.potencial) * 100 : null;
    const forTop = i >= FOCO;
    return (
      <section key={l.id} {...foco(l.id)} className={`card relative p-0 transition-colors duration-700 ${quem ? "!bg-yellow-50" : ""} ${anelEditando(editando)} ${forTop ? "opacity-80" : ""}`}>
        <SeloEditando pessoas={editando} />
        {quem && <span className="absolute -top-2.5 right-2 z-10 rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-bold text-yellow-950 shadow">{quem} editou</span>}
        <header className="flex items-start gap-2.5 rounded-t-[inherit] bg-slate-50 px-3 py-2.5">
          <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-extrabold ${forTop ? "bg-slate-200 text-slate-600" : "bg-blue-600 text-white"}`}
            {...dica(forTop ? `Fora do top ${FOCO}: o foco do ano são os ${FOCO} primeiros.` : `Prioridade ${i + 1} entre os projetos comerciais de ${ano}.`, true)}>{i + 1}º</span>
          <div className="min-w-0 flex-1">
            {escolhendo ? (
              <div className="flex items-center gap-1">
                <BuscaEmpresa opcoes={clientes} valor={l.clienteId} autoFocus placeholder="Escolha o cliente do projeto" rotulo="Cliente do projeto" className="min-w-0 flex-1"
                  aoMudar={(id) => { if (id) { mudar(l.id, "clienteId", id, true); setTrocando(null); } }} />
                {l.clienteId && <button type="button" onClick={() => setTrocando(null)} className="shrink-0 px-2 text-xs font-semibold text-slate-500">Cancelar</button>}
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="truncate text-base font-extrabold">{l.cliente ?? "Sem cliente"}</span>
                {podeEditar && <button type="button" onClick={() => setTrocando(l.id)} className="shrink-0 text-[11px] font-semibold text-blue-700">trocar</button>}
              </div>
            )}
            {verValores && l.fat && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                <span className="whitespace-nowrap">{ano - 1}: <b {...dica(`Faturado (Relatório 12, sem IPI) do cliente em ${ano - 1}, somando os clientes do mesmo grupo.`, true)} className="tabular-nums text-slate-700">{brl0(l.fat.anterior)}</b></span>
                <span>·</span>
                <span className="whitespace-nowrap">{ano}: <b {...dica(`Faturado (Relatório 12, sem IPI) do cliente em ${ano} até agora, somando os clientes do mesmo grupo.`, true)} className="tabular-nums text-slate-700">{brl0(l.fat.ano)}</b></span>
                {atingido !== null && <><span>·</span><span {...dica(`Faturado em ${ano} ÷ meta do projeto.`, true)} className={`whitespace-nowrap font-bold ${atingido >= 100 ? "text-green-700" : "text-slate-700"}`}>{pct(atingido)} da meta</span></>}
              </div>
            )}
            {atingido !== null && (
              <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-200" aria-hidden>
                <div className={`h-full ${atingido >= 100 ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${Math.min(atingido, 100)}%` }} />
              </div>
            )}
          </div>
          {podeEditar && (
            <div className="flex shrink-0 items-center gap-0.5">
              {!escolhendo && <>
              <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir na prioridade" title="Subir"
                className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white disabled:opacity-30">▲</button>
              <button type="button" onClick={() => mover(i, 1)} disabled={i === ordenadas.length - 1} aria-label="Descer na prioridade" title="Descer"
                className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white disabled:opacity-30">▼</button>
              </>}
              <button type="button" onClick={() => (excluindo === l.id ? excluir(l) : setExcluindo(l.id))} onBlur={() => setExcluindo(null)}
                aria-label="Excluir projeto" title="Excluir"
                className={`flex h-8 items-center justify-center rounded-lg text-xs font-bold ${excluindo === l.id ? "w-16 bg-red-600 text-white" : "w-8 text-slate-400 hover:bg-red-50 hover:text-red-600"}`}>
                {excluindo === l.id ? "Excluir?" : "✕"}
              </button>
            </div>
          )}
        </header>
        <div className={`grid grid-cols-2 gap-x-2 gap-y-1.5 px-2 py-2 ${COLUNAS} lg:items-center`}>
          <div className="col-span-2 lg:col-span-1">
            <CampoTexto multilinha="cresce" rotulo="Objetivo do projeto" valor={l.titulo} aoMudar={(v) => mudar(l.id, "titulo", v)}
              placeholder="Objetivo do projeto com o cliente…" className="font-semibold" desabilitado={ro} />
          </div>
          <div className="col-span-2 lg:col-span-1">
            <BuscaProdutos opcoes={produtos} valor={l.produto} desabilitado={ro} placeholder="Produtos do projeto"
              aoMudar={(v) => mudar(l.id, "produto", v, true)}
              cadastrar={podeEditar ? (nome, atuais) => cadastrarProduto(l.id, nome, atuais) : undefined} />
          </div>
          <Pilula rotulo="Situação" valor={l.status} opcoes={STATUS} aoMudar={(v) => mudar(l.id, "status", v, true)} desabilitado={ro} />
          <Responsaveis ids={l.responsaveis} equipe={equipe} desabilitado={ro} aoMudar={(ids) => mudar(l.id, "responsaveis", ids, true)} />
          <input type="date" aria-label="Prazo" value={l.prazo ?? ""} disabled={ro} onChange={(e) => mudar(l.id, "prazo", e.target.value || null, true)}
            className={`celula ${l.prazo ? "" : "text-slate-400"} ${l.prazo && l.prazo < hoje && !FECHADAS.has(l.status) ? "!text-red-600 font-semibold" : ""}`} />
          <div className="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
            <span className="shrink-0 pl-1 text-[11px] font-semibold text-slate-500 lg:hidden">Meta {ano}</span>
            <CampoValor rotulo={`Meta de faturamento em ${ano} (R$)`} valor={l.potencial} aoMudar={(v) => mudar(l.id, "potencial", v)} desabilitado={ro} />
          </div>
        </div>
        <div className="border-t border-slate-100 px-2 py-1.5">
          <button type="button" onClick={() => alternarDet(l.id)} aria-expanded={det}
            className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${l.descricao ? "text-blue-700" : "text-slate-500"}`}>
            <span className={`transition ${det ? "rotate-90" : ""}`}>▶</span> Plano de ação{l.descricao && !det ? " (tem notas)" : ""}
          </button>
          {det && (
            <div className="space-y-1 px-1 pb-1 pt-1">
              <CampoTexto multilinha="notas" rotulo="Plano de ação" valor={l.descricao} aoMudar={(v) => mudar(l.id, "descricao", v)}
                placeholder="Passos, visitas, contatos, concorrentes, o que precisa acontecer…" className="bg-slate-50" desabilitado={ro} />
              <p className="text-[11px] text-slate-400">
                {l.atualizadoPor && <>Última alteração: {l.atualizadoPor}, {new Date(l.atualizadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</>}
                {l.responsaveis.length > 0 && <> · {l.responsaveis.length === 1 ? "responsável" : "responsáveis"}: {l.responsaveis.map(nomeResp).filter(Boolean).join(", ")}</>}
              </p>
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs">
        <BarraPresenca aoVivo={aoVivo} pessoas={presentes} eu={eu} descreverAlvo={(a) => { const l = linhas.find((x) => x.id === a); return l ? l.cliente ?? "projeto sem cliente" : undefined; }} />
        <div className="flex items-center gap-3">
          <span className={`font-semibold ${erro ? "text-red-600" : salvando ? "text-slate-500" : "text-green-700"}`}>
            {erro ?? (salvando ? "Salvando…" : "✓ Tudo salvo")}
          </span>
          {podeEditar && <button type="button" className="btn px-3 py-1.5 text-sm" onClick={criar}>+ Projeto comercial</button>}
        </div>
      </div>

      <div className={`grid grid-cols-2 gap-2 text-center ${verValores ? "sm:grid-cols-4" : ""}`}>
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums">
          <span {...dica(`Projetos comerciais do ano. O foco é nos ${FOCO} clientes mais importantes.`)} className={ordenadas.length > FOCO ? "text-amber-600" : ""}>{ordenadas.length}/{FOCO}</span></div><div className="text-[11px] text-slate-500">clientes</div></div>
        <div className="card p-2"><div className="font-display text-lg font-extrabold tabular-nums"><span {...dica("Projetos com situação \"Em andamento\".")}>{andamento}</span></div><div className="text-[11px] text-slate-500">em andamento</div></div>
        {verValores && (
          <>
            <div className="card p-2"><div className="truncate font-display text-lg font-extrabold tabular-nums"><span {...dica(`Soma das metas de faturamento de ${ano} dos projetos, menos os cancelados.`)}>{brl0(meta)}</span></div><div className="text-[11px] text-slate-500">meta {ano}</div></div>
            <div className="card p-2"><div className="truncate font-display text-lg font-extrabold tabular-nums">
              <span {...dica(`Faturado (Relatório 12) em ${ano} pelos clientes dos projetos, menos os cancelados${meta ? "; % = faturado ÷ meta" : ""}. Em ${ano - 1} eles faturaram ${brl0(fatAnt)}.`)}>{brl0(fatAno)}{meta > 0 && <span className="ml-1 text-sm text-slate-500">{pct((fatAno / meta) * 100)}</span>}</span>
            </div><div className="text-[11px] text-slate-500">faturado {ano}</div></div>
          </>
        )}
      </div>

      {ordenadas.length > FOCO && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">São {ordenadas.length} projetos. O foco do ano são os {FOCO} primeiros: use ▲▼ para ordenar.</p>
      )}

      {ordenadas.length > 0 && (
        <div className={`hidden gap-x-2 px-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 lg:grid ${COLUNAS}`}>
          <span className="px-2">Objetivo</span><span className="px-2">Produtos</span><span className="text-center">Situação</span>
          <span className="px-2">Responsável</span><span className="px-2">Prazo</span><span className="px-2 text-right">Meta {ano}</span>
        </div>
      )}

      {ordenadas.map(cartao)}

      {ordenadas.length === 0 && (
        <div className="card text-center text-sm text-slate-500">
          Nenhum projeto comercial para {ano} ainda.{podeEditar && <> Toque em <b>+ Projeto comercial</b> e escolha o cliente.</>}
        </div>
      )}
    </div>
  );
}
