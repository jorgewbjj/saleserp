/**
 * Ferramentas de consulta que o Claude pode usar para responder perguntas livres no Telegram.
 * Regras de segurança:
 * - Nada de SQL livre: cada ferramenta é uma consulta fixa com parâmetros validados.
 * - Toda consulta roda em comEscopo(ctx.escopo): o RLS do banco limita à carteira do usuário.
 * - Cada ferramenta exige a mesma permissão da tela equivalente; margem só com "margem.ver".
 * Regras de negócio: atingido = faturado ÷ meta (programado nunca conta como atingido);
 * clientes, produtos e faturado por mês vêm do Relatório 12 (venda_mensal), valores sem IPI.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { comEscopo, prisma } from "../db";
import { dadosPainel } from "../painel";
import { chave } from "../dias-uteis";
import { somarDias } from "../datas";
import type { Permissao } from "../rbac";
import { aniversariantes, amostrasACobrar, type Contexto } from "./consultas";
import { esquemaLivre, rodarSql } from "./ia-sql";
import { melhores, notaBusca } from "./busca";
import { nomeCliente } from "../nome-curto";
import { FERRAMENTAS_PROIBIDAS, PERMISSOES_DE_VALORES, tirarValores } from "./sigilo";

const nomeDe = (c: { razaoSocial: string; nomeCurto: string | null } | undefined) => (c ? nomeCliente(c) : "?");

type Tx = Prisma.TransactionClient;
type Args = Record<string, unknown>;

const idx = (ano: number, mes: number) => ano * 12 + mes - 1;
const deIdx = (i: number) => ({ ano: Math.floor(i / 12), mes: (i % 12) + 1 });
const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function inteiro(v: unknown, min: number, max: number, padrao: number) {
  const n = typeof v === "number" ? Math.trunc(v) : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
}
const texto = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Período "AAAA-MM" a "AAAA-MM" (padrão: do início do ano até o mês atual). */
function lerPeriodo(a: Args, hoje: Date) {
  const ler = (s: unknown) => {
    const m = /^(\d{4})-(\d{1,2})$/.exec(texto(s, 7));
    return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? idx(Number(m[1]), Number(m[2])) : null;
  };
  const atual = idx(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1);
  let ate = ler(a.ate_mes) ?? atual;
  let de = ler(a.de_mes) ?? idx(deIdx(ate).ano, 1);
  if (de > ate) [de, ate] = [ate, de];
  if (ate - de > 35) de = ate - 35; // no máximo 36 meses
  const meses: number[] = [];
  for (let i = de; i <= ate; i++) meses.push(i);
  return { de, ate, meses, rotulo: `${fmtMes(de)} a ${fmtMes(ate)}` };
}
const fmtMes = (i: number) => { const m = deIdx(i); return `${m.ano}-${String(m.mes).padStart(2, "0")}`; };
const whereMeses = (meses: number[]): Prisma.VendaMensalWhereInput => ({ OR: meses.map((i) => deIdx(i)) });

/** Clientes (da carteira visível) parecidos com o texto: acentos, espaços e pontuação não importam. */
export async function acharClientes(tx: Tx, q: string, max = 10) {
  const todos = await tx.cliente.findMany({
    select: { id: true, razaoSocial: true, nomeFantasia: true, nomeCurto: true, codigo: true, cidade: true, uf: true, vendedor: { select: { nome: true } } },
  });
  return melhores(todos, (c) => notaBusca(q, c.razaoSocial, c.nomeFantasia, c.nomeCurto, c.codigo), max).map((x) => x.item);
}

/** Produtos parecidos com o texto (código ou descrição). */
async function acharProdutos(tx: Tx, q: string, max = 10) {
  const todos = await tx.produto.findMany({ select: { id: true, codigo: true, descricao: true } });
  return melhores(todos, (p) => notaBusca(q, p.descricao, p.codigo), max).map((x) => x.item);
}

/** Nome ou código do vendedor -> id (só quem vê tudo filtra por vendedor; os demais já estão na própria carteira). */
async function vendedorId(ctx: Contexto, nome: unknown) {
  const n = texto(nome, 60);
  if (!n || !ctx.escopo.tudo) return undefined;
  const v = await prisma.vendedor.findFirst({
    where: { OR: [{ nome: { equals: n, mode: "insensitive" } }, { codigo: { equals: n, mode: "insensitive" } }, { nome: { contains: n, mode: "insensitive" } }] },
    select: { id: true },
  });
  return v?.id ?? "inexistente";
}

interface Ferramenta {
  definicao: Anthropic.Beta.BetaTool;
  /** "acesso_total" = só para quem tem a opção de acesso total ligada pelo admin */
  permissao: Permissao | "acesso_total";
  executar: (ctx: Contexto, a: Args, hoje: Date) => Promise<unknown>;
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object" as const, properties, required, additionalProperties: false,
});
const PERIODO = {
  de_mes: { type: "string", description: "Mês inicial AAAA-MM (padrão: janeiro do ano do mês final)" },
  ate_mes: { type: "string", description: "Mês final AAAA-MM (padrão: mês atual)" },
};
const VENDEDOR = { vendedor: { type: "string", description: "Filtrar por vendedor (nome ou código). Opcional; só vale para quem vê a empresa toda." } };

