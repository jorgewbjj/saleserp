import { faturadoPorDiaRelatorio } from "./relatorio-faturado";
import { comEscopo, prisma, type Escopo } from "./db";
import { chave, ehDiaUtil, feriadosNacionais } from "./dias-uteis";
import { iso, somarDias } from "./datas";
import { nomeCliente } from "@/lib/nome-curto";

/**
 * Dados da página inicial "Programação" (equivale à foto diária):
 * pessoas (vendedores e técnicos) visíveis no escopo, agenda da semana,
 * faturado de cada dia, programado a faturar, dólar e aniversariantes.
 */
export interface ItemAgenda { id: string; descricao: string; assunto: string | null; clienteId: string | null }

export async function dadosProgramacao(escopo: Escopo, segunda: Date, hoje: Date) {
  const sexta = somarDias(segunda, 4);
  const sabado = somarDias(segunda, 5);
  const dias = [0, 1, 2, 3, 4].map((i) => somarDias(segunda, i));

  const extras = await prisma.diaNaoUtil.findMany({ where: { data: { gte: segunda, lte: sexta } } });
  const extrasMap = new Map(extras.map((e) => [chave(e.data), e.descricao]));
  const extrasSet = new Set(extrasMap.keys());
  const infoDias = dias.map((d) => {
    const k = chave(d);
    const feriado = feriadosNacionais(d.getUTCFullYear()).get(k) ?? extrasMap.get(k) ?? null;
    return { data: d, chave: k, util: ehDiaUtil(d, extrasSet), feriado, hoje: k === iso(hoje) };
  });

  const [cotacao, pessoas] = await Promise.all([
    prisma.cotacaoDolar.findFirst({ where: { data: { lte: hoje } }, orderBy: { data: "desc" } }),
    prisma.vendedor.findMany({
      where: { ativo: true, ...(escopo.tudo ? {} : { id: { in: escopo.vendedorIds } }) },
      orderBy: [{ tipo: "asc" }, { ordem: "asc" }, { nome: "asc" }],
      select: { id: true, nome: true, codigo: true, tipo: true },
    }),
  ]);

  return comEscopo(escopo, async (tx) => {
    const [agenda, fatDias, programado, contatos, clientes] = await Promise.all([
      tx.agendaVisita.findMany({
        where: { data: { gte: segunda, lt: sabado } },
        orderBy: { criadoEm: "asc" },
        select: { id: true, data: true, pessoaId: true, descricao: true, assunto: true, clienteId: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
      }),
      tx.notaFiscal.groupBy({ by: ["dataEmissao"], _sum: { valorTotal: true }, where: { dataEmissao: { gte: segunda, lt: sabado } } }),
      tx.programacao.findMany({
        // Do mês corrente em diante: inclui atrasados (data passou e ainda não faturou)
        where: { status: "PREVISTO", dataPrevista: { gte: new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)) } },
        orderBy: { dataPrevista: "asc" },
        take: 60,
        include: { cliente: { select: { razaoSocial: true, nomeCurto: true } }, vendedor: { select: { nome: true } } },
      }),
      tx.contato.findMany({
        where: { aniversario: { not: null }, cliente: { id: { not: "" } } }, // join força o RLS do cliente
        select: { nome: true, cargo: true, aniversario: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
      }),
      tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeCurto: true }, orderBy: { razaoSocial: "asc" }, take: 2000 }),
    ]);

    // Agenda indexada por pessoa + dia
    const celulas: Record<string, ItemAgenda[]> = {};
    for (const a of agenda) {
      const k = `${a.pessoaId}|${chave(a.data)}`;
      (celulas[k] ??= []).push({ id: a.id, descricao: a.cliente ? nomeCliente(a.cliente) : a.descricao, assunto: a.assunto, clienteId: a.clienteId });
    }

    const faturadoDia = new Map(fatDias.map((f) => [chave(f.dataEmissao), Number(f._sum.valorTotal ?? 0)]));
    // Sem notas: faturado do dia = diferença entre relatórios diários de vendas (empresa toda)
    if (!faturadoDia.size && escopo.tudo) {
      for (const [d, v] of await faturadoPorDiaRelatorio(tx, segunda, somarDias(segunda, 7))) {
        // Relatório de sábado/domingo entra na sexta
        const k = d > chave(sexta) ? chave(sexta) : d;
        faturadoDia.set(k, (faturadoDia.get(k) ?? 0) + v);
      }
    }

    // Aniversariantes da semana (compara só dia/mês)
    // Semana inteira (segunda a domingo): quem faz aniversário no fim de semana também aparece
    const mmddSemana = new Map([0, 1, 2, 3, 4, 5, 6].map((i) => somarDias(segunda, i)).map((d) => [chave(d).slice(5), d]));
    const aniversariantes = contatos
      .filter((c) => c.aniversario && mmddSemana.has(chave(c.aniversario).slice(5)))
      .map((c) => ({ nome: c.nome, cargo: c.cargo, empresa: nomeCliente(c.cliente), dia: mmddSemana.get(chave(c.aniversario!).slice(5))! }))
      .sort((a, b) => a.dia.getTime() - b.dia.getTime() || a.nome.localeCompare(b.nome));
    const mmddHoje = chave(hoje).slice(5);
    const aniversariantesHoje = contatos
      .filter((c) => c.aniversario && chave(c.aniversario).slice(5) === mmddHoje)
      .map((c) => ({ nome: c.nome, cargo: c.cargo, empresa: nomeCliente(c.cliente) }))
      .sort((a, b) => a.nome.localeCompare(b.nome));

    return {
      dias: infoDias,
      pessoas,
      celulas,
      faturadoDia,
      faturadoSemana: [...faturadoDia.values()].reduce((s, v) => s + v, 0),
      programado: programado.map((p) => ({
        id: p.id, cliente: nomeCliente(p.cliente), vendedor: p.vendedor?.nome ?? null, data: p.dataPrevista, valor: Number(p.valor),
      })),
      dolar: cotacao ? { data: cotacao.data, valor: Number(cotacao.valor), fonte: cotacao.fonte, atualizadoEm: cotacao.atualizadoEm } : null,
      aniversariantes,
      aniversariantesHoje,
      nomesClientes: clientes.map(nomeCliente).sort((a, b) => a.localeCompare(b)),
      clientes: clientes.map((c) => ({ id: c.id, nome: nomeCliente(c), completo: c.razaoSocial })).sort((a, b) => a.nome.localeCompare(b.nome)),
    };
  });
}
