import type { LinhaPos } from "./pdf";
import { lerValorBR } from "./texto";

/**
 * Leitor do "Relatório de pedidos em aberto por período" (fonte do PROGRAMADO).
 *
 * Estrutura do PDF (uma página pode cortar um cliente no meio):
 *   CLIENTE: 00000 NOME DO CLIENTE                         CIDADE - UF
 *   DT. FATUR. PED. DATA\ HORA ... STATUS                  (cabeçalho do pedido)
 *   DD/MM/AAAA 000000 AAAA-MM-DDhh:mm:ss VENDAS ... 5 - BAIXADO
 *   PRODUTO ONU\RIS TIPO QTDE VALOR IPI TOTAL VOLUME ...   (cabeçalho dos itens)
 *   PRODUTO X NA \ 100,00 1.000,00 0,00 1.000,00 50,00 CT ...
 *   Total Cliente 100,00 1.000,00 0,00 1.000,00
 *   ...
 *   Total Geral (soma de todos os clientes)
 *
 * Um cliente pode ter vários pedidos; o valor de cada pedido é a soma dos itens.
 * Valor do programado = coluna VALOR (sem IPI). O total com IPI fica guardado junto.
 */

export interface ItemPedido { produto: string; qtde: number; valor: number; ipi: number; total: number }

export interface PedidoAberto {
  numero: string;
  /** Data prevista de faturamento (DT. FATUR.), AAAA-MM-DD */
  data: string;
  clienteCodigo: string;
  cliente: string;
  cidade: string | null;
  transportadora: string | null;
  /** Texto do status como vem no relatório (ex.: "1 - SEM RESTRIÇÃO FINANCEIRA") */
  status: string;
  /** Status 5 - BAIXADO (só informativo: todo pedido do relatório entra no programado). */
  baixado: boolean;
  valor: number;
  ipi: number;
  total: number;
  itens: ItemPedido[];
}

export interface RelatorioPedidos {
  base: string | null;
  periodoInicio: string | null;
  periodoFim: string | null;
  representante: string | null;
  pedidos: PedidoAberto[];
  /** Conferências com os totais impressos no relatório */
  totalGeral: { valor: number; ipi: number; total: number } | null;
  /** Relatório sem nenhum pedido (Total Geral zerado): vale como "programado vazio". */
  vazio?: boolean;
  avisos: string[];
}

const RE_DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const RE_NUM = /^-?[\d.]+,\d{2}$/;