const FERRAMENTAS: Ferramenta[] = [
  {
    permissao: "painel.ver",
    definicao: {
      name: "resumo_meta_mes",
      description: "Meta, faturado, atingido (faturado ÷ meta), programado, forecast e dias úteis de um mês, para a carteira do usuário (ou empresa, se ele vê tudo). Inclui ranking por vendedor para quem vê tudo.",
      input_schema: obj({ mes: { type: "string", description: "AAAA-MM (padrão: mês atual)" } }),
    },
    async executar(ctx, a, hoje) {
      const m = /^(\d{4})-(\d{1,2})$/.exec(texto(a.mes, 7));
      const ano = m ? Number(m[1]) : hoje.getUTCFullYear();
      const mes = m ? Number(m[2]) : hoje.getUTCMonth() + 1;
      const { painel: p, ranking } = await dadosPainel(ctx.escopo, ano, mes, hoje);
      return {
        mes: `${ano}-${String(mes).padStart(2, "0")}`, visao: ctx.escopo.tudo ? "empresa" : "carteira do usuário",
        meta: r2(p.meta), faturado: r2(p.faturado), atingido_pct: p.atingidoPct === null ? null : r2(p.atingidoPct * 100),
        falta_para_meta: r2(p.faltaParaMeta), necessario_por_dia_util: p.necessarioPorDiaUtil === null ? null : r2(p.necessarioPorDiaUtil),
        programado_no_mes: r2(p.programado), total_faturado_mais_programado: r2(p.total),
        forecast: p.forecast === null ? null : r2(p.forecast), forecast_pct_meta: p.forecastPct === null ? null : r2(p.forecastPct * 100),
        forecast_manual: p.forecastManual === null ? null : r2(p.forecastManual),
        dias_uteis_decorridos: p.diasUteisDecorridos, dias_uteis_mes: p.diasUteisTotal,
        fonte: p.fonte, dados_ate: iso(p.dataFonte),
        ranking_vendedores: ctx.escopo.tudo ? ranking.map((r) => ({ vendedor: r.nome, faturado: r2(r.faturado), meta: r2(r.meta), atingido_pct: r.pct === null ? null : r2(r.pct * 100) })) : undefined,
      };
    },
  },
  {
    permissao: "faturamento.ver",
    definicao: {
      name: "faturado_por_mes",
      description: "Faturado mês a mês (Relatório 12, sem IPI) no período, com o mesmo mês do ano anterior e a meta quando houver. Use para tendência, sazonalidade e comparações ano contra ano.",
      input_schema: obj({ ...PERIODO, ...VENDEDOR }),
    },
    async executar(ctx, a, hoje) {
      const p = lerPeriodo(a, hoje);
      const vid = await vendedorId(ctx, a.vendedor);
      if (vid === "inexistente") return { erro: "Vendedor não encontrado." };
      const todos = [...p.meses, ...p.meses.map((i) => i - 12)];
      return comEscopo(ctx.escopo, async (tx) => {
        const [linhas, metas] = await Promise.all([
          tx.vendaMensal.groupBy({ by: ["ano", "mes"], _sum: { valor: true }, where: { ...whereMeses(todos), ...(vid ? { vendedorId: vid } : {}) } }),
          tx.meta.findMany({ where: { OR: p.meses.map((i) => deIdx(i)), ...(vid ? { vendedorId: vid } : ctx.escopo.tudo ? { vendedorId: null } : {}) } }),
        ]);
        const val = new Map(linhas.map((l) => [idx(l.ano, l.mes), num(l._sum.valor)]));
        const meta = new Map<number, number>();
        for (const m of metas) meta.set(idx(m.ano, m.mes), (meta.get(idx(m.ano, m.mes)) ?? 0) + num(m.valor));
        return {
          periodo: p.rotulo, visao: vid ? "vendedor filtrado" : ctx.escopo.tudo ? "empresa" : "carteira do usuário",
          meses: p.meses.map((i) => ({
            mes: fmtMes(i), faturado: r2(val.get(i) ?? 0), ano_anterior: r2(val.get(i - 12) ?? 0),
            meta: meta.has(i) ? r2(meta.get(i)!) : null,
          })),
          obs: "Meses sem relatório importado aparecem como 0.",
        };
      });
    },
  },
  {
    permissao: "faturamento.ver",
    definicao: {
      name: "ranking_clientes",
      description: "Clientes por faturado no período (Relatório 12) comparados com o mesmo período do ano anterior. ordem: 'maior' (quem mais comprou), 'queda' (quem mais caiu em R$), 'crescimento' (quem mais cresceu). Traz o último mês com compra e o vendedor.",
      input_schema: obj({ ...PERIODO, ...VENDEDOR, ordem: { type: "string", enum: ["maior", "queda", "crescimento"] }, limite: { type: "integer", description: "1 a 50 (padrão 15)" } }),
    },
    async executar(ctx, a, hoje) {
      const p = lerPeriodo(a, hoje);
      const vid = await vendedorId(ctx, a.vendedor);
      if (vid === "inexistente") return { erro: "Vendedor não encontrado." };
      const limite = inteiro(a.limite, 1, 50, 15);
      const ordem = a.ordem === "queda" || a.ordem === "crescimento" ? a.ordem : "maior";
      return comEscopo(ctx.escopo, async (tx) => {
        const filtro = vid ? { vendedorId: vid } : {};
        const [atual, anterior] = await Promise.all([
          tx.vendaMensal.groupBy({ by: ["clienteId"], _sum: { valor: true }, where: { ...whereMeses(p.meses), ...filtro } }),
          tx.vendaMensal.groupBy({ by: ["clienteId"], _sum: { valor: true }, where: { ...whereMeses(p.meses.map((i) => i - 12)), ...filtro } }),
        ]);
        const mapa = new Map<string, { atual: number; anterior: number }>();
        for (const l of atual) mapa.set(l.clienteId, { atual: num(l._sum.valor), anterior: 0 });
        for (const l of anterior) mapa.set(l.clienteId, { atual: mapa.get(l.clienteId)?.atual ?? 0, anterior: num(l._sum.valor) });
        let lista = [...mapa.entries()].map(([id, v]) => ({ id, ...v, dif: v.atual - v.anterior }));
        lista = ordem === "maior" ? lista.sort((x, y) => y.atual - x.atual)
          : ordem === "queda" ? lista.filter((x) => x.dif < 0).sort((x, y) => x.dif - y.dif)
          : lista.filter((x) => x.dif > 0).sort((x, y) => y.dif - x.dif);
        lista = lista.slice(0, limite);
        const ids = lista.map((x) => x.id);
        const [clientes, ultMes] = await Promise.all([
          tx.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, razaoSocial: true, nomeCurto: true, codigo: true, vendedor: { select: { nome: true } } } }),
          ultimaCompra(tx, ids),
        ]);
        const cli = new Map(clientes.map((c) => [c.id, c]));
        const total = atual.reduce((s, l) => s + num(l._sum.valor), 0);
        return {
          periodo: p.rotulo, comparado_com: `${fmtMes(p.de - 12)} a ${fmtMes(p.ate - 12)}`, ordem,
          total_periodo: r2(total), clientes_com_compra: atual.filter((l) => num(l._sum.valor) > 0).length,
          clientes: lista.map((x) => ({
            cliente_id: x.id, cliente: nomeDe(cli.get(x.id)), codigo: cli.get(x.id)?.codigo ?? null,
            vendedor: cli.get(x.id)?.vendedor?.nome ?? null,
            faturado: r2(x.atual), ano_anterior: r2(x.anterior), variacao: r2(x.dif),
            variacao_pct: x.anterior > 0 ? r2((x.atual / x.anterior - 1) * 100) : null,
            participacao_pct: total > 0 ? r2((x.atual / total) * 100) : null,
            ultima_compra: ultMes.get(x.id) ?? null,
          })),
        };
      });
    },
  },
  {
    permissao: "faturamento.ver",
    definicao: {
      name: "clientes_parados",
      description: "Clientes que compravam (Relatório 12) e estão há N meses ou mais sem comprar: risco de perda. Traz quanto compravam nos 12 meses antes de parar.",
      input_schema: obj({ meses_sem_compra: { type: "integer", description: "1 a 24 (padrão 3)" }, ...VENDEDOR, limite: { type: "integer", description: "1 a 50 (padrão 20)" } }),
    },
    async executar(ctx, a) {
      const n = inteiro(a.meses_sem_compra, 1, 24, 3);
      const limite = inteiro(a.limite, 1, 50, 20);
      const vid = await vendedorId(ctx, a.vendedor);
      if (vid === "inexistente") return { erro: "Vendedor não encontrado." };
      return comEscopo(ctx.escopo, async (tx) => {
        const ult = await tx.vendaMensal.groupBy({ by: ["ano", "mes"], orderBy: [{ ano: "desc" }, { mes: "desc" }], take: 1 });
        if (!ult.length) return { erro: "Nenhum relatório de vendas importado." };
        const ultimoMes = idx(ult[0].ano, ult[0].mes);
        const corte = ultimoMes - n + 1; // meses >= corte sem compra
        const linhas = await tx.vendaMensal.groupBy({
          by: ["clienteId", "ano", "mes"], _sum: { valor: true },
          where: { valor: { gt: 0 }, ...whereMeses(Array.from({ length: 24 + n }, (_, i) => ultimoMes - i)), ...(vid ? { vendedorId: vid } : {}) },
        });
        const porCli = new Map<string, { ultimo: number; valores: Map<number, number> }>();
        for (const l of linhas) {
          const i = idx(l.ano, l.mes);
          const c = porCli.get(l.clienteId) ?? { ultimo: -1, valores: new Map() };
          c.ultimo = Math.max(c.ultimo, i);
          c.valores.set(i, (c.valores.get(i) ?? 0) + num(l._sum.valor));
          porCli.set(l.clienteId, c);
        }
        const parados = [...porCli.entries()].filter(([, c]) => c.ultimo < corte).map(([id, c]) => {
          let antes = 0;
          for (let i = c.ultimo - 11; i <= c.ultimo; i++) antes += c.valores.get(i) ?? 0;
          return { id, ultimo: c.ultimo, antes };
        }).sort((x, y) => y.antes - x.antes).slice(0, limite);
        const clientes = await tx.cliente.findMany({ where: { id: { in: parados.map((p) => p.id) } }, select: { id: true, razaoSocial: true, nomeCurto: true, vendedor: { select: { nome: true } } } });
        const cli = new Map(clientes.map((c) => [c.id, c]));
        return {
          ultimo_mes_com_dados: fmtMes(ultimoMes), sem_compra_desde: fmtMes(corte),
          clientes: parados.map((p) => ({
            cliente_id: p.id, cliente: nomeDe(cli.get(p.id)), vendedor: cli.get(p.id)?.vendedor?.nome ?? null,
            ultima_compra: fmtMes(p.ultimo), comprava_12m_antes_de_parar: r2(p.antes),
          })),
        };
      });
    },
  },
  {
    permissao: "faturamento.ver",
    definicao: {
      name: "ranking_produtos",
      description: "Produtos por faturado no período (Relatório 12), com quantidade, número de clientes e comparação com o mesmo período do ano anterior. Pode filtrar por cliente. Traz MLR (margem %) média só se o usuário pode ver margem.",
      input_schema: obj({ ...PERIODO, ...VENDEDOR, cliente_id: { type: "string", description: "Opcional: id vindo de buscar_clientes" }, ordem: { type: "string", enum: ["maior", "queda", "crescimento"] }, limite: { type: "integer", description: "1 a 50 (padrão 15)" } }),
    },
    async executar(ctx, a, hoje) {
      const p = lerPeriodo(a, hoje);
      const vid = await vendedorId(ctx, a.vendedor);
      if (vid === "inexistente") return { erro: "Vendedor não encontrado." };
      const limite = inteiro(a.limite, 1, 50, 15);
      const ordem = a.ordem === "queda" || a.ordem === "crescimento" ? a.ordem : "maior";
      const clienteId = texto(a.cliente_id, 40) || undefined;
      const verMargem = ctx.permissoes.has("margem.ver");
      return comEscopo(ctx.escopo, async (tx) => {
        const filtro = { ...(vid ? { vendedorId: vid } : {}), ...(clienteId ? { clienteId } : {}) };
        const [atual, anterior, clientesPorProduto] = await Promise.all([
          tx.vendaMensal.groupBy({ by: ["produtoId"], _sum: { valor: true, quantidade: true }, where: { ...whereMeses(p.meses), ...filtro } }),
          tx.vendaMensal.groupBy({ by: ["produtoId"], _sum: { valor: true }, where: { ...whereMeses(p.meses.map((i) => i - 12)), ...filtro } }),
          tx.vendaMensal.groupBy({ by: ["produtoId", "clienteId"], where: { ...whereMeses(p.meses), valor: { gt: 0 }, ...filtro } }),
        ]);
        const ant = new Map(anterior.map((l) => [l.produtoId, num(l._sum.valor)]));
        const nCli = new Map<string, number>();
        for (const l of clientesPorProduto) nCli.set(l.produtoId, (nCli.get(l.produtoId) ?? 0) + 1);
        const ids = new Set([...atual.map((l) => l.produtoId), ...anterior.map((l) => l.produtoId)]);
        let lista = [...ids].map((id) => {
          const l = atual.find((x) => x.produtoId === id);
          const v = num(l?._sum.valor);
          return { id, valor: v, qtd: num(l?._sum.quantidade), anterior: ant.get(id) ?? 0, dif: v - (ant.get(id) ?? 0) };
        });
        lista = ordem === "maior" ? lista.sort((x, y) => y.valor - x.valor)
          : ordem === "queda" ? lista.filter((x) => x.dif < 0).sort((x, y) => x.dif - y.dif)
          : lista.filter((x) => x.dif > 0).sort((x, y) => y.dif - x.dif);
        lista = lista.slice(0, limite);
        const produtos = await tx.produto.findMany({ where: { id: { in: lista.map((x) => x.id) } }, select: { id: true, codigo: true, descricao: true } });
        const prod = new Map(produtos.map((x) => [x.id, x]));
        let mlr = new Map<string, number>();
        if (verMargem && lista.length) {
          const ult = await tx.precoCliente.aggregate({ _max: { data: true } });
          if (ult._max.data) {
            const m = await tx.precoCliente.groupBy({ by: ["produtoId"], _avg: { mlr: true }, where: { data: ult._max.data, produtoId: { in: lista.map((x) => x.id) }, ...(clienteId ? { clienteId } : {}) } });
            mlr = new Map(m.filter((x) => x._avg.mlr !== null).map((x) => [x.produtoId, r2(num(x._avg.mlr))]));
          }
        }
        const total = atual.reduce((s, l) => s + num(l._sum.valor), 0);
        return {
          periodo: p.rotulo, comparado_com: `${fmtMes(p.de - 12)} a ${fmtMes(p.ate - 12)}`, ordem, total_periodo: r2(total),
          produtos: lista.map((x) => ({
            produto: prod.get(x.id)?.descricao ?? "?", codigo: prod.get(x.id)?.codigo ?? null,
            faturado: r2(x.valor), quantidade: r2(x.qtd), clientes: nCli.get(x.id) ?? 0, ano_anterior: r2(x.anterior),
            variacao: r2(x.dif), variacao_pct: x.anterior > 0 ? r2((x.valor / x.anterior - 1) * 100) : null,
            participacao_pct: total > 0 ? r2((x.valor / total) * 100) : null,
            ...(verMargem ? { mlr_medio_pct: mlr.get(x.id) ?? null } : {}),
          })),
        };
      });
    },
  },
  {
    permissao: "faturamento.ver",
    definicao: {
      name: "produtos_do_cliente",
      description: "O que um cliente comprou: produtos com faturado e quantidade no período (Relatório 12), mês a mês. Recebe o nome do cliente como a pessoa falou (busca aproximada). Use para \"quais produtos o cliente X comprou\".",
      input_schema: obj({ cliente: { type: "string", description: "Nome, fantasia ou código do cliente" }, ...PERIODO }, ["cliente"]),
    },
    async executar(ctx, a, hoje) {
      const q = texto(a.cliente, 80);
      if (q.length < 2) return { erro: "Diga o nome do cliente." };
      const p = lerPeriodo(a, hoje);
      return comEscopo(ctx.escopo, async (tx) => {
        const clientes = await acharClientes(tx, q, 5);
        if (!clientes.length) return { erro: "Nenhum cliente parecido na carteira do usuário." };
        const ids = clientes.map((c) => c.id);
        const [linhas, ultima] = await Promise.all([
          tx.vendaMensal.groupBy({ by: ["produtoId", "ano", "mes"], _sum: { valor: true, quantidade: true }, where: { clienteId: { in: ids }, ...whereMeses(p.meses) } }),
          tx.vendaMensal.findFirst({ where: { clienteId: { in: ids }, valor: { gt: 0 } }, orderBy: [{ ano: "desc" }, { mes: "desc" }], select: { ano: true, mes: true } }),
        ]);
        const porProd = new Map<string, { valor: number; qtd: number; meses: Record<string, number> }>();
        for (const l of linhas) {
          const x = porProd.get(l.produtoId) ?? { valor: 0, qtd: 0, meses: {} };
          x.valor += num(l._sum.valor); x.qtd += num(l._sum.quantidade);
          x.meses[fmtMes(idx(l.ano, l.mes))] = r2(num(l._sum.valor));
          porProd.set(l.produtoId, x);
        }
        const prods = await tx.produto.findMany({ where: { id: { in: [...porProd.keys()] } }, select: { id: true, codigo: true, descricao: true } });
        const nome = new Map(prods.map((x) => [x.id, x]));
        const lista = [...porProd.entries()].filter(([, x]) => x.valor !== 0 || x.qtd !== 0).sort((x, y) => y[1].valor - x[1].valor).slice(0, 40);
        return {
          clientes: clientes.map(nomeCliente), periodo: p.rotulo,
          ultimo_mes_com_compra: ultima ? fmtMes(idx(ultima.ano, ultima.mes)) : null,
          total_periodo: r2(lista.reduce((t, [, x]) => t + x.valor, 0)),
          produtos: lista.map(([id, x]) => ({ produto: nome.get(id)?.descricao ?? "?", codigo: nome.get(id)?.codigo ?? null, faturado: r2(x.valor), quantidade: r2(x.qtd), por_mes: x.meses })),
          ...(lista.length ? {} : { aviso: "Sem compras no período. Veja ultimo_mes_com_compra." }),
        };
      });
    },
  },
  {
    permissao: "faturamento.ver",
    definicao: {
      name: "clientes_do_produto",
      description: "Quem compra um produto: clientes com faturado, quantidade e último mês de compra (Relatório 12). Recebe o nome ou código do produto como a pessoa falou (busca aproximada). Período padrão: últimos 12 meses.",
      input_schema: obj({ produto: { type: "string", description: "Descrição ou código do produto" }, ...PERIODO }, ["produto"]),
    },
    async executar(ctx, a, hoje) {
      const q = texto(a.produto, 80);
      if (q.length < 2) return { erro: "Diga o nome do produto." };
      const p = lerPeriodo(a.de_mes ? a : { ...a, de_mes: fmtMes(lerPeriodo(a, hoje).ate - 11) }, hoje);
      return comEscopo(ctx.escopo, async (tx) => {
        const produtos = await acharProdutos(tx, q, 10);
        if (!produtos.length) return { erro: "Nenhum produto parecido com esse nome." };
        const linhas = await tx.vendaMensal.groupBy({
          by: ["clienteId", "ano", "mes"], _sum: { valor: true, quantidade: true },
          where: { produtoId: { in: produtos.map((x) => x.id) }, ...whereMeses(p.meses) },
        });
        const porCli = new Map<string, { valor: number; qtd: number; ultimo: number }>();
        for (const l of linhas) {
          const x = porCli.get(l.clienteId) ?? { valor: 0, qtd: 0, ultimo: -1 };
          x.valor += num(l._sum.valor); x.qtd += num(l._sum.quantidade);
          if (num(l._sum.valor) > 0) x.ultimo = Math.max(x.ultimo, idx(l.ano, l.mes));
          porCli.set(l.clienteId, x);
        }
        const clientes = await tx.cliente.findMany({ where: { id: { in: [...porCli.keys()] } }, select: { id: true, razaoSocial: true, nomeCurto: true, vendedor: { select: { nome: true } } } });
        const cli = new Map(clientes.map((c) => [c.id, c]));
        const lista = [...porCli.entries()].filter(([, x]) => x.valor > 0).sort((x, y) => y[1].valor - x[1].valor).slice(0, 40);
        return {
          produtos_encontrados: produtos.map((x) => `${x.descricao} (${x.codigo})`), periodo: p.rotulo,
          total_periodo: r2(lista.reduce((t, [, x]) => t + x.valor, 0)), numero_de_clientes: lista.length,
          clientes: lista.map(([id, x]) => ({ cliente: nomeDe(cli.get(id)), vendedor: cli.get(id)?.vendedor?.nome ?? null, faturado: r2(x.valor), quantidade: r2(x.qtd), ultimo_mes: x.ultimo >= 0 ? fmtMes(x.ultimo) : null })),
          ...(lista.length ? {} : { aviso: "Nenhuma compra desse produto no período (na carteira do usuário)." }),
        };
      });
    },
  },
  {
    permissao: "cliente.ver",
    definicao: {
      name: "buscar_clientes",
      description: "Procura clientes pelo nome, nome fantasia ou código. Devolve o cliente_id para usar em detalhe_cliente e ranking_produtos.",
      input_schema: obj({ texto: { type: "string" } }, ["texto"]),
    },
    async executar(ctx, a) {
      const q = texto(a.texto, 60);
      if (q.length < 2) return { erro: "Texto muito curto." };
      return comEscopo(ctx.escopo, async (tx) => {
        const achados = await acharClientes(tx, q, 15);
        return achados.length
          ? { clientes: achados.map((c) => ({ cliente_id: c.id, cliente: nomeCliente(c), razao_social: c.razaoSocial, fantasia: c.nomeFantasia, codigo: c.codigo, cidade: c.cidade, uf: c.uf, vendedor: c.vendedor?.nome ?? null })) }
          : { clientes: [], aviso: "Nenhum cliente parecido na carteira do usuário." };
      });
    },
  },
  {
    permissao: "cliente.ver",
    definicao: {
      name: "detalhe_cliente",
      description: "Ficha de um cliente: faturado dos últimos 24 meses (Relatório 12), principais produtos dos últimos 12 meses, programado em aberto, amostras, estratégias do Planejamento e contatos com aniversário.",
      input_schema: obj({ cliente_id: { type: "string" } }, ["cliente_id"]),
    },
    async executar(ctx, a, hoje) {
      const id = texto(a.cliente_id, 40);
      const verFat = ctx.permissoes.has("faturamento.ver");
      const verMargem = ctx.permissoes.has("margem.ver");
      return comEscopo(ctx.escopo, async (tx) => {
        const c = await tx.cliente.findUnique({
          where: { id },
          select: { razaoSocial: true, nomeFantasia: true, nomeCurto: true, codigo: true, cidade: true, uf: true, prazo: true, prazoMedio: true, vendedor: { select: { nome: true } },
            contatos: { select: { nome: true, cargo: true, aniversario: true, telefone: true }, take: 20 } },
        });
        if (!c) return { erro: "Cliente não encontrado na carteira do usuário." };
        const atual = idx(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1);
        const meses24 = Array.from({ length: 24 }, (_, i) => atual - 23 + i);
        const [porMes, porProduto, prog, amostras, estrategias] = await Promise.all([
          verFat ? tx.vendaMensal.groupBy({ by: ["ano", "mes"], _sum: { valor: true }, where: { clienteId: id, ...whereMeses(meses24) } }) : Promise.resolve([]),
          verFat ? tx.vendaMensal.groupBy({ by: ["produtoId"], _sum: { valor: true, quantidade: true }, where: { clienteId: id, ...whereMeses(meses24.slice(12)) }, orderBy: { _sum: { valor: "desc" } }, take: 15 }) : Promise.resolve([]),
          tx.programacao.findMany({ where: { clienteId: id, status: "PREVISTO" }, orderBy: { dataPrevista: "asc" }, take: 20, select: { dataPrevista: true, valor: true, pedido: true } }),
          tx.amostra.findMany({ where: { clienteId: id }, orderBy: { dataEnvio: "desc" }, take: 10, select: { produto: true, status: true, dataEnvio: true, cobrarEm: true, resultado: true } }),
          tx.estrategia.findMany({ where: { clienteId: id, status: { in: ["A_FAZER", "EM_ANDAMENTO", "PAUSADA"] } }, take: 15, select: { titulo: true, produto: true, status: true, prioridade: true, prazo: true, potencial: true } }),
        ]);
        const produtos = await tx.produto.findMany({ where: { id: { in: porProduto.map((p) => p.produtoId) } }, select: { id: true, descricao: true, codigo: true } });
        const nomeProd = new Map(produtos.map((p) => [p.id, p]));
        const fat = new Map(porMes.map((m) => [idx(m.ano, m.mes), num(m._sum.valor)]));
        return {
          cliente: nomeCliente(c), razao_social: c.razaoSocial, fantasia: c.nomeFantasia, codigo: c.codigo, cidade: c.cidade, uf: c.uf, vendedor: c.vendedor?.nome ?? null,
          prazo_pagamento: verFat ? c.prazo : undefined, prazo_medio_dias: verFat ? c.prazoMedio : undefined,
          faturado_por_mes: verFat ? meses24.map((i) => ({ mes: fmtMes(i), faturado: r2(fat.get(i) ?? 0) })) : "sem permissão",
          produtos_12_meses: verFat ? porProduto.map((p) => ({ produto: nomeProd.get(p.produtoId)?.descricao ?? "?", codigo: nomeProd.get(p.produtoId)?.codigo ?? null, faturado: r2(num(p._sum.valor)), quantidade: r2(num(p._sum.quantidade)) })) : "sem permissão",
          margem: verMargem ? "use ranking_produtos com cliente_id para o MLR" : undefined,
          programado_em_aberto: ctx.permissoes.has("programacao.ver")
            ? prog.map((p) => ({ data: iso(p.dataPrevista), valor: r2(num(p.valor)), pedido: p.pedido, atrasado: p.dataPrevista < hoje }))
            : "sem permissão",
          amostras: amostras.map((x) => ({ produto: x.produto, status: x.status, enviada: iso(x.dataEnvio), cobrar_em: iso(x.cobrarEm), resultado: x.resultado })),
          estrategias_abertas: estrategias.map((e) => ({ titulo: e.titulo, produto: e.produto, status: e.status, prioridade: e.prioridade, prazo: iso(e.prazo), potencial: verFat && e.potencial !== null ? r2(num(e.potencial)) : undefined })),
          contatos: c.contatos.map((x) => ({ nome: x.nome, cargo: x.cargo, aniversario: x.aniversario ? chave(x.aniversario).slice(5) : null, telefone: x.telefone })),
        };
      });
    },
  },
  {
    permissao: "programacao.ver",
    definicao: {
      name: "programado",
      description: "Programado (pedidos em aberto a faturar) entre duas datas, com cliente, vendedor, valor sem IPI e se está atrasado. Programado nunca conta como atingido da meta.",
      input_schema: obj({ de: { type: "string", description: "AAAA-MM-DD (padrão: 1º dia do mês atual)" }, ate: { type: "string", description: "AAAA-MM-DD (padrão: sem limite)" }, ...VENDEDOR }),
    },
    async executar(ctx, a, hoje) {
      const data = (s: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(texto(s, 10)) ? new Date(`${texto(s, 10)}T00:00:00Z`) : null);
      const de = data(a.de) ?? new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1));
      const ate = data(a.ate);
      const vid = await vendedorId(ctx, a.vendedor);
      if (vid === "inexistente") return { erro: "Vendedor não encontrado." };
      return comEscopo(ctx.escopo, async (tx) => {
        const itens = await tx.programacao.findMany({
          where: { status: "PREVISTO", dataPrevista: { gte: de, ...(ate ? { lte: ate } : {}) }, ...(vid ? { vendedorId: vid } : {}) },
          orderBy: { dataPrevista: "asc" }, take: 150,
          select: { dataPrevista: true, valor: true, pedido: true, cliente: { select: { razaoSocial: true, nomeCurto: true } }, vendedor: { select: { nome: true } } },
        });
        return {
          total: r2(itens.reduce((s, i) => s + num(i.valor), 0)), quantidade: itens.length,
          itens: itens.map((i) => ({ data: iso(i.dataPrevista), cliente: nomeCliente(i.cliente), vendedor: i.vendedor?.nome ?? null, valor: r2(num(i.valor)), pedido: i.pedido, atrasado: i.dataPrevista < hoje })),
        };
      });
    },
  },
  {
    permissao: "agenda.ver",
    definicao: {
      name: "agenda_visitas",
      description: "Agenda de visitas (quem visita qual cliente e assunto) entre duas datas.",
      input_schema: obj({ de: { type: "string", description: "AAAA-MM-DD (padrão: hoje)" }, ate: { type: "string", description: "AAAA-MM-DD (padrão: 7 dias depois de 'de')" } }),
    },
    async executar(ctx, a, hoje) {
      const data = (s: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(texto(s, 10)) ? new Date(`${texto(s, 10)}T00:00:00Z`) : null);
      const de = data(a.de) ?? hoje;
      let ate = data(a.ate) ?? somarDias(de, 7);
      if (ate.getTime() - de.getTime() > 62 * 86_400_000) ate = somarDias(de, 62);
      return comEscopo(ctx.escopo, async (tx) => ({
        visitas: (await tx.agendaVisita.findMany({
          where: { data: { gte: de, lte: ate } }, orderBy: [{ data: "asc" }], take: 200,
          select: { data: true, descricao: true, assunto: true, pessoa: { select: { nome: true } }, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
        })).map((v) => ({ data: iso(v.data), pessoa: v.pessoa.nome, cliente_ou_local: v.cliente ? nomeCliente(v.cliente) : v.descricao, assunto: v.assunto })),
      }));
    },
  },
  {
    permissao: "cliente.ver",
    definicao: {
      name: "aniversariantes",
      description: "Contatos de clientes que fazem aniversário de hoje até N dias à frente.",
      input_schema: obj({ dias: { type: "integer", description: "0 a 31 (padrão 7)" } }),
    },
    async executar(ctx, a, hoje) {
      const lista = await aniversariantes(ctx.escopo, hoje, inteiro(a.dias, 0, 31, 7));
      return { aniversariantes: lista.slice(0, 80).map((x) => ({ dia: iso(x.dia), nome: x.nome, cargo: x.cargo, empresa: x.empresa, telefone: x.telefone })) };
    },
  },
  {
    permissao: "cliente.ver",
    definicao: {
      name: "planejamento_estrategias",
      description: "Estratégias do Planejamento do ano (por cliente): título, produto, situação, prioridade, prazo, potencial e responsáveis. Pode filtrar só as abertas ou vencidas.",
      input_schema: obj({ situacao: { type: "string", enum: ["abertas", "vencidas", "todas"] }, ano: { type: "integer" } }),
    },
    async executar(ctx, a, hoje) {
      const ano = inteiro(a.ano, 2020, 2100, hoje.getUTCFullYear());
      const sit = a.situacao === "todas" || a.situacao === "vencidas" ? a.situacao : "abertas";
      return comEscopo(ctx.escopo, async (tx) => {
        const [lista, pessoas] = await Promise.all([
          tx.estrategia.findMany({
            where: {
              ano,
              ...(sit !== "todas" ? { status: { in: ["A_FAZER", "EM_ANDAMENTO"] } } : {}),
              ...(sit === "vencidas" ? { prazo: { lt: hoje } } : {}),
            },
            orderBy: [{ prazo: "asc" }], take: 120,
            select: { titulo: true, produto: true, status: true, prioridade: true, prazo: true, potencial: true, responsaveis: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
          }),
          prisma.vendedor.findMany({ select: { id: true, nome: true } }),
        ]);
        const nome = new Map(pessoas.map((p) => [p.id, p.nome]));
        return {
          ano, situacao: sit, quantidade: lista.length,
          estrategias: lista.map((e) => ({ cliente: nomeCliente(e.cliente), titulo: e.titulo, produto: e.produto, status: e.status, prioridade: e.prioridade, prazo: iso(e.prazo), potencial: ctx.permissoes.has("faturamento.ver") && e.potencial !== null ? r2(num(e.potencial)) : undefined, responsaveis: e.responsaveis.map((r) => nome.get(r) ?? "?") })),
        };
      });
    },
  },
  {
    permissao: "cliente.ver",
    definicao: {
      name: "amostras_pendentes",
      description: "Amostras enviadas que ainda aguardam retorno do teste (enviada ou em teste), com data para cobrar. Para atualizar, a pessoa escreve no próprio chat, ex.: \"amostra da Karsten aprovada\"; /amostras mostra a lista numerada.",
      input_schema: obj({ ate_dias: { type: "integer", description: "Cobrança até N dias à frente (padrão 30)" } }),
    },
    async executar(ctx, a, hoje) {
      const lista = await amostrasACobrar(ctx.escopo, somarDias(hoje, inteiro(a.ate_dias, 0, 365, 30)));
      return { amostras: lista.map((x) => ({ cliente: nomeCliente(x.cliente), produto: x.produto, contato: x.contato, enviada: iso(x.dataEnvio), cobrar_em: iso(x.cobrarEm), atrasada: !!x.cobrarEm && x.cobrarEm < hoje })) };
    },
  },
];

/** Último mês (AAAA-MM) com compra de cada cliente. */
async function ultimaCompra(tx: Tx, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const l = await tx.vendaMensal.groupBy({ by: ["clienteId", "ano", "mes"], where: { clienteId: { in: ids }, valor: { gt: 0 } } });
  const r = new Map<string, number>();
  for (const x of l) r.set(x.clienteId, Math.max(r.get(x.clienteId) ?? -1, idx(x.ano, x.mes)));
  return new Map([...r.entries()].map(([k, v]) => [k, fmtMes(v)]));
}

FERRAMENTAS.push(
  {
    permissao: "acesso_total",
    definicao: {
      name: "esquema_banco",
      description: "Lista as tabelas comerciais do banco com suas colunas (para montar uma consulta_sql). Use quando as outras ferramentas não responderem a pergunta.",
      input_schema: obj({}),
    },
    executar: () => esquemaLivre(),
  },
  {
    permissao: "acesso_total",
    definicao: {
      name: "consulta_sql",
      description: "Roda um SELECT (PostgreSQL) só de leitura nas tabelas comerciais e devolve até 200 linhas. Prefira agregar (SUM, COUNT, GROUP BY) a trazer linhas soltas. Chame esquema_banco antes para ver as colunas.",
      input_schema: obj({ sql: { type: "string", description: "Um único SELECT ou WITH ... SELECT, sem ponto e vírgula no meio" } }, ["sql"]),
    },
    executar: (_ctx, a) => rodarSql(texto(a.sql, 4000)),
  },
);

// ---------- Agenda de hoje da própria pessoa (corrigir pelo Telegram) ----------

async function minhaAgendaHoje(tx: Tx, pessoaId: string, hoje: Date) {
  return tx.agendaVisita.findMany({
    where: { pessoaId, data: hoje }, orderBy: { criadoEm: "asc" },
    select: { id: true, descricao: true, assunto: true, cliente: { select: { razaoSocial: true, nomeCurto: true } } },
  });
}
const visitaJson = (v: Awaited<ReturnType<typeof minhaAgendaHoje>>[number]) => ({
  visita_id: v.id, empresa: v.cliente ? v.cliente.nomeCurto || v.cliente.razaoSocial : v.descricao, cliente_cadastrado: Boolean(v.cliente), assunto: v.assunto,
});
async function empresaDaAgenda(tx: Tx, nome: string) {
  const [c] = await acharClientes(tx, nome, 1);
  return c ? { clienteId: c.id, descricao: c.razaoSocial, nome: c.nomeCurto || c.razaoSocial, achou: true } : { clienteId: null, descricao: nome.slice(0, 120), nome: nome.slice(0, 120), achou: false };
}

FERRAMENTAS.push(
  {
    permissao: "agenda.ver",
    definicao: {
      name: "minha_agenda_hoje",
      description: "Visitas de HOJE na agenda do próprio usuário, com visita_id (para corrigir_minha_agenda).",
      input_schema: obj({}),
    },
    async executar(ctx, _a, hoje) {
      const pessoaId = ctx.usuario.vendedorId;
      if (!pessoaId) return { erro: "Usuário sem pessoa da Equipe ligada: não tem agenda." };
      return comEscopo(ctx.escopo, async (tx) => ({ data: chave(hoje), visitas: (await minhaAgendaHoje(tx, pessoaId, hoje)).map(visitaJson) }));
    },
  },
  {
    permissao: "agenda.ver",
    definicao: {
      name: "corrigir_minha_agenda",
      description: "Corrige a agenda de HOJE do próprio usuário: troca a empresa (busca aproximada na lista de clientes) ou o assunto de uma visita, remove uma visita, ou inclui uma nova (sem visita_id). Use minha_agenda_hoje antes para pegar o visita_id. Confirme ao usuário o que mudou.",
      input_schema: obj({
        acao: { type: "string", enum: ["alterar", "remover", "incluir"] },
        visita_id: { type: "string", description: "Para alterar ou remover" },
        empresa: { type: "string", description: "Nome do cliente como a pessoa falou (alterar ou incluir)" },
        assunto: { type: "string", description: "Assunto da visita (alterar ou incluir)" },
      }, ["acao"]),
    },
    async executar(ctx, a, hoje) {
      const pessoaId = ctx.usuario.vendedorId;
      if (!pessoaId) return { erro: "Usuário sem pessoa da Equipe ligada: não tem agenda." };
      const acao = texto(a.acao, 10);
      const empresa = texto(a.empresa, 120);
      const assunto = typeof a.assunto === "string" ? a.assunto.trim().slice(0, 200) : undefined;
      return comEscopo(ctx.escopo, async (tx) => {
        if (acao === "incluir") {
          if (!empresa) return { erro: "Diga a empresa." };
          const e = await empresaDaAgenda(tx, empresa);
          await tx.agendaVisita.create({ data: { data: hoje, pessoaId, clienteId: e.clienteId, descricao: e.descricao, assunto: assunto || null, criadoPorId: ctx.usuario.id } });
          return { ok: "incluída", empresa: e.nome, cliente_cadastrado: e.achou, agenda: (await minhaAgendaHoje(tx, pessoaId, hoje)).map(visitaJson) };
        }
        const id = texto(a.visita_id, 40);
        const v = id ? await tx.agendaVisita.findFirst({ where: { id, pessoaId, data: hoje }, select: { id: true } }) : null;
        if (!v) return { erro: "Visita não encontrada na sua agenda de hoje. Use minha_agenda_hoje." };
        if (acao === "remover") {
          await tx.agendaVisita.delete({ where: { id: v.id } });
          return { ok: "removida", agenda: (await minhaAgendaHoje(tx, pessoaId, hoje)).map(visitaJson) };
        }
        const dados: { clienteId?: string | null; descricao?: string; assunto?: string | null } = {};
        let achou: boolean | undefined;
        if (empresa) { const e = await empresaDaAgenda(tx, empresa); dados.clienteId = e.clienteId; dados.descricao = e.descricao; achou = e.achou; }
        if (assunto !== undefined) dados.assunto = assunto || null;
        if (!Object.keys(dados).length) return { erro: "Nada para alterar." };
        await tx.agendaVisita.update({ where: { id: v.id }, data: dados });
        await tx.auditoria.create({ data: { usuarioId: ctx.usuario.id, acao: "agenda.telegram", entidade: "agenda_visita", entidadeId: v.id, dados } });
        return { ok: "alterada", ...(achou === false ? { aviso: "Empresa não achada na lista de clientes: gravada como texto." } : {}), agenda: (await minhaAgendaHoje(tx, pessoaId, hoje)).map(visitaJson) };
      });
    },
  },
);

export function ferramentaLiberada(ctx: Pick<Contexto, "tecnico" | "acessoTotal" | "permissoes">, f: { definicao: { name: string }; permissao: Permissao | "acesso_total" }) {
  if (ctx.tecnico) {
    // Técnico/laboratório: nada de ferramenta de valores ou SQL livre, mesmo que uma permissão escape
    if (f.permissao === "acesso_total" || FERRAMENTAS_PROIBIDAS.has(f.definicao.name) || PERMISSOES_DE_VALORES.includes(f.permissao)) return false;
  }
  return f.permissao === "acesso_total" ? ctx.acessoTotal : ctx.permissoes.has(f.permissao);
}
const liberada = ferramentaLiberada;

/** Ferramentas liberadas para o usuário (só as que o papel dele permite). */
export function ferramentasDo(ctx: Contexto): Anthropic.Beta.BetaTool[] {
  // Sem "strict": a API limita a 24 parâmetros opcionais somando todas as ferramentas (temos ~34).
  // As ferramentas já tratam argumentos ausentes ou inválidos (texto(), números com padrão).
  return FERRAMENTAS.filter((f) => liberada(ctx, f)).map((f) => f.definicao);
}

/** Executa uma ferramenta pedida pelo Claude. Erros voltam como texto, sem derrubar a conversa. */
export async function executarFerramenta(ctx: Contexto, nome: string, entrada: unknown, hoje: Date): Promise<{ texto: string; erro: boolean }> {
  const f = FERRAMENTAS.find((x) => x.definicao.name === nome);
  if (!f || !liberada(ctx, f)) return { texto: "Ferramenta não disponível para este usuário.", erro: true };
  const args = entrada && typeof entrada === "object" ? (entrada as Args) : {};
  try {
    const bruto = await f.executar(ctx, args, hoje);
    // Técnico/laboratório: tira do resultado qualquer campo de valor antes de a IA ver
    const r = ctx.tecnico ? tirarValores(bruto) : bruto;
    return { texto: JSON.stringify(r).slice(0, 60_000), erro: false };
  } catch (e) {
    console.warn(`[ia] ferramenta ${nome} falhou:`, (e as Error).message);
    return { texto: "Erro ao consultar o banco.", erro: true };
  }
}

/** Para testes: definição + permissão de cada ferramenta. */
export const LISTA_FERRAMENTAS = FERRAMENTAS.map((f) => ({ definicao: f.definicao, permissao: f.permissao }));

export const NOMES_FERRAMENTAS = FERRAMENTAS.map((f) => f.definicao.name);
