"use client";

import { useMemo } from "react";
import { BuscaEmpresa, normalizar, type OpcaoEmpresa } from "@/components/busca-empresa";
import { juntarProdutos, separarProdutos } from "@/lib/lista-produtos";

/**
 * Escolha de um ou mais produtos: cada escolhido vira uma etiqueta (✕ tira) e o campo abaixo adiciona outro.
 * O valor é texto com os nomes separados por "; " (ver lib/lista-produtos).
 */
export function BuscaProdutos({ opcoes, valor, aoMudar, cadastrar, desabilitado, placeholder = "Produto / linha" }: {
  opcoes: OpcaoEmpresa[]; valor: string | null; aoMudar: (v: string | null) => void;
  /** Cadastra o nome digitado; recebe a lista atual para acrescentar o novo nela. */
  cadastrar?: (nome: string, atuais: string[]) => void;
  desabilitado?: boolean; placeholder?: string;
}) {
  const atuais = useMemo(() => separarProdutos(valor), [valor]);
  // Já escolhidos saem da lista de sugestões
  const livres = useMemo(() => {
    const ja = new Set(atuais.map((p) => normalizar(p)));
    return opcoes.filter((o) => !ja.has(normalizar(o.nome)));
  }, [opcoes, atuais]);

  return (
    <div className="flex flex-col gap-1">
      {atuais.length > 0 && (
        <div className="flex flex-wrap gap-1 px-1 pt-1">
          {atuais.map((p) => (
            <span key={p} className="inline-flex max-w-full items-start gap-0.5 rounded-md bg-slate-100 py-0.5 pl-2 pr-0.5 text-xs font-medium text-slate-700">
              <span className="break-words leading-tight" title={p}>{p}</span>
              {!desabilitado && (
                <button type="button" aria-label={`Tirar ${p}`} title="Tirar"
                  onClick={() => aoMudar(juntarProdutos(atuais.filter((x) => x !== p)))}
                  className="rounded px-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">✕</button>
              )}
            </span>
          ))}
        </div>
      )}
      {!desabilitado && (
        <BuscaEmpresa modo="nome" opcoes={livres} valor="" rotulo={atuais.length ? "Adicionar produto" : "Produto"}
          placeholder={atuais.length ? "+ outro produto" : placeholder} nomeItem="produto" semIcone classeCampo="celula text-slate-600"
          aoEscolher={(nome) => aoMudar(juntarProdutos([...atuais, nome]))}
          criar={cadastrar ? { rotulo: "Cadastrar produto", acao: (nome) => cadastrar(nome, atuais) } : undefined} />
      )}
      {desabilitado && !atuais.length && <span className="celula text-slate-400">—</span>}
    </div>
  );
}
