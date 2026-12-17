import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({
  clientes: [] as { id: string; razaoSocial: string; nomeFantasia: string | null; nomeCurto: string | null; codigo: string | null; vendedorId: string | null }[],
  equipe: [{ id: "v1", nome: "Sandro", codigo: "SANDRO" }, { id: "v2", nome: "Beto", codigo: "BETO" }],
  criadas: [] as Record<string, unknown>[],
  ia: [] as unknown[],
}));
vi.mock("@/lib/db", () => {
  const tx = {
    cliente: {
      findMany: async () => banco.clientes,
      findUnique: async ({ where }: { where: { id: string } }) => banco.clientes.find((c) => c.id === where.id) ?? null,
    },
    estrategia: { create: async ({ data }: { data: Record<string, unknown> }) => { banco.criadas.push(data); return { id: "e1", ano: data.ano }; } },
    auditoria: { create: async () => ({}) },
    vendedor: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => banco.equipe.filter((v) => where.id.in.includes(v.id)) },
  };
  return {
    ESCOPO_SISTEMA: {},
    comEscopo: async (_e: unknown, f: (t: typeof tx) => unknown) => f(tx),
    prisma: { vendedor: { findMany: async () => banco.equipe } },
  };
});
vi.mock("@/lib/tempo-real", () => ({ avisar: () => undefined }));
vi.mock("@/lib/telegram/ia", () => ({ extrairJson: async () => banco.ia.shift() ?? null }));
vi.mock("@/lib/telegram/ia-ferramentas", async () => {
  const { melhores, notaBusca } = await import("@/lib/telegram/busca");
  return {
    acharClientes: async (_tx: unknown, q: string, max = 10) =>
      melhores(banco.clientes, (c) => notaBusca(q, c.razaoSocial, c.nomeFantasia, c.nomeCurto, c.codigo), max).map((x) => x.item),
  };
});

import { esquecerRascunho, pedeTarefaNova, rascunhoDe, tratarTarefaNova } from "@/lib/telegram/tarefa-nova";
import type { Contexto } from "@/lib/telegram/consultas";

const hoje = new Date("2026-12-17T00:00:00Z");
const ctx = (perms = ["cliente.editar"]) => ({
  usuario: { id: "u1", nome: "Jorge", vendedorId: "v2" }, permissoes: new Set(perms), escopo: { tudo: true },
}) as unknown as Contexto;
const cli = (id: string, razaoSocial: string, vendedorId: string | null = "v1") => ({ id, razaoSocial, nomeFantasia: null, nomeCurto: null, codigo: null, vendedorId });

beforeEach(() => {
  banco.clientes = [cli("c1", "MALWEE MALHAS LTDA"), cli("c2", "KARSTEN SA"), cli("c3", "KARSTEN NORDESTE SA")];
  banco.criadas = []; banco.ia = [];
  esquecerRascunho("u1");
});

describe("pedido de tarefa nova", () => {
  it("reconhece o pedido e ignora perguntas sobre tarefas", () => {
    expect(pedeTarefaNova("Cria uma tarefa na Malwee: apresentar o Hanierperse")).toBe(true);
    expect(pedeTarefaNova("nova tarefa para a Karsten")).toBe(true);
    expect(pedeTarefaNova("anota aí uma tarefa pro Beto")).toBe(true);
    expect(pedeTarefaNova("quais tarefas vencem hoje?")).toBe(false);
    expect(pedeTarefaNova("feito, a tarefa da Malwee")).toBe(false);
  });
});

