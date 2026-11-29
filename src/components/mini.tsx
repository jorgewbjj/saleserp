/** Mini gráfico de barras (sparkline) para tabelas. Desenhado no servidor. */
export function Mini({ valores, largura = 72, altura = 22 }: { valores: number[]; largura?: number; altura?: number }) {
  const max = Math.max(...valores, 0);
  if (max <= 0) return <span className="text-xs text-slate-300">—</span>;
  const n = valores.length, b = largura / n;
  return (
    <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} aria-hidden className="inline-block align-middle">
      {valores.map((v, i) => {
        const h = Math.max(v > 0 ? 1.5 : 0, (v / max) * (altura - 2));
        return <rect key={i} x={i * b + 0.5} y={altura - h} width={Math.max(1, b - 1.5)} height={h} rx={1} fill={i === n - 1 ? "#257de0" : "#93c5fd"} />;
      })}
    </svg>
  );
}

/** Cor de calor (0 a 1) para a matriz cliente x mês. */
export function corCalor(f: number) {
  if (f <= 0) return "transparent";
  const a = 0.12 + Math.min(1, f) * 0.78;
  return `rgba(37, 125, 224, ${a.toFixed(2)})`;
}
