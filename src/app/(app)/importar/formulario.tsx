"use client";

import { useActionState } from "react";
import { enviarPdf } from "./actions";
import { previaAmostras } from "../clientes/amostras/importar";

type Estado = Awaited<ReturnType<typeof enviarPdf>>;

/** Envia o PDF. Se a conexão cair no meio (no iPhone aparece "Load failed"), mostra o aviso em vez de quebrar a tela. */
async function enviarComAviso(anterior: Estado, form: FormData): Promise<Estado> {
  try {
    return await enviarPdf(anterior, form);
  } catch (e) {
    if (e instanceof TypeError) {
      return { erro: "A conexão caiu durante o envio do PDF (sinal fraco ou o servidor reiniciando). Confira em “Últimas importações” abaixo se a prévia já apareceu; se não, tente de novo, de preferência no Wi-Fi." };
    }
    throw e;
  }
}

/** Um campo de envio por relatório: o tipo vai fixo no formulário. */
function CampoRelatorio({ tipo, titulo, descricao, separado }: { tipo: string; titulo: string; descricao: string; separado?: boolean }) {
  const [estado, acao, pendente] = useActionState(enviarComAviso, null);
  return (
    <form action={acao} className="card flex flex-col gap-3">
      <input type="hidden" name="tipo" value={tipo} />
      {separado && <input type="hidden" name="separado" value="1" />}
      <div>
        <h2 className="font-bold">{titulo}</h2>
        <p className="text-sm text-slate-600">{descricao}</p>
      </div>
      <label className="text-sm">
        Arquivo PDF
        <input name="arquivo" type="file" accept="application/pdf" required className="input mt-1" />
      </label>
      <button className="btn justify-center" disabled={pendente}>{pendente ? "Lendo PDF..." : "Gerar prévia"}</button>
      {estado?.erro && (
        <div className="space-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <p>{estado.erro}</p>
          {estado.diagnostico && (
            <>
              <p className="text-slate-700">Baixe o texto que o sistema leu do PDF e me mande, para eu ajustar a leitura:</p>
              <button type="button" className="btn-sec"
                onClick={() => {
                  const url = URL.createObjectURL(new Blob([estado.diagnostico!], { type: "text/plain;charset=utf-8" }));
                  const a = document.createElement("a");
                  a.href = url; a.download = "diagnostico-leitura.txt"; a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}>
                Baixar texto lido (diagnóstico)
              </button>
            </>
          )}
        </div>
      )}
    </form>
  );
}

type EstadoAmostras = Awaited<ReturnType<typeof previaAmostras>>;
async function enviarAmostras(a: EstadoAmostras, f: FormData): Promise<EstadoAmostras> {
  try { return await previaAmostras(a, f); } catch (e) {
    if (e instanceof TypeError) return { erro: "A conexão caiu durante o envio do PDF. Tente de novo, de preferência no Wi-Fi." };
    throw e;
  }
}

/** Relatório de amostras: a prévia abre na tela de Amostras (Clientes > Amostras). */
function CampoAmostras() {
  const [estado, acao, pendente] = useActionState(enviarAmostras, null);
  return (
    <form action={acao} className="card flex flex-col gap-3">
      <div>
        <h2 className="font-bold">Relatório de amostras</h2>
        <p className="text-sm text-slate-600">Relatório de solicitações de amostra. Registra as amostras enviadas e atualiza a situação (em teste, aprovada...) das que já estão no ERP; reimportar não duplica.</p>
      </div>
      <label className="text-sm">
        Arquivo PDF
        <input name="arquivo" type="file" accept="application/pdf" required className="input mt-1" />
      </label>
      <button className="btn justify-center" disabled={pendente}>{pendente ? "Lendo PDF..." : "Gerar prévia"}</button>
      {estado?.erro && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{estado.erro}</p>}
    </form>
  );
}

/** clienteSeparado: nome do cliente do último Relatório 12 à parte gravado (para o campo dizer de quem é) */
export function FormularioImportacao({ clienteSeparado }: { clienteSeparado?: string | null }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <CampoRelatorio tipo="VENDAS_PRODUTO" titulo="Relatório 12 · Faturado"
        descricao="Relatório diário de vendas por produto. É a fonte do faturado do mês; pode subir todo dia, a mesma data não duplica." />
      <CampoRelatorio tipo="PEDIDOS_ABERTOS" titulo="Pedidos em aberto · Programado"
        descricao="Relatório de pedidos em aberto por período. Atualiza a tabela de programado (cliente, data, valor sem IPI); reimportar não duplica." />
      <CampoRelatorio tipo="VENDAS_PRODUTO" separado titulo={`Relatório 12 · Filial 2${clienteSeparado ? ` (${clienteSeparado})` : ""}`}
        descricao="Relatório 12 à parte, do cliente tratado de forma diferente. Soma no faturado, na curva ABC e nos rankings, mas fica gravado separado: um relatório não apaga o outro. Pode subir todo dia." />
      <CampoAmostras />
    </div>
  );
}
