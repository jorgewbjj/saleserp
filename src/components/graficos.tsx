"use client";

import { useEffect, useRef, useState } from "react";

/** Largura real do contêiner: o gráfico é desenhado no tamanho da tela, então o texto nunca fica minúsculo. */
function useLargura(inicial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(inicial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Cores dos gráficos (paleta validada: série 1 azul, série 2 laranja; meta em cinza tracejado). */
/** Cores da marca: azul = série principal, cinza tracejado = período anterior, tinta pontilhada = meta. */
const COR = { atual: "#2150E8", anterior: "#94A3B8", meta: "#0B1B33", grade: "#E3E8F0", texto: "#5B6B82" };

const brlCurto = (v: number) =>
  v >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
  : v >= 1e3 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`
  : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number) => (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";

function escala(max: number) {
  // Topo "redondo" para os rótulos do eixo
  const bruto = (max || 1) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * mag >= bruto) ?? 10) * mag;
  return { topo: passo * 4, ticks: [0, 1, 2, 3, 4].map((f) => f * passo) };
}

/** Barra de atingimento: FATURADO / META, com marcador do ritmo esperado pelo calendário. */
export function BarraMeta({ atingido, esperado }: { atingido: number | null; esperado: number }) {
  const a = Math.max(0, atingido ?? 0);
  const larg = Math.min(a, 1) * 100;
  const adiantado = a >= esperado;
  return (
    <div>
      <div className="text-3xl font-semibold tabular-nums">{atingido === null ? "—" : pct(a)}</div>
      <div className="text-sm text-slate-600">
        {adiantado ? "▲ acima" : "▼ abaixo"} do ritmo: {pct(esperado)} dos dias úteis já passaram
      </div>
      <div className="relative mt-3 h-4 rounded-full bg-slate-100" role="img" aria-label={`Atingido ${pct(a)}; ritmo esperado ${pct(esperado)}`}>
        <div className="h-4 rounded-full" style={{ width: `${larg}%`, background: COR.atual }} />
        <div className="absolute -top-1 h-6 w-0.5 bg-slate-800" style={{ left: `${Math.min(esperado, 1) * 100}%` }} title="Ritmo esperado" />
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500"><span>0%</span><span>meta 100%</span></div>
    </div>
  );
}

/** Faturado acumulado por dia útil: mês atual x mesmo mês do ano anterior x ritmo da meta. */
export function GraficoAcumulado(p: {
  rotuloAtual: string; rotuloAnterior: string;
  atual: (number | null)[]; anterior: (number | null)[]; meta: number; metaAnterior: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, largura] = useLargura(640);
  const n = Math.max(p.atual.length, p.anterior.length, 1);
  const valores = [...p.atual, ...p.anterior, p.meta].filter((v): v is number => v !== null);
  const { topo, ticks } = escala(Math.max(...valores, 1) * 1.02);
  const estreito = largura < 520;
  const W = largura, H = estreito ? 220 : 260, M = { e: estreito ? 60 : 68, d: estreito ? 44 : 56, t: 12, b: 28 };
  const x = (i: number) => M.e + (n === 1 ? 0 : (i / (n - 1)) * (W - M.e - M.d));
  const y = (v: number) => H - M.b - (v / topo) * (H - M.t - M.b);
  const caminho = (s: (number | null)[]) =>
    s.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" L ");
  const ultimo = (s: (number | null)[]) => { for (let i = s.length - 1; i >= 0; i--) if (s[i] !== null) return i; return -1; };
  const iA = ultimo(p.atual), iP = ultimo(p.anterior);
  // O ritmo da meta segue os dias úteis do mês atual (o ano anterior pode ter um dia a mais ou a menos)
  const nAtual = Math.max(p.atual.length, 1);
  const metaRitmo = (i: number) => (i < nAtual ? (p.meta * (i + 1)) / nAtual : null);
  const mover = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - M.e) / (W - M.e - M.d)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <div className="relative" ref={ref}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <Legenda cor={COR.atual} texto={p.rotuloAtual} />
        <Legenda cor={COR.anterior} texto={p.rotuloAnterior} tracejado />
        <Legenda cor={COR.meta} texto="Ritmo da meta" pontilhado />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Faturado acumulado por dia útil"
        style={{ touchAction: "pan-y" }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
        onPointerDown={(e) => mover(e)}
        onPointerMove={(e) => mover(e)}>

        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.e} x2={W - M.d} y1={y(t)} y2={y(t)} stroke={COR.grade} strokeWidth={1} />
            <text x={M.e - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={COR.texto}>{brlCurto(t)}</text>
          </g>
        ))}
        {[0, Math.floor((n - 1) / 2), n - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize={11} fill={COR.texto}>{i + 1}º{estreito ? "" : " dia útil"}</text>
        ))}
        <path d={`M ${M.e},${y(0)} L ${x(nAtual - 1)},${y(p.meta)}`} stroke={COR.meta} strokeWidth={1.5} strokeDasharray="2 4" strokeLinecap="round" fill="none" />
        {iP >= 0 && <path d={`M ${caminho(p.anterior)}`} stroke={COR.anterior} strokeWidth={2} strokeDasharray="5 4" fill="none" strokeLinejoin="round" />}
        <defs><linearGradient id="area-atual" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2150E8" stopOpacity={0.16} /><stop offset="1" stopColor="#2150E8" stopOpacity={0} /></linearGradient></defs>
        {iA >= 0 && <path d={`M ${x(0)},${y(0)} L ${caminho(p.atual)} L ${x(iA)},${y(0)} Z`} fill="url(#area-atual)" />}
        {iA >= 0 && <path d={`M ${caminho(p.atual)}`} stroke={COR.atual} strokeWidth={2.5} fill="none" strokeLinejoin="round" />}
        {iA >= 0 && <circle cx={x(iA)} cy={y(p.atual[iA]!)} r={4.5} fill={COR.atual} stroke="#fff" strokeWidth={2} />}
        {/* Rótulos diretos no fim das linhas */}
        <text x={x(nAtual - 1) + 6} y={y(p.meta) + 4} fontSize={11} fill={COR.texto}>Meta</text>
        {iP >= 0 && <text x={x(iP) + 6} y={y(p.anterior[iP]!) + 4} fontSize={11} fill={COR.texto}>{p.rotuloAnterior}</text>}
        {iA >= 0 && iA < n - 1 && <text x={x(iA) + 8} y={y(p.atual[iA]!) - 8} fontSize={11} fontWeight={600} fill={COR.texto}>{p.rotuloAtual}</text>}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="#94A3B8" strokeWidth={1} />}
        {hover !== null && p.atual[hover] != null && <circle cx={x(hover)} cy={y(p.atual[hover]!)} r={4} fill={COR.atual} stroke="#fff" strokeWidth={2} />}
        {hover !== null && p.anterior[hover] != null && <circle cx={x(hover)} cy={y(p.anterior[hover]!)} r={4} fill={COR.anterior} stroke="#fff" strokeWidth={2} />}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-8 z-10 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(-105%)" : "translateX(8px)" }}>
          <div className="mb-1 font-medium">{hover + 1}º dia útil</div>
          <Linha cor={COR.atual} rotulo={p.rotuloAtual} valor={p.atual[hover]} />
          <Linha cor={COR.anterior} rotulo={p.rotuloAnterior} valor={p.anterior[hover]} />
          <Linha cor={COR.meta} rotulo="Ritmo da meta" valor={metaRitmo(hover)} />
          {p.atual[hover] != null && p.anterior[hover] != null && p.anterior[hover]! > 0 && (
            <div className="mt-1 text-slate-600">vs ano anterior: {variacao(p.atual[hover]!, p.anterior[hover]!)}</div>
          )}
        </div>
      )}
    </div>
  );
}

/** Faturado x meta dos últimos meses (barra = faturado; traço = meta). */
export function GraficoMeses({ pontos }: { pontos: { rotulo: string; faturado: number | null; meta: number; parcial: boolean; anterior?: number | null; rotuloAnterior?: string }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, largura] = useLargura(960);
  const { topo, ticks } = escala(Math.max(...pontos.map((q) => Math.max(q.faturado ?? 0, q.meta, q.anterior ?? 0)), 1) * 1.02);
  const temAnterior = pontos.some((q) => (q.anterior ?? 0) > 0);
  const estreito = largura < 520;
  const W = largura, H = estreito ? 220 : 260, M = { e: estreito ? 60 : 68, d: 4, t: 12, b: 28 };
  const banda = (W - M.e - M.d) / Math.max(pontos.length, 1);
  // Com ano anterior: duas barras lado a lado (cinza = ano anterior, azul = faturado)
  const larg = temAnterior ? Math.max(3, Math.min(18, (banda - 6) / 2)) : Math.min(32, banda - 6);
  const grupo = temAnterior ? larg * 2 + 1 : larg;
  const y = (v: number) => H - M.b - (v / topo) * (H - M.t - M.b);
  const barra = (x0: number, v: number) => {
    const h = H - M.b - y(v), r = Math.min(temAnterior ? 3 : 4, h, larg / 2);
    return `M ${x0},${H - M.b} V ${y(v) + r} q 0,-${r} ${r},-${r} H ${x0 + larg - r} q ${r},0 ${r},${r} V ${H - M.b} Z`;
  };
  // Rótulos de mês: pula alguns quando as barras ficam estreitas
  const passoRotulo = Math.max(1, Math.ceil(42 / banda));
  return (
    <div className="relative" ref={ref}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <Legenda cor={COR.atual} texto="Faturado" barra />
        {temAnterior && <Legenda cor={COR.anterior} texto="Mesmo mês, ano anterior" barra />}
        <Legenda cor={COR.meta} texto="Meta" traco />
        <span>Barra clara = mês em andamento</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Faturado e meta por mês" style={{ touchAction: "pan-y" }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.e} x2={W - M.d} y1={y(t)} y2={y(t)} stroke={COR.grade} />
            <text x={M.e - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={COR.texto}>{brlCurto(t)}</text>
          </g>
        ))}
        {pontos.map((q, i) => {
          const cx = M.e + banda * i + banda / 2;
          const f = q.faturado ?? 0;
          const a = q.anterior ?? 0;
          const xAtual = temAnterior ? cx + 0.5 : cx - larg / 2;
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              <rect x={M.e + banda * i} y={M.t} width={banda} height={H - M.t - M.b} fill="transparent" />
              {temAnterior && a > 0 && <path d={barra(cx - 0.5 - larg, a)} fill={COR.anterior} opacity={hover === i ? 0.85 : 0.7} />}
              {f > 0 && <path d={barra(xAtual, f)} fill={COR.atual} opacity={q.parcial ? 0.45 : hover === i ? 0.85 : 1} />}
              {q.meta > 0 && <line x1={cx - grupo / 2 - 4} x2={cx + grupo / 2 + 4} y1={y(q.meta)} y2={y(q.meta)} stroke={COR.meta} strokeWidth={2.5} strokeLinecap="round" />}
              {(pontos.length - 1 - i) % passoRotulo === 0 && <text x={i === pontos.length - 1 ? Math.min(cx, W - M.d) : cx} y={H - 8} textAnchor={i === pontos.length - 1 && cx + 20 > W - M.d ? "end" : "middle"} fontSize={11} fill={COR.texto}>{q.rotulo}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-6 z-10 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow"
          style={{ left: `${((M.e + banda * hover + banda / 2) / W) * 100}%`, transform: hover > pontos.length / 2 ? "translateX(-105%)" : "translateX(8px)" }}>
          <div className="mb-1 font-medium">{pontos[hover].rotulo}{pontos[hover].parcial ? " (parcial)" : ""}</div>
          <div>Faturado: <b>{pontos[hover].faturado === null ? "—" : brl(pontos[hover].faturado!)}</b></div>
          <div>Meta: {pontos[hover].meta ? brl(pontos[hover].meta) : "—"}</div>
          {pontos[hover].meta > 0 && pontos[hover].faturado !== null && <div>Atingido: <b>{pct(pontos[hover].faturado! / pontos[hover].meta)}</b></div>}
          {temAnterior && (
            <div className="mt-1 border-t border-slate-100 pt-1">
              {pontos[hover].rotuloAnterior ?? "Ano anterior"}: <b>{pontos[hover].anterior ? brl(pontos[hover].anterior!) : "—"}</b>
              {pontos[hover].anterior && pontos[hover].faturado !== null ? <> ({variacao(pontos[hover].faturado!, pontos[hover].anterior!)}{pontos[hover].parcial ? ", mês parcial x mês inteiro" : ""})</> : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function variacao(a: number, b: number) {
  const v = a / b - 1;
  return `${v >= 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function Legenda({ cor, texto, tracejado, pontilhado, traco, barra }: { cor: string; texto: string; tracejado?: boolean; pontilhado?: boolean; traco?: boolean; barra?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="18" height="8" aria-hidden>
        {barra ? <rect x="5" y="0" width="8" height="8" rx="1.5" fill={cor} />
          : traco ? <line x1="2" x2="16" y1="4" y2="4" stroke={cor} strokeWidth={2.5} strokeLinecap="round" />
          : <line x1="0" x2="18" y1="4" y2="4" stroke={cor} strokeWidth={2.5} strokeDasharray={pontilhado ? "1.5 3" : tracejado ? "4 3" : undefined} strokeLinecap={pontilhado ? "round" : undefined} />}
      </svg>
      {texto}
    </span>
  );
}

function Linha({ cor, rotulo, valor }: { cor: string; rotulo: string; valor: number | null | undefined }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="inline-block h-2 w-2 rounded-full" style={{ background: cor }} />
      {rotulo}: <b className="tabular-nums">{valor == null ? "—" : brl(valor)}</b>
    </div>
  );
}

/** Barras mês a mês (valor) com quantidade e preço médio no toque/hover. */
export function GraficoSerieMensal({ pontos, destaque }: {
  pontos: { rotulo: string; valor: number; quantidade?: number }[];
  /** índices de meses do período escolhido (ficam em azul forte) */
  destaque?: boolean[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, largura] = useLargura(800);
  const estreito = largura < 520;
  const W = largura, H = estreito ? 200 : 240, M = { e: estreito ? 60 : 68, d: 4, t: 12, b: 28 };
  const { topo, ticks } = escala(Math.max(...pontos.map((p) => p.valor), 1) * 1.05);
  const banda = (W - M.e - M.d) / Math.max(pontos.length, 1);
  const larg = Math.max(2, Math.min(36, banda - 4));
  const y = (v: number) => H - M.b - (Math.max(v, 0) / topo) * (H - M.t - M.b);
  const passoRotulo = Math.max(1, Math.ceil(46 / banda));
  const h = hover === null ? null : pontos[hover];
  return (
    <div className="relative" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Vendas por mês" style={{ touchAction: "pan-y" }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.e} x2={W - M.d} y1={y(t)} y2={y(t)} stroke={COR.grade} />
            <text x={M.e - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={COR.texto}>{brlCurto(t)}</text>
          </g>
        ))}
        {pontos.map((p, i) => {
          const cx = M.e + banda * i + banda / 2;
          const forte = !destaque || destaque[i];
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              <rect x={M.e + banda * i} y={M.t} width={banda} height={H - M.t - M.b} fill={hover === i ? "#EDF1F6" : "transparent"} />
              {p.valor > 0 && <rect x={cx - larg / 2} y={y(p.valor)} width={larg} height={H - M.b - y(p.valor)} rx={Math.min(3, larg / 3)} fill={COR.atual} opacity={forte ? 1 : 0.35} />}
              {(pontos.length - 1 - i) % passoRotulo === 0 && (
                <text x={cx} y={H - 8} textAnchor={i === pontos.length - 1 && cx + 22 > W ? "end" : "middle"} fontSize={11} fill={COR.texto}>{p.rotulo}</text>
              )}
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div className="pointer-events-none absolute top-2 z-10 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow"
          style={{ left: `${((M.e + banda * hover + banda / 2) / W) * 100}%`, transform: hover > pontos.length / 2 ? "translateX(-105%)" : "translateX(8px)" }}>
          <div className="mb-1 font-medium">{h.rotulo}</div>
          <div>Valor: <b>{brl(h.valor)}</b></div>
          {h.quantidade !== undefined && <div>Quantidade: {h.quantidade.toLocaleString("pt-BR")}</div>}
          {h.quantidade ? <div>Preço médio: {(h.valor / h.quantidade).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div> : null}
        </div>
      )}
    </div>
  );
}

/** Linha simples para evolução de preço (eixo à esquerda em R$ com 2 casas). */
export function GraficoLinhaPreco({ pontos }: { pontos: { rotulo: string; valor: number | null }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, largura] = useLargura(600);
  const W = largura, H = 180, M = { e: 52, d: 12, t: 12, b: 26 };
  const vals = pontos.map((p) => p.valor).filter((v): v is number => v !== null);
  if (!vals.length) return null;
  const min = Math.min(...vals) * 0.97, max = Math.max(...vals) * 1.03 || 1;
  const n = pontos.length;
  const x = (i: number) => M.e + (n === 1 ? (W - M.e - M.d) / 2 : (i / (n - 1)) * (W - M.e - M.d));
  const y = (v: number) => H - M.b - ((v - min) / (max - min || 1)) * (H - M.t - M.b);
  const d = pontos.map((p, i) => (p.valor === null ? null : `${x(i)},${y(p.valor)}`)).filter(Boolean).join(" L ");
  const fmt = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div className="relative" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Evolução do preço" style={{ touchAction: "pan-y" }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(n - 1, Math.round(((px - M.e) / (W - M.e - M.d)) * (n - 1))))); }}
        onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(n - 1, Math.round(((px - M.e) / (W - M.e - M.d)) * (n - 1))))); }}>
        {[min, (min + max) / 2, max].map((t) => (
          <g key={t}><line x1={M.e} x2={W - M.d} y1={y(t)} y2={y(t)} stroke={COR.grade} />
            <text x={M.e - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={COR.texto}>{fmt(t)}</text></g>
        ))}
        <path d={`M ${d}`} stroke={COR.atual} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
        {pontos.map((p, i) => p.valor !== null && n <= 40 && <circle key={i} cx={x(i)} cy={y(p.valor)} r={hover === i ? 4.5 : 2.5} fill={COR.atual} />)}
        <text x={x(0)} y={H - 6} textAnchor="start" fontSize={11} fill={COR.texto}>{pontos[0].rotulo}</text>
        {n > 1 && <text x={x(n - 1)} y={H - 6} textAnchor="end" fontSize={11} fill={COR.texto}>{pontos[n - 1].rotulo}</text>}
      </svg>
      {hover !== null && pontos[hover].valor !== null && (
        <div className="pointer-events-none absolute top-2 z-10 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(-105%)" : "translateX(8px)" }}>
          <div className="font-medium">{pontos[hover].rotulo}</div>
          <div>Preço médio: <b>{fmt(pontos[hover].valor!)}</b></div>
        </div>
      )}
    </div>
  );
}