describe("criar tarefa pelo Telegram", () => {
  it("cria direto quando tem tudo", async () => {
    banco.ia = [{ cliente: "Malwee", tarefa: "Apresentar o Hanierperse", produto: "Hanierperse", prazo: "2027-01-20", responsaveis: ["Sandro"] }];
    const r = await tratarTarefaNova(ctx(), "criar tarefa na Malwee: apresentar o Hanierperse até 20/01, responsável Sandro", hoje);
    expect(r).toContain("Tarefa criada no Planejamento 2027");
    expect(banco.criadas[0]).toMatchObject({ ano: 2027, clienteId: "c1", vendedorId: "v1", titulo: "Apresentar o Hanierperse", produto: "Hanierperse", responsaveis: ["v1"], prioridade: "MEDIA" });
    expect(rascunhoDe("u1")).toBeNull();
  });

  it("pergunta o que falta e completa com a resposta", async () => {
    banco.ia = [{ cliente: "Malwee", tarefa: "Levar amostra" }];
    const r1 = await tratarTarefaNova(ctx(), "nova tarefa na Malwee, levar amostra", hoje);
    expect(r1).toContain("Qual o <b>prazo</b>?");
    expect(r1).toContain("MALWEE MALHAS LTDA");
    expect(banco.criadas).toHaveLength(0);
    banco.ia = [{ sem_prazo: true }];
    const r2 = await tratarTarefaNova(ctx(), "sem prazo", hoje);
    expect(r2).toContain("Prazo: sem prazo");
    expect(r2).toContain("Responsável: Sandro"); // carteira do cliente
    expect(banco.criadas[0]).toMatchObject({ ano: 2026, prazo: null, responsaveis: ["v1"] });
  });

  it("cliente parecido com mais de um: pergunta qual e aceita o número", async () => {
    banco.ia = [{ cliente: "Karsten", tarefa: "Visitar", prazo: "2026-12-20" }];
    const r1 = await tratarTarefaNova(ctx(), "tarefa nova na Karsten: visitar dia 20", hoje);
    expect(r1).toContain("Achei mais de um cliente");
    expect(r1).toContain("2. KARSTEN NORDESTE SA");
    banco.ia = [{ cliente_opcao: 2 }];
    expect(await tratarTarefaNova(ctx(), "a segunda", hoje)).toContain("Tarefa criada");
    expect(banco.criadas[0]).toMatchObject({ clienteId: "c3" });
  });

  it("cliente não achado e responsável fora da Equipe viram pergunta", async () => {
    banco.ia = [{ cliente: "Zzz Têxtil", tarefa: "Cotar", prazo: "2026-12-30", responsaveis: ["Fulano"] }];
    const r = await tratarTarefaNova(ctx(), "cria tarefa na Zzz Têxtil, cotar até 30/12, responsável Fulano", hoje);
    expect(r).toContain("Não achei o cliente");
    expect(r).toContain("Não achei na Equipe: <b>Fulano</b>");
    banco.ia = [{ cliente: "Malwee", responsaveis: ["eu"] }];
    expect(await tratarTarefaNova(ctx(), "é a Malwee, e o responsável sou eu", hoje)).toContain("Responsável: Beto");
  });

  it("cancelar desiste; sem permissão não cria", async () => {
    banco.ia = [{ cliente: "Malwee" }, { cancelar: true }];
    await tratarTarefaNova(ctx(), "cria tarefa na Malwee", hoje);
    expect(rascunhoDe("u1")).not.toBeNull();
    expect(await tratarTarefaNova(ctx(), "esquece", hoje)).toContain("não criei");
    expect(rascunhoDe("u1")).toBeNull();
    expect(await tratarTarefaNova(ctx([]), "cria tarefa na Malwee", hoje)).toContain("não pode criar");
    expect(banco.criadas).toHaveLength(0);
  });
});

describe("pergunta no meio do rascunho", () => {
  it("descarta o rascunho e deixa a mensagem seguir", async () => {
    banco.ia = [{ cliente: "Malwee" }, { cliente: "", tarefa: "", responsaveis: [] }];
    await tratarTarefaNova(ctx(), "cria tarefa na Malwee", hoje);
    expect(await tratarTarefaNova(ctx(), "quanto faturamos hoje?", hoje)).toBeNull();
    expect(rascunhoDe("u1")).toBeNull();
  });
});
