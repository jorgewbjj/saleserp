import type { Prisma, TipoImportacao } from "@prisma/client";
import { comEscopo, prisma, ESCOPO_SISTEMA } from "../db";
import { extrairLinhasPdf, extrairTextoPdf } from "./pdf";
import { confirmarVendasProduto } from "./servico-vendas";
import { compararComGravado } from "./comparacao-vendas";
import { lerRelatorioVendas } from "./vendas-produto";
import { avisosDuplicidade, prepararSeparado } from "./relatorio-separado";
import { ehRelatorioPedidos, lerPedidosAbertos } from "./pedidos-abertos";
import { compararPedidos, confirmarPedidosAbertos } from "./servico-pedidos";
import { lerClientes, lerFaturamento, lerProgramacao, type Resultado } from "./parsers";
import { normalizarNome } from "./texto";

/**
 * Fluxo da importação:
 * 1. gerarPrevia(): lê o PDF, interpreta as linhas e salva uma Importacao com status PREVIA.
 * 2. A pessoa confere na tela (linhas reconhecidas + ignoradas).
 * 3. confirmar(): grava notas / programado / clientes. Clientes novos são criados pelo nome.
 */

/** Erro de leitura com o texto lido do PDF (posições de cada pedaço), para baixar e mandar ao suporte. */
export class ErroLeitura extends Error {
  constructor(msg: string, public diagnostico: string) { super(msg); }
}

function diagnosticoPdf(nome: string, paginas: { s: string; x: number; xf: number }[][][]) {
  const escolhidas = [...paginas.slice(0, 3).map((p, i) => [i, p] as const), ...(paginas.length > 3 ? [[paginas.length - 1, paginas.at(-1)!] as const] : [])];
  const linhas = [`Diagnóstico de leitura · ${nome} · ${paginas.length} páginas`, "Formato: [x inicial-x final]texto", ""];
  for (const [i, p] of escolhidas) {
    linhas.push(`===== Página ${i + 1} =====`);
    for (const l of p) linhas.push(l.map((it) => `[${it.x.toFixed(0)}-${it.xf.toFixed(0)}]${it.s}`).join(" "));
  }
  return linhas.join("\n");
}

export async function gerarPrevia(params: {
  tipo: TipoImportacao;
  arquivoNome: string;
  buffer: Buffer;
  usuarioId: string;
  anoPadrao: number;
  /** Relatório 12 à parte (campo próprio: outra unidade, cliente tratado de forma diferente) */
  separado?: boolean;
}) {
  if (params.tipo === "VENDAS_PRODUTO") {
    const { paginas } = await extrairLinhasPdf(params.buffer);
    const rel = lerRelatorioVendas(paginas);
    const falha = !rel.meses.length
      ? "Não achei a linha dos meses (ex.: JAN/25 FEV/25 ...). Confira se é o Relatório de vendas por produto."
      : !rel.clientes.length ? `Achei os meses (${rel.meses.map((m) => m.rotulo).join(", ")}) mas nenhum cliente.` : null;
    if (falha) throw new ErroLeitura(falha, diagnosticoPdf(params.arquivoNome, paginas));
    // Cada relatório no seu campo: subir o da filial no campo normal apagaria os meses da matriz (e vice-versa)
    const daFilial = !!rel.filial && rel.filial !== "MATRIZ";
    if (!params.separado && daFilial) {
      throw new Error(`este Relatório 12 é da ${rel.filial}. Use o campo “Relatório 12 · Filial 2”.`);
    }
    if (params.separado && rel.filial === "MATRIZ") {
      throw new Error("este Relatório 12 é da MATRIZ. Use o campo “Relatório 12 · Faturado”.");
    }
    if (params.separado) prepararSeparado(rel);
    const comparacao = await comEscopo(ESCOPO_SISTEMA, async (tx) => {
      rel.avisos.push(...(await avisosDuplicidade(tx, rel)));
      return compararComGravado(tx, rel);
    });
    // Igual ao que já está gravado: descarta sozinho (fica registrado no histórico)
    return prisma.importacao.create({
      data: {
        tipo: params.tipo, arquivoNome: params.arquivoNome, usuarioId: params.usuarioId,
        status: comparacao.duplicado ? "DESCARTADA" : "PREVIA",
        linhas: rel.clientes.reduce((s, c) => s + c.produtos.length, 0),
        conteudo: { paginas: paginas.length, ...rel, comparacao } as unknown as Prisma.InputJsonValue,
      },
    });
  }
  if (params.tipo === "PEDIDOS_ABERTOS") {
    const { paginas } = await extrairLinhasPdf(params.buffer);
    if (!ehRelatorioPedidos(paginas)) {
      throw new ErroLeitura("Este PDF não parece o Relatório de pedidos em aberto (não achei o título “PEDIDOS EM ABERTO”).", diagnosticoPdf(params.arquivoNome, paginas));
    }
    const rel = lerPedidosAbertos(paginas);
    // Relatório sem nenhum pedido (Total Geral 0,00) é aceito: o programado fica vazio, como numa reimportação normal
    if (!rel.pedidos.length && !rel.vazio) throw new ErroLeitura("Achei o relatório, mas nenhum pedido (e o Total Geral não está zerado).", diagnosticoPdf(params.arquivoNome, paginas));
    const comparacao = await comEscopo(ESCOPO_SISTEMA, (tx) => compararPedidos(tx, rel));
    // Mesmo relatório de novo (nada muda): descarta sozinho
    return prisma.importacao.create({
      data: {
        tipo: params.tipo, arquivoNome: params.arquivoNome, usuarioId: params.usuarioId,
        status: comparacao.duplicado ? "DESCARTADA" : "PREVIA",
        linhas: rel.pedidos.length,
        conteudo: { paginas: paginas.length, ...rel, comparacao } as unknown as Prisma.InputJsonValue,
      },
    });
  }
  const { texto, paginas } = await extrairTextoPdf(params.buffer);
  const codigosVendedor = (await prisma.vendedor.findMany({ select: { codigo: true } })).map((v) => v.codigo);
  const op = { anoPadrao: params.anoPadrao, codigosVendedor };
  const resultado: Resultado<unknown> =
    params.tipo === "FATURAMENTO" ? lerFaturamento(texto, op)
    : params.tipo === "PROGRAMACAO" ? lerProgramacao(texto, op)
    : lerClientes(texto, op);

  return prisma.importacao.create({
    data: {
      tipo: params.tipo,
      arquivoNome: params.arquivoNome,
      usuarioId: params.usuarioId,
      linhas: resultado.linhas.length,
      conteudo: { paginas, ...resultado } as unknown as Prisma.InputJsonValue,
    },
  });
}

