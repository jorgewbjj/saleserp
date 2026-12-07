/** Situação do bot dentro do processo (mostrada na tela Telegram). */
export interface EstadoBot {
  rodando: boolean;
  usuarioBot: string | null;
  nomeBot: string | null;
  ultimoContato: Date | null;
  ultimoErro: string | null;
}

const g = globalThis as unknown as { __estadoTelegram?: EstadoBot };
export const estadoBot: EstadoBot = (g.__estadoTelegram ??= {
  rodando: false, usuarioBot: null, nomeBot: null, ultimoContato: null, ultimoErro: null,
});
