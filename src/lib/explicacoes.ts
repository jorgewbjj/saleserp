/**
 * Textos curtos de "como é calculado" usados nas dicas (data-dica) das telas.
 * Mantenha fiel ao código: se mudar uma regra de cálculo, ajuste o texto aqui.
 */
/**
 * Atributos para um elemento ganhar a explicação (mouse parado no PC, toque no celular).
 * `<span {...dica("Faturado ÷ meta.")}>`; `dica(texto, true)` tira o sublinhado pontilhado (bom em tabelas).
 */
export const dica = (texto: string, leve = false) =>
  leve ? { "data-dica": texto, "data-dica-leve": "" } : { "data-dica": texto };

export const EXPLICA = {
  meta: "Meta da empresa no mês (tela Metas). Quem vê só parte da carteira: soma das metas dos seus vendedores.",
  diasUteis: "Dias úteis passados (até a última data base do relatório) / dias úteis do mês.\nSeg–sex, menos feriados nacionais, Carnaval, Corpus Christi e dias marcados como não úteis.",
  faturado: "Soma do mês no Relatório 12 (vendas por produto, sem IPI), na última data base importada, já com a Filial 2 (Elian).\nSem relatório no mês: valor da última foto diária.",
  atingido: "Atingido = Faturado ÷ Meta.\nProgramado não conta.",
  separado: (nome: string) => `Parte do faturado que veio do Relatório 12 da ${nome}. Já está somada no Faturado acima.`,
  separadoPct: (nome: string) => `Faturado ${nome} ÷ Meta.`,
  programado: "Soma dos pedidos em aberto previstos para este mês (sem IPI; BAIXADO fica de fora).\nNão conta como atingido.",
  total: "Total = Faturado + Programado.\nSó visão: o atingido continua sendo só o faturado.",
  totalPct: "Total (faturado + programado) ÷ Meta.",
  forecastAuto: "Faturado ÷ fração do mês que costuma estar faturada neste ponto (curva histórica por dias úteis).\nNo começo do mês mistura com o ritmo dos últimos 12 meses × sazonalidade. Nunca fica abaixo do faturado.",
  forecastAutoValor: "Forecast automático (curva dos dias úteis). Pare o mouse 1 s ou toque para ver o cálculo manual: faturado ÷ d.u. passados × d.u. do mês.",
  forecastPct: "Forecast ÷ Meta.",
  forecastManual: "Último forecast manual informado na foto diária deste mês (data ao lado).",
  estimativa: "Estimativa = (Forecast auto + Forecast manual) ÷ 2.",
  falta: "Falta = Meta − Faturado (nunca negativo).",
  necessario: "Falta para a meta ÷ dias úteis que ainda restam no mês.",
  variacaoMes: "Variação = valor deste mês ÷ valor do mês anterior − 1.\n\"novo\" = não comprou no mês anterior.",
  variacaoPeriodo: "Variação = valor do período ÷ valor do período anterior de mesmo tamanho − 1.\n\"novo\" = não vendeu no período anterior.",
  precoMedio: "Preço médio = valor vendido ÷ quantidade (Relatório 12, sem IPI).",
  mlrPonderado: "MLR (margem %) da última data base do relatório, média ponderada pelo valor vendido de cada cliente × produto.",
  mlrItem: "MLR (margem %) do cliente × produto na última data base do relatório.",
} as const;