type Tx = Prisma.TransactionClient;

async function mapaClientes(tx: Tx) {
  const todos = await tx.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, vendedorId: true } });
  const m = new Map<string, { id: string; vendedorId: string | null }>();
  for (const c of todos) {
    m.set(normalizarNome(c.razaoSocial), c);
    if (c.nomeFantasia) m.set(normalizarNome(c.nomeFantasia), c);
  }
  return m;
}

async function obterCliente(
  tx: Tx, mapa: Awaited<ReturnType<typeof mapaClientes>>, nome: string, vendedorId: string | null,
) {
  const k = normalizarNome(nome);
  const existente = mapa.get(k);
  if (existente) return existente;
  const novo = await tx.cliente.create({ data: { razaoSocial: nome, vendedorId }, select: { id: true, vendedorId: true } });
  mapa.set(k, novo);
  return novo;
}

export async function confirmar(importacaoId: string, usuarioId: string) {
  const imp = await prisma.importacao.findUniqueOrThrow({ where: { id: importacaoId } });
  if (imp.status !== "PREVIA") throw new Error("Esta importação já foi processada.");
  if (imp.tipo === "VENDAS_PRODUTO") return confirmarVendasProduto(imp.id, imp.conteudo, usuarioId);
  if (imp.tipo === "PEDIDOS_ABERTOS") return confirmarPedidosAbertos(imp.id, imp.conteudo, usuarioId);
  const conteudo = imp.conteudo as unknown as Resultado<Record<string, unknown>>;

  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const vendedores = new Map(
      (await tx.vendedor.findMany({ select: { id: true, codigo: true } })).map((v) => [normalizarNome(v.codigo), v.id]),
    );
    const vend = (c: unknown) => (typeof c === "string" ? vendedores.get(normalizarNome(c)) ?? null : null);
    const mapa = await mapaClientes(tx);
    let gravadas = 0, duplicadas = 0;

    for (const l of conteudo.linhas) {
      if (imp.tipo === "FATURAMENTO") {
        const cli = await obterCliente(tx, mapa, String(l.cliente), vend(l.vendedorCodigo));
        // Sem número de nota no PDF, gera um identificador estável a partir da linha
        const numero = (l.numeroNota as string | null) ?? `IMP-${imp.id.slice(-6)}-${gravadas + duplicadas}`;
        const existe = await tx.notaFiscal.findUnique({ where: { numero_serie: { numero, serie: "1" } } });
        if (existe) { duplicadas++; continue; }
        await tx.notaFiscal.create({
          data: {
            numero, dataEmissao: new Date(String(l.data)), valorTotal: Number(l.valor),
            clienteId: cli.id, vendedorId: vend(l.vendedorCodigo) ?? cli.vendedorId, importacaoId: imp.id,
          },
        });
      } else if (imp.tipo === "PROGRAMACAO") {
        const cli = await obterCliente(tx, mapa, String(l.cliente), vend(l.vendedorCodigo));
        await tx.programacao.create({
          data: {
            dataPrevista: new Date(String(l.data)), valor: Number(l.valor),
            clienteId: cli.id, vendedorId: vend(l.vendedorCodigo) ?? cli.vendedorId, importacaoId: imp.id,
          },
        });
      } else {
        const cnpj = (l.cnpj as string | null) ?? undefined;
        const dados = {
          razaoSocial: String(l.razaoSocial), codigo: (l.codigo as string | null) ?? undefined,
          cidade: (l.cidade as string | null) ?? undefined, uf: (l.uf as string | null) ?? undefined,
          vendedorId: vend(l.vendedorCodigo) ?? undefined,
        };
        if (cnpj) await tx.cliente.upsert({ where: { cnpj }, create: { ...dados, cnpj }, update: dados });
        else await obterCliente(tx, mapa, dados.razaoSocial, dados.vendedorId ?? null);
      }
      gravadas++;
    }

    await tx.importacao.update({ where: { id: imp.id }, data: { status: "CONFIRMADA" } });
    await tx.auditoria.create({
      data: { usuarioId, acao: "importacao.confirmar", entidade: "importacao", entidadeId: imp.id, dados: { gravadas, duplicadas } },
    });
    return { gravadas, duplicadas };
  });
}
