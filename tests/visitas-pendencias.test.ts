import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ ESCOPO_SISTEMA: {}, comEscopo: vi.fn(), prisma: {} }));
import { ordenarTarefas, textoPendenciasVisita, type TarefaVisita } from "@/lib/telegram/visitas-pendencias";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const hoje = d("2026-12-16");
const t = (x: Partial<TarefaVisita>): TarefaVisita => ({ titulo: "Tarefa", produto: null, status: "A_FAZER", prazo: null, responsaveis: [], outroCliente: null, ...x });

describe("pendências do Planejamento na visita", () => {
  it("ordena por prazo, sem prazo no fim", () => {
    const r = ordenarTarefas([t({ titulo: "sem" }), t({ titulo: "depois", prazo: d("2026-12-20") }), t({ titulo: "antes", prazo: d("2026-12-01") })]);
    expect(r.map((x) => x.titulo)).toEqual(["antes", "depois", "sem"]);
  });
  it("monta a mensagem com cliente, assunto, prazos, status e responsáveis", () => {
    const txt = textoPendenciasVisita("Cliente <X>", "apresentar linha", [
      t({ titulo: "Oferecer reativo", produto: "HANIERCRON", prazo: d("2026-12-10"), responsaveis: ["Sandro"] }),
      t({ titulo: "Visita técnica", prazo: hoje, status: "EM_ANDAMENTO", responsaveis: ["Sandro", "Beto"] }),
      t({ titulo: "Cotação", outroCliente: "Filial" }),
    ], hoje, "Sandro");
    expect(txt).toContain("🚗 Visita hoje: Cliente &lt;X&gt;</b> · apresentar linha");
    expect(txt).toContain("Pendências do Planejamento (3)");
    expect(txt).toContain("⚠️ venceu 10/12 Oferecer reativo (HANIERCRON)");
    expect(txt).not.toContain("Oferecer reativo (HANIERCRON) · resp.");
    expect(txt).toContain("⏰ hoje Visita técnica <i>(em andamento)</i> · resp.: Sandro, Beto");
    expect(txt).toContain("• [Filial] Cotação");
    expect(txt.indexOf("Oferecer")).toBeLessThan(txt.indexOf("Cotação"));
  });
});
