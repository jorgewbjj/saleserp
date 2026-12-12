import { comEscopo, ESCOPO_SISTEMA, prisma } from "./db";
import { dadosPainel } from "./painel";
import { chave } from "./dias-uteis";
import { diasUteisPorMes, linhasSugestao, type MesBase } from "./metas-sugestao";

/** Dados do ano base: Relatório 12 (com Filial 2) > fechamento das fotos > forecast do mês em andamento. */
export async function carregarSugestao(alvo: number, hoje: Date) {
  const baseAno = alvo - 1;
  const extras = new Set((await prisma.diaNaoUtil.findMany({ select: { data: true } })).map((d) => chave(d.data)));
  const [rel, fotos] = await comEscopo(ESCOPO_SISTEMA, async (tx) => Promise.all([
    tx.vendaMensal.groupBy({ by: ["mes"], _sum: { valor: true }, where: { ano: baseAno } }),
    tx.historicoMensal.findMany({ where: { ano: baseAno, faturado: { not: null } } }),
  ]));
  const anoHoje = hoje.getUTCFullYear(), mesHoje = hoje.getUTCMonth() + 1;
  const base: MesBase[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const emAndamento = baseAno === anoHoje && mes === mesHoje;
    if (baseAno > anoHoje || (baseAno === anoHoje && mes > mesHoje)) { base.push({ faturado: null, fonte: null }); continue; }
    if (emAndamento) {
      // Mês ainda aberto: usa o forecast (mesmo número da Programação)
      const { painel } = await dadosPainel(ESCOPO_SISTEMA, baseAno, mes, hoje);
      const v = painel.forecastMelhor ?? painel.forecast;
      base.push(v ? { faturado: v, fonte: "forecast" } : { faturado: null, fonte: null });
      continue;
    }
    const r = rel.find((x) => x.mes === mes);
    const f = fotos.find((x) => x.mes === mes);
    if (r && Number(r._sum.valor) > 0) base.push({ faturado: Number(r._sum.valor), fonte: "relatorio" });
    else if (f) base.push({ faturado: Number(f.faturado), fonte: "fotos" });
    else base.push({ faturado: null, fonte: null });
  }
  return { baseAno, linhas: linhasSugestao(base, diasUteisPorMes(baseAno, extras), diasUteisPorMes(alvo, extras)) };
}