function iso(s: string): string | null {
  const m = s.match(RE_DATA);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const num = (s: string) => lerValorBR(s) ?? 0;
const centavos = (v: number) => Math.round(v * 100) / 100;

/** Números com centavos da linha, na ordem em que aparecem (QTDE, VALOR, IPI, TOTAL, VOLUME...). */
function numeros(l: LinhaPos) {
  return l.filter((i) => RE_NUM.test(i.s)).map((i) => num(i.s));
}

/**
 * Título com pedidos: "...PEDIDOS EM ABERTO...". Quando não há nenhum pedido o sistema imprime
 * só "RELATÓRIO DE PEDIDOS POR PERÍODO DE ... A ..." (sem "EM ABERTO"): também vale.
 */
export function ehRelatorioPedidos(paginas: LinhaPos[][]) {
  return paginas.slice(0, 1).flat().some((l) => {
    const t = l.map((i) => i.s).join(" ");
    return /PEDIDOS EM ABERTO/i.test(t) || /RELAT[OÓ]RIO DE PEDIDOS POR PER[IÍ]ODO/i.test(t);
  });
}

export function lerPedidosAbertos(paginas: LinhaPos[][]): RelatorioPedidos {
  const rel: RelatorioPedidos = {
    base: null, periodoInicio: null, periodoFim: null, representante: null, pedidos: [], totalGeral: null, avisos: [],
  };
  let cliente: { codigo: string; nome: string; cidade: string | null } | null = null;
  let pedido: PedidoAberto | null = null;
  let somaCliente = 0;

  for (const linhas of paginas) {
    for (const l of linhas) {
      const s0 = l[0]?.s ?? "";
      const texto = l.map((i) => i.s).join(" ");

      // Cabeçalho da página (repete em toda página)
      const per = texto.match(/PER[IÍ]ODO DE (\d{2}\/\d{2}\/\d{4}) A (\d{2}\/\d{2}\/\d{4})/i);
      if (per) { rel.periodoInicio ??= iso(per[1]); rel.periodoFim ??= iso(per[2]); continue; }
      const iBase = l.findIndex((i) => i.s === "BASE:");
      if (iBase >= 0) { rel.base ??= iso(l[iBase + 1]?.s ?? ""); continue; }
      const iRep = l.findIndex((i) => i.s === "REPRESENTANTE:");
      if (iRep >= 0) { rel.representante ??= l[iRep + 1]?.s ?? null; continue; }

      if (s0 === "CLIENTE:") {
        cliente = { codigo: l[1]?.s ?? "", nome: l[2]?.s ?? "", cidade: l[3]?.s ?? null };
        // Nome muito longo pode colar no código: "00000 NOME..."
        const m = cliente.codigo.match(/^(\d+)\s+(.+)$/);
        if (m) { cliente.cidade = cliente.nome || null; cliente.codigo = m[1]; cliente.nome = m[2]; }
        pedido = null; somaCliente = 0;
        continue;
      }

      // Linha do pedido: data de faturamento + número do pedido
      if (cliente && RE_DATA.test(s0) && /^\d{4,}$/.test(l[1]?.s ?? "")) {
        const data = iso(s0)!;
        const status = l.filter((i) => i.x >= 650).map((i) => i.s).join(" ").trim();
        const transp = l.find((i) => i.x >= 340 && i.x < 500)?.s ?? null;
        pedido = {
          numero: l[1].s, data, clienteCodigo: cliente.codigo, cliente: cliente.nome, cidade: cliente.cidade,
          transportadora: transp, status, baixado: /^5\b|BAIXADO/i.test(status), valor: 0, ipi: 0, total: 0, itens: [],
        };
        rel.pedidos.push(pedido);
        continue;
      }

      if (s0 === "Total Cliente" || texto.startsWith("Total Cliente")) {
        const [, valor] = numeros(l);
        if (valor !== undefined && Math.abs(centavos(somaCliente) - valor) > 0.05) {
          rel.avisos.push(`${cliente?.nome ?? "?"}: soma dos itens ${somaCliente.toFixed(2)} ≠ total do cliente ${valor.toFixed(2)}`);
        }
        pedido = null;
        continue;
      }
      if (texto.startsWith("Total Geral")) {
        const [, valor, ipi, total] = numeros(l);
        rel.totalGeral = { valor, ipi, total };
        pedido = null;
        continue;
      }
      if (/^(PRODUTO|DT\. FATUR|Peso Bruto|Posi[cç][oõ]es)/.test(s0) || texto.startsWith("Peso Bruto")) continue;

      // Item do pedido: começa na coluna do produto e traz QTDE, VALOR, IPI, TOTAL
      if (pedido && l[0].x < 100) {
        const n = numeros(l);
        if (n.length >= 4) {
          const [qtde, valor, ipi, total] = n;
          if (Math.abs(centavos(valor + ipi) - total) > 0.05) {
            rel.avisos.push(`Pedido ${pedido.numero} item ${s0}: valor + IPI ≠ total`);
          }
          pedido.itens.push({ produto: s0, qtde, valor, ipi, total });
          pedido.valor = centavos(pedido.valor + valor);
          pedido.ipi = centavos(pedido.ipi + ipi);
          pedido.total = centavos(pedido.total + total);
          somaCliente += valor;
        }
      }
    }
  }

  const soma = centavos(rel.pedidos.reduce((s, p) => s + p.valor, 0));
  if (rel.totalGeral && Math.abs(soma - rel.totalGeral.valor) > 0.05) {
    rel.avisos.push(`Soma dos pedidos ${soma.toFixed(2)} ≠ Total Geral ${rel.totalGeral.valor.toFixed(2)}`);
  }
  // O mesmo pedido pode aparecer cortado entre páginas: junta pelo número
  const porNumero = new Map<string, PedidoAberto>();
  for (const p of rel.pedidos) {
    const ja = porNumero.get(p.numero);
    if (!ja) { porNumero.set(p.numero, p); continue; }
    ja.itens.push(...p.itens);
    ja.valor = centavos(ja.valor + p.valor); ja.ipi = centavos(ja.ipi + p.ipi); ja.total = centavos(ja.total + p.total);
  }
  rel.pedidos = [...porNumero.values()];
  // Sem pedidos só é "vazio" se o próprio relatório disser Total Geral 0,00 (senão é erro de leitura)
  rel.vazio = rel.pedidos.length === 0 && rel.totalGeral !== null && Math.abs(rel.totalGeral.valor ?? 0) < 0.005
    && Math.abs(rel.totalGeral.total ?? 0) < 0.005;
  return rel;
}
