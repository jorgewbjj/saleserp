import type { Prisma } from "@prisma/client";
import { comEscopo, ESCOPO_SISTEMA } from "../db";
import { normalizarNome } from "./texto";
import type { RelatorioVendas } from "./vendas-produto";
import { compararComGravado } from "./comparacao-vendas";
import { chaveRelatorio, ehChaveSeparada } from "./relatorio-separado";

const data = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Grava o Relatório de vendas por produto:
 * - clientes (pelo código) e produtos (pelo nome) são criados ou atualizados;
 * - vendas mês a mês dos meses do relatório são substituídas (mesmo representante);
 * - preços/margem ficam guardados na data base;
 * - totais da empresa por mês na data base e a cotação do dólar.
 */
export async function confirmarVendasProduto(importacaoId: string, conteudo: Prisma.JsonValue, usuarioId: string) {
  const rel = conteudo as unknown as RelatorioVendas;
  if (!rel.base) throw new Error("Relatório sem data base.");
  const base = data(rel.base);
  // Chave das vendas: representante (Relatório 12 normal) ou "representante · filial" (relatório à parte)
  const representante = chaveRelatorio(rel);
  const separado = ehChaveSeparada(representante);
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    // Decide mês a mês na hora de gravar (o banco pode ter mudado desde a prévia):
    // entra mês novo ou de valor maior; mês igual, menor ou parcial fica como está.
    const comp = await compararComGravado(tx, rel, importacaoId);
    const usar = comp.meses.map((m) => m.acao === "novo" || m.acao === "substituir");
    const mesesUsados = rel.meses.filter((_, i) => usar[i]);

    // Clientes
    const existentes = await tx.cliente.findMany({ select: { id: true, codigo: true, razaoSocial: true, vendedorId: true } });
    const porCodigo = new Map(existentes.filter((c) => c.codigo).map((c) => [c.codigo!, c]));
    // Relatório à parte: o código é da unidade (com prefixo), então procura pelo nome em todos os clientes
    // e não troca o código de quem já veio do Relatório 12 normal.
    const porNome = new Map(existentes.filter((c) => separado || !c.codigo).map((c) => [normalizarNome(c.razaoSocial), c]));
    const cli = new Map<string, { id: string; vendedorId: string | null }>();
    let clientesNovos = 0;
    for (const c of rel.clientes) {
      const dados = { razaoSocial: c.nome, prazo: c.prazo, prazoMedio: c.prazoMedio, indiceRelatorio: c.indice };
      const achado = porCodigo.get(c.codigo) ?? porNome.get(normalizarNome(c.nome));
      if (achado) {
        const manterCodigo = separado && achado.codigo && achado.codigo !== c.codigo;
        await tx.cliente.update({ where: { id: achado.id }, data: manterCodigo ? dados : { ...dados, codigo: c.codigo } });
        cli.set(c.codigo, achado);
      } else {
        const novo = await tx.cliente.create({ data: { ...dados, codigo: c.codigo }, select: { id: true, vendedorId: true } });
        cli.set(c.codigo, novo);
        clientesNovos++;
      }
    }

    // Produtos
    const nomes = new Map<string, { descricao: string; inativo: boolean }>();
    for (const c of rel.clientes) for (const p of c.produtos) {
      const k = normalizarNome(p.produto);
      const atual = nomes.get(k);
      // "INATIVO" vem por cliente; o produto só fica inativo se estiver inativo em todas as linhas
      nomes.set(k, { descricao: p.produto, inativo: (atual?.inativo ?? true) && p.inativo });
    }
    const prodExist = new Map(
      (await tx.produto.findMany({ where: { codigo: { in: [...nomes.keys()] } }, select: { id: true, codigo: true } }))
        .map((p) => [p.codigo, p.id]),
    );
    const prod = new Map<string, string>();
    let produtosNovos = 0;
    for (const [codigo, p] of nomes) {
      const id = prodExist.get(codigo);
      if (id) {
        await tx.produto.update({ where: { id }, data: { descricao: p.descricao, ativo: !p.inativo } });
        prod.set(codigo, id);
      } else {
        const novo = await tx.produto.create({ data: { codigo, descricao: p.descricao, ativo: !p.inativo }, select: { id: true } });
        prod.set(codigo, novo.id);
        produtosNovos++;
      }
    }

    // Vendas por mês: substitui os meses do relatório
    const vendas = new Map<string, Prisma.VendaMensalCreateManyInput>();
    for (const c of rel.clientes) {
      const { id: clienteId, vendedorId } = cli.get(c.codigo)!;
      for (const p of c.produtos) {
        const produtoId = prod.get(normalizarNome(p.produto))!;
        rel.meses.forEach((m, i) => {
          if (!usar[i]) return;
          const valor = p.valores[i] ?? 0, quantidade = p.quantidades[i] ?? 0;
          if (!valor && !quantidade) return;
          const k = `${m.ano}-${m.mes}-${clienteId}-${produtoId}`;
          const v = vendas.get(k);
          if (v) { v.valor = Number(v.valor) + valor; v.quantidade = Number(v.quantidade) + quantidade; return; }
          vendas.set(k, {
            ano: m.ano, mes: m.mes, clienteId, produtoId, vendedorId, representante, valor, quantidade, importacaoId,
          });
        });
      }
    }
    const removidas = mesesUsados.length
      ? await tx.vendaMensal.deleteMany({ where: { representante, OR: mesesUsados.map((m) => ({ ano: m.ano, mes: m.mes })) } })
      : { count: 0 };
    if (mesesUsados.length) await tx.vendaMensal.createMany({ data: [...vendas.values()] });

    // Preços e margem na data base
    await tx.precoCliente.deleteMany({ where: { data: base, clienteId: { in: [...cli.values()].map((c) => c.id) } } });
    const precos = new Map<string, Prisma.PrecoClienteCreateManyInput>();
    for (const c of rel.clientes) {
      const { id: clienteId, vendedorId } = cli.get(c.codigo)!;
      for (const p of c.produtos) {
        const produtoId = prod.get(normalizarNome(p.produto))!;
        precos.set(`${clienteId}-${produtoId}`, {
          data: base, clienteId, produtoId, vendedorId, importacaoId,
          precoAtual: p.precoAtual?.valor, precoAtualExtra: p.precoAtual?.extra,
          mlr: p.mlr, precoMinimo: p.precoMinimo?.valor, precoMinimoExtra: p.precoMinimo?.extra,
          precoIdeal: p.precoIdeal?.valor, precoIdealExtra: p.precoIdeal?.extra,
          frete: p.frete, dataRef: p.dataRef ? data(p.dataRef) : null, inativo: p.inativo,
        });
      }
    }
    await tx.precoCliente.createMany({ data: [...precos.values()] });

    // Totais da empresa na data base
    if (rel.totalGeral) {
      for (const [i, m] of rel.meses.entries()) {
        if (!usar[i]) continue;
        const valores = { valor: rel.totalGeral.valores[i] ?? 0, quantidade: rel.totalGeral.quantidades[i] ?? 0 };
        await tx.totalRelatorio.upsert({
          where: { data_representante_ano_mes: { data: base, representante, ano: m.ano, mes: m.mes } },
          create: { data: base, representante, ano: m.ano, mes: m.mes, ...valores },
          update: valores,
        });
      }
    }
    if (rel.dolar && rel.dolar > 0 && rel.dolar <= 100) {
      await tx.cotacaoDolar.upsert({ where: { data: base }, create: { data: base, valor: rel.dolar, fonte: "relatorio" }, update: { valor: rel.dolar, fonte: "relatorio" } });
    }

    const resumo = {
      mesesGravados: mesesUsados.map((m) => m.rotulo),
      mesesMantidos: comp.meses.filter((m) => m.acao === "manter").map((m) => m.rotulo),
      mesesIguais: comp.meses.filter((m) => m.acao === "igual").map((m) => m.rotulo),
      clientes: rel.clientes.length, clientesNovos, produtos: nomes.size, produtosNovos,
      vendas: vendas.size, vendasSubstituidas: removidas.count, precos: precos.size,
    };
    await tx.importacao.update({
      where: { id: importacaoId },
      data: { status: "CONFIRMADA", conteudo: { ...(conteudo as object), comparacao: comp, resultado: resumo } as unknown as Prisma.InputJsonValue },
    });
    await tx.auditoria.create({
      data: { usuarioId, acao: "importacao.confirmar", entidade: "importacao", entidadeId: importacaoId, dados: resumo },
    });
    return { gravadas: vendas.size, duplicadas: 0, ...resumo };
  }, 120_000);
}
