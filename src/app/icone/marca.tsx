/** Símbolo "S" da marca para os ícones PNG do aplicativo (fundo azul até a borda, para o celular recortar). */
export function SimboloApp({ tam, margem = 0.12 }: { tam: number; margem?: number }) {
  const s = tam * (1 - margem * 2);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#2150E8" }}>
      <svg width={s} height={s} viewBox="0 0 64 64">
        <path d="M41 18H26a7 7 0 0 0 0 14h12a7 7 0 0 1 0 14H23" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M36 18H41" fill="none" stroke="#10B981" strokeWidth="7" strokeLinecap="round" />
      </svg>
    </div>
  );
}
