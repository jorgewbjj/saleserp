/** Agrupa os pedidos programados do mesmo cliente numa linha só (tela Programação).
 *  Junta por cliente dentro do mesmo mês da data de faturar, para o "Total do mês" e
 *  "Próximos meses" continuarem batendo com as linhas. A linha fica na posição do
 *  primeiro pedido do cliente; a data mostrada é a mais próxima (menor). */

export interface PedidoProgramado { id: string; cliente: string; vendedor: string | null; data: string; valor: number }

export interface GrupoProgramado<T extends PedidoProgramado = PedidoProgramado> {
  chave: string;
  cliente: string;
  vendedor: string | null; // nome se todos os pedidos têm o mesmo vendedor; senão o do primeiro
  data: string;            // data mais próxima (menor) entre os pedidos
  dataFinal: string;       // maior data (igual a `data` quando todas iguais)
  valor: number;           // soma dos pedidos
  pedidos: T[];
}

const normaliza = (s: string) => s.trim().toUpperCase();

export function agruparProgramado<T extends PedidoProgramado>(itens: T[]): GrupoProgramado<T>[] {
  const grupos = new Map<string, GrupoProgramado<T>>();
  for (const p of itens) {
    const chave = `${normaliza(p.cliente)}|${p.data.slice(0, 7)}`;
    const g = grupos.get(chave);
    if (!g) {
      grupos.set(chave, { chave, cliente: p.cliente, vendedor: p.vendedor, data: p.data, dataFinal: p.data, valor: p.valor, pedidos: [p] });
      continue;
    }
    g.pedidos.push(p);
    g.valor += p.valor;
    if (p.data < g.data) g.data = p.data;
    if (p.data > g.dataFinal) g.dataFinal = p.data;
    if (!g.vendedor && p.vendedor) g.vendedor = p.vendedor;
  }
  for (const g of grupos.values()) g.valor = Math.round(g.valor * 100) / 100;
  return [...grupos.values()];
}
