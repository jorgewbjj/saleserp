import type { Prisma } from "@prisma/client";
import { comEscopo, ESCOPO_SISTEMA } from "../db";
import { normalizarNome } from "./texto";
import type { PedidoAberto, RelatorioPedidos } from "./pedidos-abertos";

type Tx = Prisma.TransactionClient;

const data = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoDe = (d: Date) => d.toISOString().slice(0, 10);

export type AcaoPedido = "novo" | "alterado" | "igual" | "baixado";

export interface ComparacaoPedidos {
  /** Uma ação por pedido do relatório, na mesma ordem */
  acoes: { numero: string; acao: AcaoPedido; antes?: { data: string; valor: number } }[];
  /** Pedidos que estavam no programado e sumiram do relatório (dentro do período): saem do programado */
  saem: { numero: string; cliente: string; data: string; valor: number }[];
  /** Programados lançados à mão no período do relatório: o relatório passa a valer no lugar deles */
  manuais: { id: string; cliente: string; data: string; valor: number }[];
  /** Nada muda no banco */
  duplicado: boolean;
}

/**
 * Compara o relatório com o programado gravado. A regra é: o relatório mais recente é a foto
 * dos pedidos em aberto. Pedido já gravado é atualizado (nunca duplica), pedido novo entra,
 * pedido que sumiu do relatório (até o fim do período) sai do programado como faturado.
 * Pedido "5 - BAIXADO" já saiu (nota emitida): não conta como programado.
 */
export async function compararPedidos(tx: Tx, rel: RelatorioPedidos): Promise<ComparacaoPedidos> {
  const fim = rel.periodoFim ? data(rel.periodoFim) : null;
  const inicio = rel.periodoInicio ? data(rel.periodoInicio) : null;
  const gravados = await tx.programacao.findMany({
    where: { pedido: { not: null } },
    select: { pedido: true, status: true, dataPrevista: true, valor: true, cliente: { select: { razaoSocial: true } } },
  });
  const porPedido = new Map(gravados.map((g) => [g.pedido!, g]));
  const noRelatorio = new Set(rel.pedidos.map((p) => p.numero));

  const acoes = rel.pedidos.map((p) => {
    const g = porPedido.get(p.numero);
    const antes = g ? { data: isoDe(g.dataPrevista), valor: Number(g.valor) } : undefined;
    if (p.baixado) return { numero: p.numero, acao: "baixado" as const, antes };
    if (!g) return { numero: p.numero, acao: "novo" as const };
    const igual = g.status === "PREVISTO" && antes!.data === p.data && Math.abs(antes!.valor - p.valor) < 0.01;
    return { numero: p.numero, acao: igual ? ("igual" as const) : ("alterado" as const), antes };
  });

  const saem = gravados
    .filter((g) => g.status === "PREVISTO" && !noRelatorio.has(g.pedido!) && (!fim || g.dataPrevista <= fim))
    .map((g) => ({ numero: g.pedido!, cliente: g.cliente.razaoSocial, data: isoDe(g.dataPrevista), valor: Number(g.valor) }));

  const manuais = inicio && fim
    ? (await tx.programacao.findMany({
        where: { pedido: null, status: "PREVISTO", dataPrevista: { gte: inicio, lte: fim } },
        select: { id: true, dataPrevista: true, valor: true, cliente: { select: { razaoSocial: true } } },
        orderBy: { dataPrevista: "asc" },
      })).map((m) => ({ id: m.id, cliente: m.cliente.razaoSocial, data: isoDe(m.dataPrevista), valor: Number(m.valor) }))
    : [];

  const baixadoMuda = (a: (typeof acoes)[number]) => a.acao === "baixado" && porPedido.get(a.numero)?.status === "PREVISTO";
  const duplicado = acoes.every((a) => a.acao === "igual" || (a.acao === "baixado" && !baixadoMuda(a)))
    && saem.length === 0 && manuais.length === 0;
  return { acoes, saem, manuais, duplicado };
}

