export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { iniciarAgendadorDolar } = await import("./lib/dolar");
    iniciarAgendadorDolar();
    const { iniciarTelegram } = await import("./lib/telegram/bot");
    iniciarTelegram();
  }
}
