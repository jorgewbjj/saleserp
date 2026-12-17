import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({
  tarefas: [] as Record<string, unknown>[],
  envios: [] as { referencia: string; mensagemId?: bigint }[],
  updates: [] as { where: { id: string }; data: Record<string, unknown> }[],
  ia: null as unknown,
}));
vi.mock("@/lib/db", () => {
  const tx = {
    estrategia: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => banco.tarefas.filter((t) => where.id.in.includes(t.id as string)),
      update: async (a: { where: { id: string }; data: Record<string, unknown> }) => { banco.updates.push(a); return {}; },
    },
    auditoria: { create: async () => ({}) },
  };
  return {
    ESCOPO_SISTEMA: {},
    comEscopo: async (_e: unknown, f: (t: typeof tx) => unknown) => f(tx),
    prisma: {
      telegramEnvio: {
        findFirst: async ({ where }: { where: { mensagemId: bigint } }) => banco.envios.find((e) => e.mensagemId === where.mensagemId) ?? null,
        findMany: async () => banco.envios,
      },
    },
  };
});
vi.mock("@/lib/tempo-real", () => ({ avisar: () => undefined }));
vi.mock("@/lib/telegram/ia", () => ({ extrairJson: async () => banco.ia }));

import {
  idsDaRef, lerRespostaTarefa, refTarefas, responderTarefas, tarefasDaMensagem,
} from "@/lib/telegram/tarefas-resposta";
import { idsPendenciasVisita, type TarefaVisita } from "@/lib/telegram/visitas-pendencias";
import type { Contexto } from "@/lib/telegram/consultas";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const hoje = d("2026-12-17");
const tarefa = (id: string, x: Record<string, unknown> = {}) => ({
  id, ano: 2026, titulo: `Tarefa ${id}`, produto: null, status: "A_FAZER", prazo: null, descricao: null,
  vendedorId: "v1", responsaveis: ["v1"], cliente: { razaoSocial: `CLIENTE ${id} LTDA`, nomeCurto: `Cli ${id}` }, ...x,
});
const ctx = (x: Partial<{ vendedorId: string | null; perms: string[] }> = {}) => ({
  usuario: { id: "u1", nome: "Sandro", vendedorId: x.vendedorId === undefined ? "v1" : x.vendedorId },
  permissoes: new Set(x.perms ?? []),
}) as unknown as Contexto;

beforeEach(() => { banco.tarefas = []; banco.envios = []; banco.updates = []; banco.ia = null; });

describe("referência das tarefas no envio", () => {
  it("guarda e lê os ids na ordem", () => {
    expect(refTarefas([])).toBeUndefined();
    expect(idsDaRef(refTarefas(["a", "b"]))).toEqual(["a", "b"]);
    expect(idsDaRef("amostra:x")).toEqual([]);
  });
  it("ids do aviso de visita seguem a ordem mostrada (prazo)", () => {
    const t = (id: string, prazo: Date | null): TarefaVisita => ({ id, titulo: id, produto: null, status: "A_FAZER", prazo, responsaveis: [], outroCliente: null });
    expect(idsPendenciasVisita([t("sem", null), t("depois", d("2026-12-20")), t("antes", d("2026-12-01"))])).toEqual(["antes", "depois", "sem"]);
  });
  it("acha as tarefas da mensagem respondida", async () => {
    banco.envios = [{ referencia: "tarefas:a,b", mensagemId: BigInt(10) }];
    expect(await tarefasDaMensagem("u1", 10)).toEqual(["a", "b"]);
    expect(await tarefasDaMensagem("u1", 11)).toBeNull();
    expect(await tarefasDaMensagem("u1", undefined)).toBeNull();
  });
});

