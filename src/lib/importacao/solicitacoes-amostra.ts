import type { LinhaPos } from "./pdf";
import { lerValorBR } from "./texto";

/**
 * "Relatório de solicitações de amostra" (uma linha por produto de cada solicitação).
 * Cabeçalho: NRO | DATA | CLIENTE | SOLICITANTE | PRODUTO | QTDE | RESULTADO | DATA | VALI.
 * Linha:     "000346 07/07/2026 APUCARANA SANDRO CO 2037 E 5,00 AN-CLIENTE TESTANDO 30/11/2026 25/11/2026"
 * Solicitação ainda sem resultado vem com RESULTADO e a DATA do resultado vazios.
 * A última página traz o resumo: quantidade de linhas por resultado e a soma das quantidades.
 */

export interface SolicitacaoAmostra {
  numero: string;
  data: string; // AAAA-MM-DD
  cliente: string; // nome curto, como no outro sistema
  solicitante: string | null;
  produto: string;
  quantidade: number;
  resultado: string | null; // ex.: "AN-CLIENTE TESTANDO"
  dataResultado: string | null;
  validade: string | null;
}
export interface RelatorioSolicitacoes {
  formato: "SOLICITACOES";
  periodoInicio: string | null; periodoFim: string | null; base: string | null;
  representante: string | null;
  itens: SolicitacaoAmostra[];
  /** Resumo do fim do relatório, para conferir a leitura */
  resumo: { linhas: number | null; quantidade: number | null };
}

export class ErroSolicitacoes extends Error {}

const RE_DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const RE_QTDE = /^\d{1,3}(\.\d{3})*,\d+$|^\d+,\d+$/;
const iso = (d: string) => { const [dd, mm, aa] = d.split("/"); return `${aa}-${mm}-${dd}`; };

/** O relatório é deste formato? (o título diz "SOLICITAÇÕES DE AMOSTRA") */
export function ehRelatorioSolicitacoes(paginas: LinhaPos[][]): boolean {
  return paginas.slice(0, 1).some((p) => p.slice(0, 12).some((l) => /SOLICITA[CÇ][OÕ]ES DE AMOSTRA/i.test(l.map((i) => i.s).join(" "))));
}

