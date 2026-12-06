import { comEscopo, ESCOPO_SISTEMA } from "./db";
import type { RelatorioAmostras } from "./importacao/amostras";
import { normalizarNome } from "./importacao/texto";

export interface LinhaPrevia { cliente: string; codigo: string; clienteExiste: boolean; produto: string; mes: string; quantidade: number; jaRegistrada: boolean }

/** Compara a prévia com o que já existe: mesma empresa + mesmo produto + mesmo mês = já registrada. */
export async function compararPrevia(r: RelatorioAmostras): Promise<LinhaPrevia[]> {
  return comEscopo(ESCOPO_SISTEMA, async (tx) => {
    const clientes = await tx.cliente.findMany({ select: { id: true, codigo: true, razaoSocial: true, nomeFantasia: true } });
    const porCodigo = new Map(clientes.filter((c) => c.codigo).map((c) => [c.codigo!, c]));
    const porNome = new Map(clientes.flatMap((c) => [[normalizarNome(c.razaoSocial), c], ...(c.nomeFantasia ? [[normalizarNome(c.nomeFantasia), c]] : [])] as [string, typeof c][]));
    const ids = clientes.map((c) => c.id);
    const existentes = await tx.amostra.findMany({ where: { clienteId: { in: ids } }, select: { clienteId: true, produto: true, dataEnvio: true } });
    const chave = (cli: string, prod: string, mes: string) => `${cli}|${normalizarNome(prod)}|${mes}`;
    const ja = new Set(existentes.map((a) => chave(a.clienteId, a.produto, a.dataEnvio.toISOString().slice(0, 7))));
    const linhas: LinhaPrevia[] = [];
    for (const c of r.clientes) {
      const cli = porCodigo.get(c.codigo) ?? porNome.get(normalizarNome(c.nome));
      for (const it of c.itens) for (const [mes, q] of Object.entries(it.meses)) {
        if (q <= 0) continue;
        linhas.push({ cliente: c.nome, codigo: c.codigo, clienteExiste: !!cli, produto: it.produto, mes, quantidade: q, jaRegistrada: !!cli && ja.has(chave(cli.id, it.produto, mes)) });
      }
    }
    return linhas;
  });
}

