/**
 * Tela de "carregando" que aparece na hora em que se clica numa página do menu,
 * enquanto o servidor monta os números. Sem ela o navegador ficava parado na
 * página antiga até tudo ficar pronto, e parecia que o clique não tinha pegado.
 * Também libera o Next a pré-carregar o esqueleto das páginas do menu.
 */
export default function Carregando() {
  const bloco = "animate-pulse rounded-lg bg-slate-200/70";
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="space-y-2">
        <div className={`${bloco} h-7 w-56`} />
        <div className={`${bloco} h-4 w-80 max-w-full`} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-2">
            <div className={`${bloco} h-3 w-20`} />
            <div className={`${bloco} h-6 w-28`} />
          </div>
        ))}
      </div>
      <div className="card space-y-3">
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={`${bloco} h-4`} style={{ width: `${95 - i * 7}%` }} />)}
      </div>
    </div>
  );
}