describe("resposta sem IA (palavras-chave)", () => {
  it("entende feito, em andamento, cancelar e novo prazo", () => {
    expect(lerRespostaTarefa("Feito!", hoje).status).toBe("CONCLUIDA");
    expect(lerRespostaTarefa("comecei hoje, aguardando o cliente", hoje).status).toBe("EM_ANDAMENTO");
    expect(lerRespostaTarefa("cliente desistiu, pode cancelar", hoje).status).toBe("CANCELADA");
    const r = lerRespostaTarefa("adiar para 20/12", hoje);
    expect(r.status).toBeNull();
    expect(r.prazo?.toISOString().slice(0, 10)).toBe("2026-12-20");
  });
});

describe("atualizar tarefas pela resposta", () => {
  it("aplica o que a IA leu: status, prazo e observação na descrição", async () => {
    banco.tarefas = [tarefa("a"), tarefa("b", { descricao: "antiga" })];
    banco.ia = { atualizacoes: [
      { tarefa: 1, situacao: "concluida", prazo: "", observacao: "" },
      { tarefa: 2, situacao: "", prazo: "2026-12-22", observacao: "cliente pediu nova cotação" },
    ] };
    const r = await responderTarefas(ctx(), "a primeira feita, a outra fica pro dia 22", hoje, ["a", "b"]);
    expect(r).toContain("Planejamento atualizado");
    expect(r).toContain("✅ concluída");
    expect(r).toContain("prazo 22/12");
    expect(banco.updates[0]).toMatchObject({ where: { id: "a" }, data: { status: "CONCLUIDA", atualizadoPor: "Sandro" } });
    const b = banco.updates[1].data;
    expect(b.status).toBeUndefined();
    expect((b.prazo as Date).toISOString().slice(0, 10)).toBe("2026-12-22");
    expect(b.descricao).toBe("antiga\n17/12 (Telegram, Sandro): cliente pediu nova cotação");
  });

  it("mensagem solta que não é sobre tarefa segue o fluxo normal", async () => {
    banco.tarefas = [tarefa("a")];
    banco.envios = [{ referencia: "tarefas:a" }];
    banco.ia = { atualizacoes: [] };
    expect(await responderTarefas(ctx(), "quanto faturamos hoje?", hoje, null)).toBeNull();
    expect(banco.updates).toHaveLength(0);
  });

  it("mensagem solta sobre tarefa avisada atualiza", async () => {
    banco.tarefas = [tarefa("a"), tarefa("b")];
    banco.envios = [{ referencia: "tarefas:a,b" }];
    banco.ia = { atualizacoes: [{ tarefa: 2, situacao: "em_andamento" }] };
    expect(await responderTarefas(ctx(), "a do Cli b está em andamento", hoje, null)).toContain("em andamento");
    expect(banco.updates.map((u) => u.where.id)).toEqual(["b"]);
  });

  it("quem não é responsável nem tem cliente.editar não altera", async () => {
    banco.tarefas = [tarefa("a", { vendedorId: "v9", responsaveis: ["v9"] })];
    banco.ia = { atualizacoes: [{ tarefa: 1, situacao: "concluida" }] };
    expect(await responderTarefas(ctx(), "feito", hoje, ["a"])).toContain("sem permissão");
    expect(banco.updates).toHaveLength(0);
    expect(await responderTarefas(ctx({ perms: ["cliente.editar"] }), "feito", hoje, ["a"])).toContain("concluída");
  });

  it("sem IA: resposta a uma tarefa só usa palavras-chave", async () => {
    banco.tarefas = [tarefa("a")];
    expect(await responderTarefas(ctx(), "feito", hoje, ["a"])).toContain("concluída");
    banco.tarefas = [tarefa("a"), tarefa("b")];
    banco.updates = [];
    expect(await responderTarefas(ctx(), "feito", hoje, ["a", "b"])).toContain("Não entendi qual tarefa");
    expect(banco.updates).toHaveLength(0);
  });

  it("tarefas já fechadas avisam em vez de mudar", async () => {
    banco.tarefas = [tarefa("a", { status: "CONCLUIDA" })];
    expect(await responderTarefas(ctx(), "feito", hoje, ["a"])).toContain("já não estão abertas");
  });
});
