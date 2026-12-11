"use client";

import { useState } from "react";
import { lerValorBR } from "@/lib/importacao/texto";
import { campoMeta, valorCampo } from "@/lib/metas";
import { dica } from "@/lib/explicacoes";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const num = (s: string | undefined) => (s ? lerValorBR(s.trim()) ?? 0 : 0);
const curto = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "—");

/** Grade dos 12 meses com a meta da empresa e o total do ano, que se atualiza enquanto digita. */
export function GradeMetas({ ano, iniciais, editavel, acao }: {
  ano: number;
  iniciais: Record<string, number>;
  editavel: boolean;
  acao: (form: FormData) => Promise<void>;
}) {
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(iniciais).map(([k, v]) => [k, valorCampo(v)])),
  );
  const [mudou, setMudou] = useState(false);
  const total = MESES.reduce((s, _, i) => s + num(valores[campoMeta(i + 1, null)]), 0);

  const mudar = (nome: string, v: string) => { setValores((x) => ({ ...x, [nome]: v })); setMudou(true); };
  const arrumar = (nome: string) => {
    const v = lerValorBR((valores[nome] ?? "").trim());
    if (v !== null) setValores((x) => ({ ...x, [nome]: v ? valorCampo(v) : "" }));
  };

  return (
    <form action={acao} className="max-w-md space-y-3">
      <input type="hidden" name="ano" value={ano} />
      <div className="card p-0 sm:p-0">
        <table className="tabela">
          <thead>
            <tr><th>Mês</th><th className="text-right">Meta da empresa</th></tr>
          </thead>
          <tbody>
            {MESES.map((nomeMes, i) => {
              const nome = campoMeta(i + 1, null);
              return (
                <tr key={nome}>
                  <td className="font-medium">{nomeMes}</td>
                  <td className="p-1">
                    <input name={nome} value={valores[nome] ?? ""} inputMode="decimal" placeholder="—" disabled={!editavel}
                      aria-label={`Meta de ${nomeMes}`}
                      onChange={(e) => mudar(nome, e.target.value)} onBlur={() => arrumar(nome)}
                      className="input text-right font-semibold tabular-nums" />
                  </td>
                </tr>
              );
            })}
            <tr className="font-semibold">
              <td>Total {ano}</td>
              <td className="px-3 text-right tabular-nums"><span {...dica(`Soma das metas da empresa de janeiro a dezembro de ${ano}.`)}>{curto(total)}</span></td>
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
