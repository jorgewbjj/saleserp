/**
 * Quando o servidor é atualizado (deploy automático a cada push no main), uma tela que já estava
 * aberta no navegador continua com o código antigo. Ao clicar num botão que chama o servidor,
 * o Next responde "Server Action ... was not found on the server". A saída é recarregar a página.
 */
export function eErroDeVersaoAntiga(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return /Server Action .* was not found on the server|Failed to find Server Action|failed-to-find-server-action/i.test(msg);
}

const CHAVE = "hanier_recarregou_versao";

/** Recarrega a página, mas só uma vez a cada 30s (evita ficar em loop se o erro for outro). */
export function recarregarUmaVez(): boolean {
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) || 0);
    if (Date.now() - ultima < 30_000) return false;
    sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch {
    // sem sessionStorage: recarrega mesmo assim
  }
  window.location.reload();
  return true;
}
