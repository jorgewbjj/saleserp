import type { Prisma } from "@prisma/client";
import { normalizarNome } from "./texto";
import type { RelatorioVendas } from "./vendas-produto";
import { chaveRelatorio, ehChaveSeparada } from "./relatorio-separado";

type Tx = Prisma.TransactionClient;

/**
 * Regra de duplicidade (pedido do Jorge):
 * - mês igual ao já gravado: nada muda;
 * - mês diferente: fica o relatório de MAIOR valor no mês (o maior é o mais atualizado);
 * - mês ainda não gravado: entra.
 */
export type AcaoMes = "novo" | "igual" | "substituir" | "manter" | "parcial";

export interface ComparacaoMes {
  ano: number; mes: number; rotulo: string;
  gravado: number; novo: number;
  linhasDiferentes: number;
  acao: AcaoMes;
}

export interface Comparacao {
  meses: ComparacaoMes[];
  /** Importações já gravadas com a mesma data base */
  mesmaData: { id: string; arquivo: string; quando: string; por: string }[];
  /** Todos os meses iguais ao que já está gravado */
  duplicado: boolean;
}

const cent = (v: number) => Math.round(v * 100);

/** Valores do relatório por mês -> (cliente|produto) */
function valoresRelatorio(rel: RelatorioVendas, porNome: boolean) {
  const m = new Map<string, Map<string, number>>();
  rel.meses.forEach((mm, i) => {
    const mapa = new Map<string, number>();
    for (const c of rel.clientes) for (const p of c.produtos) {
      const v = p.valores[i] ?? 0, q = p.quantidades[i] ?? 0;
      if (!v && !q) continue;
      const k = `${porNome ? normalizarNome(c.nome) : c.codigo}|${normalizarNome(p.produto)}`;
      mapa.set(k, (mapa.get(k) ?? 0) + v);
    }
    m.set(`${mm.ano}-${mm.mes}`, mapa);
  });
  return m;
}

export async function compararComGravado(tx: Tx, rel: RelatorioVendas, ignorarImportacaoId?: string): Promise<Comparacao> {
  const representante = chaveRelatorio(rel);
  // Relatório à parte: o cliente pode ter ficado com o código da matriz, então compara pelo nome
  const porNome = ehChaveSeparada(representante);
  const parciais = new Set(rel.mesesParciais ?? []);
  const gravadas = rel.meses.length
    ? await tx.vendaMensal.findMany({
        where: { representante, OR: rel.meses.map((m) => ({ ano: m.ano, mes: m.mes })) },
        select: { ano: true, mes: true, valor: true, cliente: { select: { codigo: true, razaoSocial: true } }, produto: { select: { codigo: true } } },
      })
    : [];
  const antigo = new Map<string, Map<string, number>>();
  for (const g of gravadas) {
    const km = `${g.ano}-${g.mes}`;
    const mapa = antigo.get(km) ?? new Map<string, number>();
    const k = `${porNome ? normalizarNome(g.cliente.razaoSocial) : g.cliente.codigo ?? normalizarNome(g.cliente.razaoSocial)}|${g.produto.codigo}`;
    mapa.set(k, (mapa.get(k) ?? 0) + Number(g.valor));
    antigo.set(km, mapa);
  }
  const novo = valoresRelatorio(rel, porNome);

  const meses: ComparacaoMes[] = rel.meses.map((m) => {
    const km = `${m.ano}-${m.mes}`;
    const a = antigo.get(km) ?? new Map<string, number>();
    const n = novo.get(km) ?? new Map<string, number>();
    const somaA = [...a.values()].reduce((s, v) => s + v, 0);
    const somaN = [...n.values()].reduce((s, v) => s + v, 0);
    let dif = 0;
    for (const k of new Set([...a.keys(), ...n.keys()])) if (cent(a.get(k) ?? 0) !== cent(n.get(k) ?? 0)) dif++;
    let acao: AcaoMes;
    if (parciais.has(m.rotulo)) acao = "parcial";
    else if (a.size === 0) acao = "novo";
    else if (dif === 0) acao = "igual";
    else acao = cent(somaN) >= cent(somaA) ? "substituir" : "manter";
    return { ano: m.ano, mes: m.mes, rotulo: m.rotulo, gravado: somaA, novo: somaN, linhasDiferentes: dif, acao };
  });

  const mesmas = rel.base
    ? await tx.importacao.findMany({
        where: {
          tipo: "VENDAS_PRODUTO", status: "CONFIRMADA", conteudo: { path: ["base"], equals: rel.base },
          ...(ignorarImportacaoId ? { id: { not: ignorarImportacaoId } } : {}),
        },
        select: { id: true, arquivoNome: true, criadoEm: true, usuario: { select: { nome: true } } },
        orderBy: { criadoEm: "desc" },
      })
    : [];

  const completos = meses.filter((m) => m.acao !== "parcial");
  return {
    meses,
    mesmaData: mesmas.map((i) => ({ id: i.id, arquivo: i.arquivoNome, quando: i.criadoEm.toISOString(), por: i.usuario.nome })),
    duplicado: completos.length > 0 && completos.every((m) => m.acao === "igual"),
  };
}
