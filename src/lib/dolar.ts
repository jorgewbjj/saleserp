import { prisma } from "./db";
import { hojeBR } from "./datas";

/** Busca o dólar comercial (venda) numa fonte pública. Tenta a AwesomeAPI e depois a PTAX do Banco Central. */
export async function buscarDolar(f: typeof fetch = fetch): Promise<{ valor: number; fonte: string } | null> {
  const pegar = async (url: string) => {
    const r = await f(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" }, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const valido = (v: number) => Number.isFinite(v) && v > 1 && v < 50;

  try {
    const j = await pegar("https://economia.awesomeapi.com.br/json/last/USD-BRL");
    const v = Number(j?.USDBRL?.ask ?? j?.USDBRL?.bid);
    if (valido(v)) return { valor: v, fonte: "awesomeapi" };
  } catch (e) {
    console.warn("[dolar] AwesomeAPI falhou:", (e as Error).message);
  }

  try {
    const fim = new Date();
    const ini = new Date(fim.getTime() - 10 * 86_400_000);
    const mdy = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}-${d.getUTCFullYear()}`;
    const url =
      "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@i,dataFinalCotacao=@f)" +
      `?@i='${mdy(ini)}'&@f='${mdy(fim)}'&$format=json&$orderby=dataHoraCotacao%20desc&$top=1`;
    const j = await pegar(url);
    const v = Number(j?.value?.[0]?.cotacaoVenda);
    if (valido(v)) return { valor: v, fonte: "bcb-ptax" };
  } catch (e) {
    console.warn("[dolar] PTAX falhou:", (e as Error).message);
  }
  return null;
}

let emAndamento: Promise<boolean> | null = null;
let ultimaTentativa = 0;

/** Usado pela página: tenta no máximo a cada 5 minutos, para não insistir quando a fonte está fora. */
export function atualizarDolarSeLiberado() {
  if (Date.now() - ultimaTentativa < 5 * 60 * 1000) return;
  void atualizarDolar();
}

/** Grava a cotação de hoje. Se a fonte falhar, nada muda e o último valor continua valendo. */
export function atualizarDolar(): Promise<boolean> {
  emAndamento ??= (async () => {
    ultimaTentativa = Date.now();
    try {
      const c = await buscarDolar();
      if (!c) return false;
      const data = hojeBR();
      const valor = Math.round(c.valor * 10_000) / 10_000;
      await prisma.cotacaoDolar.upsert({
        where: { data },
        create: { data, valor, fonte: c.fonte },
        update: { valor, fonte: c.fonte },
      });
      return true;
    } catch (e) {
      console.warn("[dolar] erro ao gravar:", (e as Error).message);
      return false;
    } finally {
      emAndamento = null;
    }
  })();
  return emAndamento;
}

const HORA = 60 * 60 * 1000;

/** Atualiza logo após subir o servidor e depois de hora em hora. */
export function iniciarAgendadorDolar() {
  const g = globalThis as { __agendadorDolar?: boolean };
  if (g.__agendadorDolar || process.env.DOLAR_AUTOMATICO === "0") return;
  g.__agendadorDolar = true;
  setTimeout(() => void atualizarDolar(), 20_000).unref?.();
  setInterval(() => void atualizarDolar(), HORA).unref?.();
}

export const NOME_FONTE_DOLAR: Record<string, string> = {
  awesomeapi: "automático",
  "bcb-ptax": "automático (PTAX)",
  relatorio: "do relatório",
  manual: "digitado",
};