async function clientePorCodigo(tx: Tx) {
  const todos = await tx.cliente.findMany({ select: { id: true, codigo: true, razaoSocial: true, nomeFantasia: true, vendedorId: true } });
  const porCodigo = new Map(todos.filter((c) => c.codigo).map((c) => [c.codigo!, c]));
  const porNome = new Map<string, (typeof todos)[number]>();
  for (const c of todos) {
    porNome.set(normalizarNome(c.razaoSocial), c);
    if (c.nomeFantasia) porNome.set(normalizarNome(c.nomeFantasia), c);
  }
  return async (p: PedidoAberto) => {
    const achado = porCodigo.get(p.clienteCodigo) ?? porNome.get(normalizarNome(p.cliente));
    if (achado) {
      if (!achado.codigo && p.clienteCodigo) {
        await tx.cliente.update({ where: { id: achado.id }, data: { codigo: p.clienteCodigo } });
        achado.codigo = p.clienteCodigo;
        porCodigo.set(p.clienteCodigo, achado);
      }
      return achado;
    }
    const [cidade, uf] = (p.cidade ?? "").split(/\s+-\s+/);
    const novo = await tx.cliente.create({
      data: { razaoSocial: p.cliente, codigo: p.clienteCodigo || null, cidade: cidade || null, uf: /^[A-Z]{2}$/.test(uf ?? "") ? uf : null },
      select: { id: true, codigo: true, razaoSocial: true, nomeFantasia: true, vendedorId: true },
    });
    if (novo.codigo) porCodigo.set(novo.codigo, novo);
    porNome.set(normalizarNome(novo.razaoSocial), novo);
    return novo;
  };
}

/** Grava o relatório de pedidos em aberto no programado (sem duplicar pedidos já gravados). */
export async function confirmarPedidosAbertos(importacaoId: string, conteudo: Prisma.JsonValue, usuarioId: string) {
  const rel = conteudo as unknown as RelatorioPedidos;
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    // Recalcula na hora de gravar (o banco pode ter mudado desde a prévia)
    const comp = await compararPedidos(tx, rel);
    const acharCliente = await clientePorCodigo(tx);
    const cont = { novos: 0, alterados: 0, iguais: 0, baixados: 0, sairam: comp.saem.length, manuais: comp.manuais.length };

    for (const [i, p] of rel.pedidos.entries()) {
      const acao = comp.acoes[i].acao;
      if (acao === "baixado") {
        // Já faturado: se estava como programado, sai
        const r = await tx.programacao.updateMany({
          where: { pedido: p.numero, status: "PREVISTO" }, data: { status: "FATURADO", situacao: p.status, importacaoId },
        });
        cont.baixados += r.count;
        continue;
      }
      if (acao === "igual") {
        await tx.programacao.update({ where: { pedido: p.numero }, data: { situacao: p.status, importacaoId } });
        cont.iguais++;
        continue;
      }
      const cli = await acharCliente(p);
      const dados = {
        dataPrevista: data(p.data), valor: p.valor, valorComIpi: p.total, situacao: p.status, status: "PREVISTO" as const,
        clienteId: cli.id, vendedorId: cli.vendedorId, importacaoId,
      };
      if (acao === "novo") {
        await tx.programacao.create({ data: { ...dados, pedido: p.numero } });
        cont.novos++;
      } else {
        // Já gravado: atualiza (mantém o aviso do Telegram já dado)
        await tx.programacao.update({ where: { pedido: p.numero }, data: dados });
        cont.alterados++;
      }
    }

    if (comp.saem.length) {
      await tx.programacao.updateMany({
        where: { pedido: { in: comp.saem.map((s) => s.numero) }, status: "PREVISTO" }, data: { status: "FATURADO" },
      });
    }
    if (comp.manuais.length) {
      await tx.programacao.updateMany({
        where: { id: { in: comp.manuais.map((m) => m.id) }, status: "PREVISTO" }, data: { status: "CANCELADO" },
      });
    }

    await tx.importacao.update({ where: { id: importacaoId }, data: { status: "CONFIRMADA" } });
    await tx.auditoria.create({
      data: { usuarioId, acao: "importacao.confirmar", entidade: "importacao", entidadeId: importacaoId, dados: cont },
    });
    return cont;
  });
}
