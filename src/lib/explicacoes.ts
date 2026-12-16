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
  sugestaoMeta: (b: number, a: number) => `Meta sugerida do mês = faturado do mês em ${b} ÷ dias úteis do mês em ${b} × dias úteis do mesmo mês em ${a} × (1 + crescimento).\nMantém o ritmo diário de ${b}; só o calendário muda, mais o crescimento. Arredondada ao milhar.`,
  sugestaoBase: (b: number) => `Faturado do mês em ${b}: Relatório 12 (sem IPI, matriz + Filial 2).\nSem relatório no mês: fechamento das fotos diárias.\nMês ainda em andamento: forecast do mês (o mesmo da Programação).`,
  sugestaoDU: "Dias úteis: seg–sex, menos feriados nacionais, Carnaval, Corpus Christi, 20/11 (desde 2026) e dias marcados como não úteis.\nMês do ano que vem sem dias não úteis lançados repete os do mesmo mês do ano anterior (ex.: férias coletivas de dezembro).",
  meta: (mes: string) => `Meta da empresa para ${mes} (tela Metas). Quem vê só parte da carteira: soma das metas dos seus vendedores para ${mes}.`,
  diasUteis: "Dias úteis passados no mês (do dia 1 até a última data base do relatório) / dias úteis do mês inteiro.\nSeg–sex, menos feriados nacionais, Carnaval, Corpus Christi e dias marcados como não úteis.",
  faturado: (mes: string) => `Soma de ${mes}, do dia 1 até a última data base importada do Relatório 12 (vendas por produto, sem IPI), já com a Filial 2 (Elian).\nSem relatório em ${mes}: valor da última foto diária de ${mes}.`,
  atingido: "Atingido = Faturado ÷ Meta.\nProgramado não conta.",
  separado: (nome: string) => `Parte do faturado que veio do Relatório 12 da ${nome}. Já está somada no Faturado acima.`,
  separadoPct: (nome: string) => `Faturado ${nome} ÷ Meta.`,
  programado: (mes: string) => `Soma dos pedidos em aberto com data prevista em ${mes}, incluindo os atrasados de dias anteriores de ${mes} (valor sem IPI; todos os pedidos do relatório de pedidos em aberto, inclusive os BAIXADO).\nNão conta como atingido.`,
  total: "Total = Faturado + Programado.\nSó visão: o atingido continua sendo só o faturado.",
  totalPct: "Total (faturado + programado) ÷ Meta.",
  forecastAuto: "Faturado do mês até hoje ÷ fração do mês que costuma estar faturada com os mesmos dias úteis passados (curva das fotos diárias de 2022 até o último mês fechado).\nNo começo do mês mistura com o ritmo por dia útil dos 12 últimos meses fechados (sem dezembro) × sazonalidade do mês. Nunca fica abaixo do faturado.",
  forecastAutoValor: "Forecast automático (curva dos dias úteis). Pare o mouse 1 s ou toque para ver o cálculo manual: faturado ÷ d.u. passados × d.u. do mês.",
  forecastPct: "Forecast ÷ Meta.",
  forecastManual: (mes: string) => `Último forecast manual informado numa foto diária de ${mes} (data ao lado).`,
  estimativa: "Estimativa = (Forecast auto + Forecast manual) ÷ 2.",
  falta: "Falta = Meta do mês − Faturado do mês até hoje (nunca negativo).",
  necessario: (mes: string) => `Falta para a meta ÷ dias úteis que ainda restam em ${mes}, a partir de hoje.`,
  variacaoMes: (mes: string, ant: string) => `Variação = valor de ${mes} ÷ valor de ${ant} − 1.\n"novo" = não teve venda em ${ant}.`,
  variacaoPeriodo: (per: string, ant: string) => `Variação = valor de ${per} ÷ valor de ${ant} (os mesmos nº de meses imediatamente antes) − 1.\n"novo" = não teve venda em ${ant}.`,
  precoMedio: (per: string) => `Preço médio = valor vendido em ${per} ÷ quantidade vendida em ${per} (Relatório 12, sem IPI).`,
  mlrPonderado: (per: string) => `MLR (margem %) da tabela de preço na última data base importada, média ponderada pelo valor vendido em ${per} de cada cliente × produto.`,
  mlrItem: "MLR (margem %) do cliente × produto na tabela de preço da última data base importada (hoje, não histórico).",
  fatPlanejamento: (ano: number, ultimo: boolean) => `Faturado do cliente em ${ano}${ultimo ? " até a última data base importada" : ""} no Relatório 12 (sem IPI, matriz + Filial 2).\nClientes do mesmo grupo (Clientes > Grupos) somados.`,
  crescPlanejamento: (per: string, atual: number, ant: number, grupo: string | null) => `Crescimento = compras de ${per}/${atual} ÷ compras de ${per}/${ant} − 1 (os mesmos meses nos dois anos${per.endsWith("dez") ? "" : "; o mês corrente ainda não entra"}).\nRelatório 12, sem IPI, matriz + Filial 2.${grupo ? `\nGrupo ${grupo}: soma de todas as razões sociais do grupo.` : ""}\n"novo" = não comprou em ${per}/${ant}.`,
  margemPlanejamento: (ano: number, grupo: string | null) => `MLR = margem total do cliente: MLR (margem %) mais recente de cada produto do cliente (última data base em que o produto apareceu para ele no Relatório 12), média ponderada pelo valor que o cliente comprou de cada produto em ${ano} (Relatório 12, sem IPI).${grupo ? `\nGrupo ${grupo}: todas as razões sociais do grupo juntas.` : ""}\n"—" = sem compra em ${ano} ou sem MLR na tabela.`,
  ordemFatPlanejamento: (a: number, b: number) => `Clientes do maior para o menor faturado em ${a} (Relatório 12, sem IPI, matriz + Filial 2; grupo somado).\nEmpate (ex.: sem compra em ${a}): vale o faturado de ${b}, depois o nome.\nAgrupado por vendedor, a ordem vale dentro de cada vendedor.`,
  clientesPlanejamento: (a: number, b: number) => `Cartões na lista com os filtros: todo cliente que aparece no Relatório 12 em ${a} ou ${b}, mais quem já tem estratégia.\nUm grupo de clientes (Clientes > Grupos) conta como 1.`,
  crescCliente: (per: string, ant: string, grupo: string | null) => `Crescimento = compras de ${per} ÷ compras de ${ant} − 1 (12 meses completos; o mês atual não entra).\nRelatório 12, sem IPI, matriz + Filial 2.${grupo ? `\nGrupo ${grupo}: soma de todas as razões sociais do grupo.` : ""}\n"novo" = não comprou em ${ant}.`,
  abcClasses: "A: clientes que somam os primeiros 80% do faturamento do período (o que cruza os 80% entra na A).\nB: até 95%. C: os últimos 5%.\nUm grupo de clientes (Clientes > Grupos) conta como 1.",
  abcValor: (per: string) => `Faturado do cliente em ${per} no Relatório 12 (sem IPI, matriz + Filial 2).\nClientes do mesmo grupo somados.`,
  abcPart: (per: string) => `Faturado do cliente em ${per} ÷ faturado de todos os clientes em ${per}.`,
  abcAcum: (per: string) => `Soma de ${per} deste cliente e de todos acima dele no ranking ÷ faturado de todos os clientes em ${per}.`,
  abcClassePart: (c: string, per: string) => `Soma de ${per} dos clientes da classe ${c} ÷ faturado de todos os clientes em ${per}.`,
  abcClasseQtd: (per: string) => `Nº de clientes da classe A ÷ nº de clientes que compraram em ${per}.`,
  abcCresc: (per: string, ant: string) => `Crescimento = faturado de ${per} ÷ faturado de ${ant} (mesmos meses, 1 ano antes) − 1.\nClientes do mesmo grupo somados. "novo" = não comprou em ${ant}.`,
} as const;
