import type { Crescimento } from "@/lib/clientes-abc";
import type { dica as fnDica } from "@/lib/explicacoes";

/** % de crescimento com seta: ▲ verde acima, ▼ vermelha abaixo; "novo" quando não havia compra antes. */
export function SetaCrescimento({ c, dica }: { c: Crescimento; dica?: ReturnType<typeof fnDica> }) {
  if (!c) return <span className="text-slate-400" {...dica}>—</span>;
  if (c.tipo === "novo") return <span className="rounded bg-emerald-50 px-1.5 text-xs font-semibold text-emerald-700" {...dica}>novo</span>;
  const v = c.v;
  const sobe = v > 0.0005, desce = v < -0.0005;
  const cor = sobe ? "text-emerald-700" : desce ? "text-red-600" : "text-slate-500";
  const txt = `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  return (
    <span className={`inline-flex items-center gap-0.5 whitespace-nowrap font-semibold tabular-nums ${cor}`} {...dica}>
      {sobe ? <svg aria-label="acima" viewBox="0 0 12 12" className="size-3" fill="currentColor"><path d="M6 1.5 11 9H1z" /></svg>
        : desce ? <svg aria-label="abaixo" viewBox="0 0 12 12" className="size-3" fill="currentColor"><path d="M6 10.5 1 3h10z" /></svg> : null}
      {txt}
    </span>
  );
}
