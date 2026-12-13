import { describe, expect, it } from "vitest";
import { montarContexto, type UsuarioDoContexto } from "@/lib/telegram/consultas";
import { LISTA_FERRAMENTAS, ferramentaLiberada } from "@/lib/telegram/ia-ferramentas";
import { PERMISSOES_DE_VALORES, RECUSA_VALORES, respostaSemValores, tirarValores } from "@/lib/telegram/sigilo";
import type { Papel } from "@prisma/client";

const usuario = (tipo: string | null, papel: Papel = "VENDEDOR", acessoTotal = false, extra: string[] = []) => ({
  id: "u1", nome: "Fulano", papel, vendedorId: "v1", ativo: true,
  telegramAvisosDesligados: [], permissoesExtra: extra, permissoesRemovidas: [], telegramAcessoTotal: acessoTotal,
  vendedor: tipo ? { tipo } : null,
}) as unknown as UsuarioDoContexto;

const escopoCarteira = { tudo: false as const, vendedorIds: ["v1"] };

describe("técnico e laboratório não veem valores no Telegram", () => {
  for (const tipo of ["TECNICO", "LABORATORIO"]) {
    for (const papel of ["VENDEDOR", "GERENTE", "DIRETOR", "FINANCEIRO", "FATURAMENTO"] as Papel[]) {
      it(`${tipo} com papel ${papel}, mesmo com acesso total e permissões extras, fica sem valores`, () => {
        const ctx = montarContexto(usuario(tipo, papel, true, ["margem.ver", "faturamento.ver"]), escopoCarteira as never);
        expect(ctx.tecnico).toBe(true);
        expect(ctx.acessoTotal).toBe(false);
        for (const p of PERMISSOES_DE_VALORES) expect(ctx.permissoes.has(p)).toBe(false);
        const liberadas = LISTA_FERRAMENTAS.filter((f) => ferramentaLiberada(ctx, f)).map((f) => f.definicao.name);
        for (const proibida of ["consulta_sql", "esquema_banco", "produtos_do_cliente", "clientes_do_produto", "ranking_produtos", "ranking_clientes", "faturado_por_mes", "resumo_meta_mes", "programado", "clientes_parados"]) {
          expect(liberadas).not.toContain(proibida);
        }
      });
    }
  }

  it("mesmo que uma permissão de valor escape, a ferramenta continua bloqueada para técnico", () => {
    const ctx = { tecnico: true, acessoTotal: true, permissoes: new Set(PERMISSOES_DE_VALORES) };
    for (const f of LISTA_FERRAMENTAS) {
      if (f.permissao === "acesso_total" || PERMISSOES_DE_VALORES.includes(f.permissao as never)) expect(ferramentaLiberada(ctx, f)).toBe(false);
    }
  });

  it("administrador marcado como técnico (Jorge) vê tudo", () => {
    const ctx = montarContexto(usuario("TECNICO", "ADMIN", true), escopoCarteira as never);
    expect(ctx.tecnico).toBe(false);
    expect(ctx.acessoTotal).toBe(true);
    for (const p of PERMISSOES_DE_VALORES) expect(ctx.permissoes.has(p)).toBe(true);
    expect(LISTA_FERRAMENTAS.filter((f) => ferramentaLiberada(ctx, f)).map((f) => f.definicao.name)).toContain("consulta_sql");
  });

  it("vendedor comum com acesso total continua com tudo", () => {
    const ctx = montarContexto(usuario("VENDEDOR", "VENDEDOR", true), escopoCarteira as never);
    expect(ctx.tecnico).toBe(false);
    expect(ctx.acessoTotal).toBe(true);
    expect(ctx.permissoes.has("faturamento.ver")).toBe(true);
    expect(LISTA_FERRAMENTAS.filter((f) => ferramentaLiberada(ctx, f)).map((f) => f.definicao.name)).toContain("consulta_sql");
  });

  it("tira campos de valor de qualquer resultado de ferramenta", () => {
    const r = tirarValores({
      cliente: "Malwee", cidade: "Jaraguá", vendedor: "Sandro",
      faturado_por_mes: [{ mes: "2026-11", faturado: 1000 }],
      produtos_12_meses: [{ produto: "X", quantidade: 10, faturado: 500, preco_medio: 5, valor: 3, mlr: 0.3 }],
      programado_em_aberto: [{ data: "2026-12-12", valor: 999 }],
      estrategias_abertas: [{ titulo: "Ampliar", potencial: 5000 }],
      prazo_pagamento: "30/60", total: 10, meta: 100,
      amostras: [{ produto: "Y", status: "ENVIADA", resultado: "aprovado por R$ 12,00" }],
    });
    expect(r).toEqual({
      cliente: "Malwee", cidade: "Jaraguá", vendedor: "Sandro",
      produtos_12_meses: [{ produto: "X", quantidade: 10 }],
      estrategias_abertas: [{ titulo: "Ampliar" }],
      amostras: [{ produto: "Y", status: "ENVIADA", resultado: "(valor oculto)" }],
    });
  });

  it("troca a resposta da IA pela recusa se aparecer dinheiro ou margem", () => {
    expect(respostaSemValores("O preço médio é R$ 12,50/kg")).toBe(RECUSA_VALORES);
    expect(respostaSemValores("Faturou 1.200 mil reais")).toBe(RECUSA_VALORES);
    expect(respostaSemValores("Margem de 32% no produto")).toBe(RECUSA_VALORES);
    expect(respostaSemValores("US$ 5 o kg")).toBe(RECUSA_VALORES);
    const ok = "Hoje: • Malwee — amostra do produto X\n• Rovitex — visita técnica (3 lotes, 250 kg)";
    expect(respostaSemValores(ok)).toBe(ok);
  });
});
