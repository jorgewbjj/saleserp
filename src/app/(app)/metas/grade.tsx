"use client";

import { useState } from "react";
import { lerValorBR } from "@/lib/importacao/texto";
import { campoMeta, valorCampo } from "@/lib/metas";
import { dica, EXPLICA } from "@/lib/explicacoes";
import { aplicarCrescimento, type LinhaSugestao } from "@/lib/metas-sugestao";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const num = (s: string | undefined) => (s ? lerValorBR(s.trim()) ?? 0 : 0);
const curto = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "—");

/** Grade dos 12 meses com a meta da empresa e o total do ano, que se atualiza enquanto digita. */
export function GradeMetas({ ano, iniciais, editavel, acao, sugestao }: {
  ano: number;
  sugestao?: { baseAno: number; linhas: LinhaSugestao[] } | null;
  iniciais: Record<string, number>;
  editavel: boolean;
  acao: (form: FormData) => Promise<void>;
}) {
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(iniciais).map(([k, v]) => [k, valorCampo(v)])),
  );
  const [mudou, setMudou] = useState(false);
  const [cresc, setCresc] = useState("10");
  const crescPct = lerValorBR(cresc.trim()) ?? 0;
  const total = MESES.reduce((s, _, i) => s + num(valores[campoMeta(i + 1, null)]), 0);

  const mudar = (nome: string, v: string) => { setValores((x) => ({ ...x, [nome]: v })); setMudou(true); };
  const arrumar = (nome: string) => {
    const v = lerValorBR((valores[nome] ?? "").trim());
    if (v !== null) setValores((x) => ({ ...x, [nome]: v ? valorCampo(v) : "" }));
  };

  const preencher = () => {
    if (!sugestao) return;
    setValores((x) => {
      const r = { ...x };
      for (const l of sugestao.linhas) {
        const v = aplicarCrescimento(l.semCrescimento, crescPct);
        if (v !== null) r[campoMeta(l.mes, null)] = valorCampo(v);
      }
      return r;
    });
    setMudou(true);
  };

  return (
    <div className="flex flex-wrap items-start gap-4 sm:gap-6">
    <form action={acao} className="w-full max-w-md space-y-3">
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
    {editavel && sugestao && (
      <SugestaoMetas ano={ano} sugestao={sugestao} cresc={cresc} setCresc={setCresc} crescPct={crescPct} preencher={preencher} />
    )}
    </div>
  );
}

const FONTE: Record<string, string> = { relatorio: "Relatório 12", fotos: "fotos", forecast: "forecast" };
const inteiro = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }));

/** Sugestão: faturado do ano anterior ÷ dias úteis × dias úteis do ano da meta × (1 + crescimento). */
function SugestaoMetas({ ano, sugestao, cresc, setCresc, crescPct, preencher }: {
  ano: number;
  sugestao: { baseAno: number; linhas: LinhaSugestao[] };
  cresc: string; setCresc: (v: string) => void; crescPct: number; preencher: () => void;
}) {
  const b = sugestao.baseAno;
  const linhas = sugestao.linhas.map((l) => ({ ...l, meta: aplicarCrescimento(l.semCrescimento, crescPct) }));
  const soma = (f: (l: (typeof linhas)[number]) => number | null) => linhas.reduce((s, l) => s + (f(l) ?? 0), 0);
  if (!linhas.some((l) => l.meta !== null)) return null;
  return (
    <div className="card w-full max-w-2xl space-y-3 p-0 sm:p-0">
      <div className="space-y-2 px-3 pt-3 sm:px-4 sm:pt-4">
        <h2 className="font-bold">Sugestão pelo ritmo de {b}</h2>
        <p className="text-sm text-slate-600">
          <span {...dica(EXPLICA.sugestaoMeta(b, ano))}>Faturado de {b} por dia útil de cada mês × dias úteis do mesmo mês em {ano} + crescimento.</span>
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="cresc">Crescimento</label>
          <input id="cresc" value={cresc} onChange={(e) => setCresc(e.target.value)} inputMode="decimal" className="input w-20 text-right" />
          <span>%</span>
          <button type="button" onClick={preencher} className="btn-sec">Preencher as metas com a sugestão</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="tabela text-sm">
          <thead>
            <tr>
              <th>Mês</th>
              <th className="text-right"><span {...dica(EXPLICA.sugestaoBase(b), true)}>Faturado {b}</span></th>
              <th className="text-right"><span {...dica(EXPLICA.sugestaoDU, true)}>D.u. {b}</span></th>
              <th className="text-right">D.u. {ano}</th>
              <th className="text-right"><span {...dica(`Faturado de ${b} ÷ dias úteis de ${b}.`, true)}>Por d.u.</span></th>
              <th className="text-right"><span {...dica(`Por d.u. × dias úteis de ${ano} × (1 + crescimento), arredondado ao milhar.`, true)}>Sugestão {ano}</span></th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.mes}>
                <td>{MESES[l.mes - 1].slice(0, 3)}</td>
                <td className="text-right tabular-nums">
                  {inteiro(l.faturadoBase)}
                  {l.fonte && l.fonte !== "relatorio" && <span className="ml-1 text-xs text-amber-700">({FONTE[l.fonte]})</span>}
                </td>
                <td className="text-right tabular-nums">{l.duBase}</td>
                <td className="text-right tabular-nums">{l.duAlvo}</td>
                <td className="text-right tabular-nums">{inteiro(l.porDU)}</td>
                <td className="text-right font-semibold tabular-nums">{inteiro(l.meta)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td>Total</td>
              <td className="text-right tabular-nums">{inteiro(soma((l) => l.faturadoBase))}</td>
              <td className="text-right tabular-nums">{soma((l) => l.duBase)}</td>
              <td className="text-right tabular-nums">{soma((l) => l.duAlvo)}</td>
              <td></td>
              <td className="text-right tabular-nums"><span {...dica(`Soma das sugestões de ${ano}.`, true)}>{inteiro(soma((l) => l.meta))}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-3 pb-3 text-xs text-slate-500 sm:px-4">O botão só preenche os campos ao lado; nada muda até clicar em Salvar.</p>
    </div>
  );
}
