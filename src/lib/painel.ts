import { comEscopo, prisma, type Escopo } from "@/lib/db";
import { diasUteisDoMes, chave } from "@/lib/dias-uteis";
import { calcularPainel } from "@/lib/indicadores";
import { faturadoMesRelatorio, faturadoSeparadoMes } from "@/lib/relatorio-faturado";
import { historicoForecast, projetar } from "@/lib/forecast";
import { nomeCliente } from "@/lib/nome-curto";

/** Dados do painel do mês, sempre filtrados pelo escopo do usuário (RLS). */
export async function dadosPainel(escopo: Escopo, ano: number, mes: number, hoje: Date) {
  const inicio = new Date(Date.UTC(ano, mes - 1, 1));
  const fim = new Date(Date.UTC(ano, mes, 1));
  const extras = new Set(
    (await prisma.diaNaoUtil.findMany({ where: { data: { gte: inicio, lt: fim } } })).map((d) => chave(d.data)),
  );
  const ate = hoje < fim ? hoje : new Date(fim.getTime() - 86_400_000);
  const dias = diasUteisDoMes(ano, mes, ate, extras);

  return comEscopo(escopo, async (tx) => {
    const [fat, prog, metas, vendedores, porVendedor, progPorCliente] = await Promise.all([
      tx.notaFiscal.aggregate({ _sum: { valorTotal: true }, where: { dataEmissao: { gte: inicio, lt: fim } } }),
      tx.programacao.aggregate({ _sum: { valor: true }, where: { status: "PREVISTO", dataPrevista: { gte: inicio, lt: fim } } }),
      tx.meta.findMany({ where: { ano, mes } }),
      tx.vendedor.findMany({ select: { id: true, nome: true } }),
      tx.notaFiscal.groupBy({ by: ["vendedorId"], _sum: { valorTotal: true }, where: { dataEmissao: { gte: inicio, lt: fim } } }),
      tx.programacao.findMany({
        where: { status: "PREVISTO", dataPrevista: { gte: inicio, lt: fim } },
        include: { cliente: { select: { razaoSocial: true, nomeCurto: true } } },
        orderBy: { dataPrevista: "asc" },
      }),
    ]);

    // Quem vê tudo usa a meta da empresa; quem vê parte soma as metas dos seus vendedores
    const metaEmpresa = metas.find((m) => m.vendedorId === null);
    const metaVendedores = metas.filter((m) => m.vendedorId !== null);
    const meta = escopo.tudo && metaEmpresa
      ? Number(metaEmpresa.valor)
      : metaVendedores.reduce((s, m) => s + Number(m.valor), 0);

    let faturado = Number(fat._sum.valorTotal ?? 0);
    let programado = Number(prog._sum.valor ?? 0);
    let metaFinal = meta;
    let decorridos = dias.decorridos;
    let fonte: "relatorio" | "notas" | "fotos" = "notas";
    let dataFonte: Date | null = null;
    let porVend = porVendedor.map((r) => ({ vendedorId: r.vendedorId, valor: Number(r._sum.valorTotal ?? 0) }));

    // Fonte principal: Relatório de vendas por produto (valores faturados)
    const rel = await faturadoMesRelatorio(tx, ano, mes);
    if (rel) {
      fonte = "relatorio";
      faturado = rel.valor;
      dataFonte = rel.base;
      if (rel.base) decorridos = diasUteisDoMes(ano, mes, rel.base < ate ? rel.base : ate, extras).decorridos;
      porVend = (await tx.vendaMensal.groupBy({ by: ["vendedorId"], _sum: { valor: true }, where: { ano, mes } }))
        .map((r) => ({ vendedorId: r.vendedorId, valor: Number(r._sum.valor ?? 0) }));
    }

    // Sem notas no mês: a empresa usa a última foto diária do histórico
    if (escopo.tudo && faturado === 0) {
      const foto = await tx.historicoDiario.findFirst({ where: { data: { gte: inicio, lt: fim, lte: ate } }, orderBy: { data: "desc" } });
      if (foto) {
        fonte = "fotos";
        dataFonte = foto.data;
        faturado = Number(foto.faturado);
        if (programado === 0) programado = Number(foto.programado ?? 0);
        if (!metaFinal) metaFinal = Number(foto.meta ?? 0);
        decorridos = diasUteisDoMes(ano, mes, foto.data, extras).decorridos;
      }
    }

    const base = calcularPainel({
      meta: metaFinal,
      faturado,
      programado,
      diasUteisTotal: dias.total,
      diasUteisDecorridos: decorridos,
    });
    // Forecast automático pela curva de dias úteis (recalculado a cada dado novo).
    // Ritmo geral e forecast manual são da empresa: só entram para quem vê tudo.
    const hist = await historicoForecast(ano, mes);
    const prev = projetar({
      faturado, decorridos, total: dias.total, mes, curva: hist.curva,
      basePorDU: escopo.tudo ? hist.basePorDU : null,
      manual: escopo.tudo ? hist.manual?.valor ?? null : null,
    });
    const pctMeta = (v: number | null) => (v === null || !metaFinal ? null : v / metaFinal);
    // Relatório 12 à parte (filial): já está somado no faturado; mostra "dos quais" na Programação
    const separado = fonte === "relatorio" ? await faturadoSeparadoMes(tx, ano, mes) : [];
    const painel = {
      ...base,
      separado,
      forecast: prev.valor,
      forecastPct: pctMeta(prev.valor),
      linear: base.forecast,
      forecastManual: prev.manual,
      forecastManualPct: pctMeta(prev.manual),
      forecastManualData: escopo.tudo ? hist.manual?.data ?? null : null,
      forecastMelhor: prev.melhor,
      forecastMelhorPct: pctMeta(prev.melhor),
      fonte,
      dataFonte,
    };

    const nomes = new Map(vendedores.map((v) => [v.id, v.nome]));
    const metaPorVend = new Map(metaVendedores.map((m) => [m.vendedorId!, Number(m.valor)]));
    const ranking = porVend
      .filter((r) => r.vendedorId)
      .map((r) => {
        const faturado = r.valor;
        const metaV = metaPorVend.get(r.vendedorId!) ?? 0;
        return { nome: nomes.get(r.vendedorId!) ?? "?", faturado, meta: metaV, pct: metaV > 0 ? faturado / metaV : null };
      })
      .sort((a, b) => b.faturado - a.faturado);

    return {
      painel,
      ranking,
      programado: progPorCliente.map((p) => ({ cliente: nomeCliente(p.cliente), data: p.dataPrevista, valor: Number(p.valor) })),
    };
  });
}
