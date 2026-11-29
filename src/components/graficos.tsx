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
const COR = { atual: "#257de0", anterior: "#f47230", meta: "#8b8f98", grade: "#e5e7eb", texto: "#475569" };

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
        <Legenda cor={COR.anterior} texto={p.rotuloAnterior} />
        <Legenda cor={COR.meta} texto="Ritmo da meta" tracejado />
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
        <path d={`M ${M.e},${y(0)} L ${x(nAtual - 1)},${y(p.meta)}`} stroke={COR.meta} strokeWidth={2} strokeDasharray="6 5" fill="none" />
        {iP >= 0 && <path d={`M ${caminho(p.anterior)}`} stroke={COR.anterior} strokeWidth={2} fill="none" strokeLinejoin="round" />}
        {iA >= 0 && <path d={`M ${caminho(p.atual)}`} stroke={COR.atual} strokeWidth={2.5} fill="none" strokeLinejoin="round" />}
        {iA >= 0 && <circle cx={x(iA)} cy={y(p.atual[iA]!)} r={4.5} fill={COR.atual} stroke="#fff" strokeWidth={2} />}
        {/* Rótulos diretos no fim das linhas */}
        <text x={x(nAtual - 1) + 6} y={y(p.meta) + 4} fontSize={11} fill={COR.texto}>Meta</text>
        {iP >= 0 && <text x={x(iP) + 6} y={y(p.anterior[iP]!) + 4} fontSize={11} fill={COR.texto}>{p.rotuloAnterior}</text>}
        {iA >= 0 && iA < n - 1 && <text x={x(iA) + 8} y={y(p.atual[iA]!) - 8} fontSize={11} fontWeight={600} fill={COR.texto}>{p.rotuloAtual}</text>}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="#94a3b8" strokeWidth={1} />}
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
export function GraficoMeses({ pontos }: { pontos: { rotulo: string; faturado: number | null; meta: number; parcial: boolean }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, largura] = useLargura(960);
  const { topo, ticks } = escala(Math.max(...pontos.map((q) => Math.max(q.faturado ?? 0, q.meta)), 1) * 1.02);
  const estreito = largura < 520;
  const W = largura, H = estreito ? 220 : 260, M = { e: estreito ? 60 : 68, d: 4, t: 12, b: 28 };
  const banda = (W - M.e - M.d) / Math.max(pontos.length, 1);
  const larg = Math.min(32, banda - 6);
  const y = (v: number) => H - M.b - (v / topo) * (H - M.t - M.b);
  // Rótulos de mês: pula alguns quando as barras ficam estreitas
  const passoRotulo = Math.max(1, Math.ceil(42 / banda));
  return (
    <div className="relative" ref={ref}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <Legenda cor={COR.atual} texto="Faturado" />
        <Legenda cor="#334155" texto="Meta" traco />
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
          const h = H - M.b - y(f);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              <rect x={M.e + banda * i} y={M.t} width={banda} height={H - M.t - M.b} fill="transparent" />
              {f > 0 && (
                <path
                  d={`M ${cx - larg / 2},${H - M.b} V ${y(f) + Math.min(4, h)} q 0,-${Math.min(4, h)} ${Math.min(4, h)},-${Math.min(4, h)} H ${cx + larg / 2 - Math.min(4, h)} q ${Math.min(4, h)},0 ${Math.min(4, h)},${Math.min(4, h)} V ${H - M.b} Z`}
                  fill={COR.atual} opacity={q.parcial ? 0.45 : hover === i ? 0.85 : 1}
                />
              )}
              {q.meta > 0 && <line x1={cx - larg / 2 - 4} x2={cx + larg / 2 + 4} y1={y(q.meta)} y2={y(q.meta)} stroke="#334155" strokeWidth={2.5} strokeLinecap="round" />}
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
        </div>
      )}
    </div>
  );
}

function variacao(a: number, b: number) {
  const v = a / b - 1;
  return `${v >= 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function Legenda({ cor, texto, tracejado, traco }: { cor: string; texto: string; tracejado?: boolean; traco?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="18" height="8" aria-hidden>
        {traco ? <line x1="2" x2="16" y1="4" y2="4" stroke={cor} strokeWidth={2.5} strokeLinecap="round" />
          : <line x1="0" x2="18" y1="4" y2="4" stroke={cor} strokeWidth={2.5} strokeDasharray={tracejado ? "4 3" : undefined} />}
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