export function lerRelatorioSolicitacoes(paginas: LinhaPos[][]): RelatorioSolicitacoes {
  const r: RelatorioSolicitacoes = { formato: "SOLICITACOES", periodoInicio: null, periodoFim: null, base: null, representante: null, itens: [], resumo: { linhas: null, quantidade: null } };
  // Início de cada coluna (x), tirado do cabeçalho
  let col: { data: number; cliente: number; solicitante: number; produto: number; qtdeFim: number; dataRes: number; validade: number } | null = null;
  let resumoLinhas = 0, temResumo = false;

  for (const linhas of paginas) {
    for (const l of linhas) {
      const texto = l.map((i) => i.s).join(" ");
      const per = texto.match(/DE (\d{2}\/\d{2}\/\d{4}) A (\d{2}\/\d{2}\/\d{4})/);
      if (per) { r.periodoInicio ??= iso(per[1]); r.periodoFim ??= iso(per[2]); }
      const base = texto.match(/BASE:\s*(\d{2}\/\d{2}\/\d{4})/);
      if (base) r.base ??= iso(base[1]);
      const rep = texto.match(/REPRESENTANTE:\s*(.+)$/);
      if (rep) { r.representante ??= rep[1].trim(); continue; }

      if (l[0]?.s === "NRO" && l.some((i) => i.s === "PRODUTO")) {
        const x = (nome: string, n = 0) => l.filter((i) => i.s === nome)[n];
        const qt = x("QTDE"), datas = l.filter((i) => i.s === "DATA");
        if (!x("CLIENTE") || !x("SOLICITANTE") || !qt || datas.length < 1) continue;
        col = {
          data: datas[0].x, cliente: x("CLIENTE").x, solicitante: x("SOLICITANTE").x, produto: x("PRODUTO").x, qtdeFim: qt.xf,
          dataRes: datas[1]?.x ?? Number.POSITIVE_INFINITY, validade: l.find((i) => /^VALI/.test(i.s))?.x ?? Number.POSITIVE_INFINITY,
        };
        continue;
      }
      if (!col || l.length < 4) continue;

      // Linha de solicitação: número + data
      if (/^\d{4,}$/.test(l[0].s) && l[0].x < col.data && RE_DATA.test(l[1].s)) {
        const cliente: string[] = [], solicitante: string[] = [], produto: string[] = [], resultado: string[] = [];
        let quantidade: number | null = null, dataResultado: string | null = null, validade: string | null = null;
        for (const it of l.slice(2)) {
          if (quantidade === null && RE_QTDE.test(it.s) && Math.abs(it.xf - col.qtdeFim) < 8) { quantidade = lerValorBR(it.s) ?? 0; continue; }
          if (quantidade !== null && RE_DATA.test(it.s)) {
            // Data do resultado x validade: a mais perto do início de cada coluna
            if (Math.abs(it.x - col.validade) < Math.abs(it.x - col.dataRes)) validade = iso(it.s); else dataResultado = iso(it.s);
            continue;
          }
          if (quantidade !== null) resultado.push(it.s);
          else if (it.x < col.solicitante - 4) cliente.push(it.s);
          else if (it.x < col.produto - 4) solicitante.push(it.s);
          else produto.push(it.s);
        }
        const junta = (a: string[]) => a.join(" ").replace(/\s+/g, " ").trim();
        if (quantidade === null || !produto.length || !cliente.length) continue;
        r.itens.push({
          numero: l[0].s, data: iso(l[1].s), cliente: junta(cliente), solicitante: junta(solicitante) || null,
          produto: junta(produto), quantidade, resultado: junta(resultado) || null, dataResultado, validade,
        });
        continue;
      }
    }
  }

  // Resumo (última página): "<n sem resultado> <soma das quantidades>" e depois "<RESULTADO> <n>" para cada resultado
  const ultima = paginas[paginas.length - 1] ?? [];
  for (const l of ultima) {
    const t = l.map((i) => i.s);
    if (t.length === 2 && /^\d+$/.test(t[0]) && RE_QTDE.test(t[1]) && r.resumo.quantidade === null) {
      r.resumo.quantidade = lerValorBR(t[1]); resumoLinhas += Number(t[0]); temResumo = true;
    } else if (temResumo && t.length === 2 && !/^\d+$/.test(t[0]) && /^\d+$/.test(t[1])) {
      resumoLinhas += Number(t[1]);
    }
  }
  if (temResumo) r.resumo.linhas = resumoLinhas;

  if (!col) throw new ErroSolicitacoes("Não achei o cabeçalho (NRO / DATA / CLIENTE / PRODUTO / QTDE). Confira se é o relatório de solicitações de amostra.");
  if (!r.itens.length) throw new ErroSolicitacoes("Achei o cabeçalho, mas nenhuma solicitação de amostra.");
  return r;
}

/** Situação da amostra a partir do texto do RESULTADO. Sem resultado = enviada. */
export function situacaoDoResultado(resultado: string | null): { status: "ENVIADA" | "EM_TESTE" | "APROVADA" | "REPROVADA" | "SEM_RETORNO"; reconhecido: boolean } {
  if (!resultado) return { status: "ENVIADA", reconhecido: true };
  const t = resultado.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  if (/REPROV|NAO APROV|NEGATIV|NAO GOST|DESCART|RECUS/.test(t)) return { status: "REPROVADA", reconhecido: true };
  if (/APROV|POSITIV|COMPROU|FECHOU/.test(t)) return { status: "APROVADA", reconhecido: true };
  if (/SEM RETORNO|SEM RESPOSTA|NAO RESPOND|NAO TESTOU|DESIST/.test(t)) return { status: "SEM_RETORNO", reconhecido: true };
  if (/TESTANDO|TESTE|ANALISE|ANALIS|ANDAMENTO|AGUARD/.test(t)) return { status: "EM_TESTE", reconhecido: true };
  return { status: "EM_TESTE", reconhecido: false };
}

/** Texto do resultado para mostrar: tira o código da frente ("AN-CLIENTE TESTANDO" → "Cliente testando"). */
export function textoResultado(resultado: string | null): string | null {
  if (!resultado) return null;
  const s = resultado.replace(/^[A-Z]{1,3}\s*-\s*/, "").trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : null;
}
