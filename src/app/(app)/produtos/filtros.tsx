import { chaveMes, deIdx, type Periodo } from "@/lib/produtos";
import { rotuloMes } from "@/lib/vendas";
import { BuscaEmpresa } from "@/components/busca-empresa";
import { nomeCliente } from "@/lib/nome-curto";
import { dica } from "@/lib/explicacoes";
import { EXPLICA_LINHA, LINHAS } from "@/lib/linha-produto";

/** Textos do período escolhido e do período anterior de mesmo tamanho (ex.: "set/26 a nov/26"). */
export function textosPeriodo(per: Periodo) {
  const r = (i: number) => rotuloMes(deIdx(i).ano, deIdx(i).mes);
  const faixa = (ms: number[]) => (ms.length === 1 ? r(ms[0]) : `${r(ms[0])} a ${r(ms.at(-1)!)}`);
  return { per: faixa(per.meses), ant: faixa(per.anteriores) };
}

/** Formulário de filtros (GET): período, cliente, vendedor e busca. */
export function Filtros({ per, sp, clientes, vendedores, acao, busca = true, mostrarCliente = true, manter = {} }: {
  per: Periodo; sp: Record<string, string | undefined>;
  clientes: { id: string; razaoSocial: string; nomeCurto: string | null; codigo: string | null }[];
  vendedores: { id: string; nome: string }[]; acao: string; busca?: boolean; mostrarCliente?: boolean;
  /** Parâmetros da página que o formulário deve manter (campos escondidos). */
  manter?: Record<string, string | undefined>;
}) {
  const opMes = per.disponiveis.map((i) => <option key={i} value={chaveMes(i)}>{rotuloMes(deIdx(i).ano, deIdx(i).mes)}</option>);
  return (
    <form action={acao} className="card grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
      {Object.entries(manter).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <label className="text-xs text-slate-500">De
        <select name="de" defaultValue={chaveMes(per.de)} className="input mt-1">{opMes}</select>
      </label>
      <label className="text-xs text-slate-500">Até
        <select name="ate" defaultValue={chaveMes(per.ate)} className="input mt-1">{opMes}</select>
      </label>
      {mostrarCliente && (
        <div className="col-span-2 text-xs text-slate-500 sm:col-span-1 lg:w-72">Cliente
          <BuscaEmpresa className="mt-1" name="cliente" valor={sp.cliente ?? ""} vazio="Todos os clientes" placeholder="Todos os clientes"
            opcoes={clientes.map((c) => ({ id: c.id, nome: nomeCliente(c), codigo: c.codigo, completo: c.razaoSocial }))} />
        </div>
      )}
      {vendedores.length > 0 && (
        <label className="text-xs text-slate-500">Vendedor
          <select name="vendedor" defaultValue={sp.vendedor ?? ""} className="input mt-1">
            <option value="">Todos</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            <option value="sem">Sem vendedor</option>
          </select>
        </label>
      )}
      <label className="text-xs text-slate-500"><span {...dica(`Linha de produto: ${EXPLICA_LINHA}.`)}>Linha</span>
        <select name="linha" defaultValue={sp.linha ?? ""} className="input mt-1">
          <option value="">Todos os produtos</option>
          {Object.entries(LINHAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {busca && (
        <label className="text-xs text-slate-500">Produto
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Ex.: SOFT" className="input mt-1" />
        </label>
      )}
      <button className="btn col-span-2 sm:col-span-1">Aplicar</button>
    </form>
  );
}

/** Mantém os filtros ao navegar entre lista, detalhe e exportação. */
export function qs(sp: Record<string, string | undefined>, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  for (const k of ["de", "ate", "cliente", "vendedor", "linha", "q"]) if (sp[k]) p.set(k, sp[k]!);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Selo ▲/▼ de variação; `explica` = texto da dica, com os meses comparados. */
export function Variacao({ atual, anterior, explica }: { atual: number; anterior: number; explica: string }) {
  if (!anterior) return atual > 0 ? <span className="text-slate-400" {...dica(explica, true)}>novo</span> : <span className="text-slate-300">—</span>;
  const v = (atual / anterior - 1) * 100;
  return (
    <span {...dica(explica, true)} className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${v >= 0 ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
      {v >= 0 ? "▲ +" : "▼ −"}{Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
    </span>
  );
}
