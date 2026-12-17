import Link from "next/link";
import { dica } from "@/lib/explicacoes";

/** Número curto para o rótulo em cima da coluna: 12,7 mi · 950 mil · 830. */
export function compacto(v: number): string {
  const a = Math.abs(v), s = v < 0 ? "−" : "";
  const f = (x: number, d: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (a >= 1e6) return `${s}${f(a / 1e6, a >= 1e8 ? 0 : 1)} mi`;
  if (a >= 1e3) return `${s}${f(a / 1e3, 0)} mil`;
  return `${s}${f(a, 0)}`;
}

export interface Coluna {
  rotulo: string;
  valor: number;
  /** Segunda série (ex.: ano anterior), desenhada em cinza ao lado. */
  comparar?: number | null;
  /** Texto da dica ao parar o mouse / tocar. */
  dica?: string;
  href?: string;
  destaque?: boolean;
  parcial?: boolean;
}

/**
 * Gráfico de colunas verticais com o valor em cima de cada coluna (sem biblioteca: só HTML/CSS, funciona no servidor).
 * Com `comparar`, cada rótulo ganha uma coluna cinza ao lado (o valor escrito em cima é o da série principal).
 */
export function GraficoColunas({ colunas, cor = "#2150E8", corComparar = "#CBD5E1", altura = "h-52", rotuloInclinado }: {
  colunas: Coluna[]; cor?: string; corComparar?: string; altura?: string; rotuloInclinado?: boolean;
}) {
  const max = Math.max(1, ...colunas.flatMap((c) => [c.valor, c.comparar ?? 0]));
  const temComparar = colunas.some((c) => c.comparar != null);
  return (
    <div className="w-full">
      <div className={`relative ${altura}`}>
        {/* linhas de grade pontilhadas a 50% e 100% do maior valor */}
        {[0.5, 1].map((f) => (
          <div key={f} className="pointer-events-none absolute inset-x-0 border-t border-dotted border-slate-300" style={{ bottom: `${(f / 1.18) * 100}%` }} />
        ))}
        <div className="absolute inset-0 flex items-end gap-[3px] border-b border-slate-300 sm:gap-1.5">
          {colunas.map((c, i) => {
            const h = (v: number) => `${(Math.max(0, v) / max / 1.18) * 100}%`;
            const corpo = (
              <div className="flex h-full items-end justify-center gap-[2px]">
                <div className="relative flex w-full max-w-12 flex-col items-center justify-end" style={{ height: h(c.valor) }}>
                  <span className={`absolute -top-4 whitespace-nowrap text-[9px] font-semibold tabular-nums sm:-top-5 sm:text-[11px] ${c.destaque ? "text-blue-700" : "text-slate-700"}`}>
                    {c.valor ? compacto(c.valor) : ""}
                  </span>
                  <div className={`h-full w-full rounded-t-[3px] ${c.parcial ? "opacity-60" : ""}`}
                    style={{ background: c.parcial ? `repeating-linear-gradient(135deg, ${cor}, ${cor} 4px, ${cor}cc 4px, ${cor}cc 8px)` : cor, outline: c.destaque ? `2px solid ${cor}55` : undefined, outlineOffset: 1 }} />
                </div>
                {temComparar && (
                  <div className="w-full max-w-12 rounded-t-[3px]" style={{ height: h(c.comparar ?? 0), background: corComparar }} />
                )}
              </div>
            );
            return (
              <div key={`${c.rotulo}-${i}`} className="h-full min-w-0 flex-1" {...(c.dica ? dica(c.dica, true) : {})}>
                {c.href ? <Link href={c.href} className="block h-full" scroll={false}>{corpo}</Link> : corpo}
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-1 flex gap-[3px] sm:gap-1.5">
        {colunas.map((c, i) => (
          <span key={`${c.rotulo}-${i}`} title={c.rotulo}
            className={`min-w-0 flex-1 text-center text-[9px] leading-tight sm:text-xs ${c.destaque ? "font-bold text-blue-700" : "text-slate-500"} ${rotuloInclinado ? "line-clamp-3 overflow-hidden" : "truncate"}`}>
            {c.rotulo}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Legenda pequena (quadradinho + nome). */
export function Legenda({ itens }: { itens: { nome: string; cor: string }[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-3 text-xs text-slate-600">
      {itens.map((i) => <span key={i.nome} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.cor }} />{i.nome}</span>)}
    </span>
  );
}
