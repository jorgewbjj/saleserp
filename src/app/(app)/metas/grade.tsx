"use client";

import { useMemo, useState } from "react";
import { lerValorBR } from "@/lib/importacao/texto";
import { campoMeta, valorCampo } from "@/lib/metas";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const num = (s: string | undefined) => (s ? lerValorBR(s.trim()) ?? 0 : 0);
const curto = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "—");

/** Grade 12 meses x (empresa + vendedores), com somas que se atualizam enquanto digita. */
export function GradeMetas({ ano, vendedores, iniciais, editavel, acao }: {
  ano: number;
  vendedores: { id: string; nome: string; ativo: boolean }[];
  iniciais: Record<string, number>;
  editavel: boolean;
  acao: (form: FormData) => Promise<void>;
}) {
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(iniciais).map(([k, v]) => [k, valorCampo(v)])),
  );
  const [mudou, setMudou] = useState(false);
  const quem = useMemo(() => [null, ...vendedores.map((v) => v.id)], [vendedores]);
  const somaVend = (mes: number) => vendedores.reduce((s, v) => s + num(valores[campoMeta(mes, v.id)]), 0);
  const somaCol = (q: string | null) => Array.from({ length: 12 }, (_, i) => num(valores[campoMeta(i + 1, q)])).reduce((a, b) => a + b, 0);
  const totalVend = Array.from({ length: 12 }, (_, i) => somaVend(i + 1)).reduce((a, b) => a + b, 0);

  const mudar = (nome: string, v: string) => { setValores((x) => ({ ...x, [nome]: v })); setMudou(true); };
  const arrumar = (nome: string) => {
    const v = lerValorBR((valores[nome] ?? "").trim());
    if (v !== null) setValores((x) => ({ ...x, [nome]: v ? valorCampo(v) : "" }));
  };

  return (
    <form action={acao} className="space-y-3">
      <input type="hidden" name="ano" value={ano} />
      <input type="hidden" name="vendedores" value={vendedores.map((v) => v.id).join(",")} />
      <div className="card overflow-x-auto p-0 sm:p-0">
        <table className="tabela min-w-max">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white">Mês</th>
              <th className="text-right">Empresa</th>
              {vendedores.map((v) => <th key={v.id} className="text-right">{v.nome}{!v.ativo && " (inativo)"}</th>)}
              {vendedores.length > 0 && <th className="text-right">Soma vendedores</th>}
            </tr>
          </thead>
          <tbody>
            {MESES.map((nomeMes, i) => {
              const mes = i + 1;
              const emp = num(valores[campoMeta(mes, null)]);
              const sv = somaVend(mes);
              return (
                <tr key={mes}>
                  <td className="sticky left-0 z-10 bg-white font-medium">{nomeMes}</td>
                  {quem.map((q) => {
                    const nome = campoMeta(mes, q);
                    return (
                      <td key={nome} className="p-1">
                        <input name={nome} value={valores[nome] ?? ""} inputMode="decimal" placeholder="—" disabled={!editavel}
                          aria-label={`Meta ${nomeMes} ${q ? vendedores.find((v) => v.id === q)?.nome : "empresa"}`}
                          onChange={(e) => mudar(nome, e.target.value)} onBlur={() => arrumar(nome)}
                          className={`input w-36 text-right tabular-nums ${q === null ? "font-semibold" : ""}`} />
                      </td>
                    );
                  })}
                  {vendedores.length > 0 && (
                    <td className={`text-right tabular-nums ${emp && sv && Math.abs(emp - sv) > 0.5 ? "text-amber-700" : "text-slate-500"}`}
                      title={emp && sv && Math.abs(emp - sv) > 0.5 ? "A soma dos vendedores é diferente da meta da empresa" : undefined}>
                      {curto(sv)}
                    </td>
                  )}
                </tr>
              );
            })}
            <tr className="font-semibold">
              <td className="sticky left-0 z-10 bg-white">Total {ano}</td>
              {quem.map((q) => <td key={q ?? "e"} className="px-3 text-right tabular-nums">{curto(somaCol(q))}</td>)}
              {vendedores.length > 0 && <td className="text-right tabular-nums">{curto(totalVend)}</td>}
            </tr>
          </tbody>
        </table>
      </div>
      {editavel && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn">Salvar metas de {ano}</button>
          {mudou && <span className="text-sm text-amber-700">Há alterações não salvas.</span>}
        </div>
      )}
    </form>
  );
}
