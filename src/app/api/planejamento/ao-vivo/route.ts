import type { NextRequest } from "next/server";
import { sessaoApi } from "@/lib/api-sessao";
import { barramento, entrar, focar, quemEsta, sair, type AvisoMudanca, type Presenca } from "@/lib/tempo-real";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// area=projetos: Projetos de produtos; area=comerciais: Projetos comerciais; padrão: estratégias por cliente
const canalDe = (ano: unknown, area: unknown) => `${area === "projetos" || area === "comerciais" ? area : "planejamento"}:${Number(ano)}`;

/** Avisa em que linha o usuário está digitando agora (ou null ao sair dela), para os outros verem "Fulano editando". */
export async function POST(req: NextRequest) {
  const r = await sessaoApi("cliente.ver");
  if ("erro" in r) return r.erro;
  const b = (await req.json().catch(() => null)) as { ano?: unknown; area?: unknown; alvo?: unknown } | null;
  if (!b) return Response.json({ erro: "Pedido inválido." }, { status: 400 });
  const alvo = typeof b.alvo === "string" && b.alvo.length <= 64 ? b.alvo : null;
  focar(canalDe(b.ano, b.area), r.s.usuario.id, alvo);
  return Response.json({ ok: true });
}

/** Server-Sent Events: avisa a tela quando outro usuário mexe no planejamento do mesmo ano. */
export async function GET(req: NextRequest) {
  const r = await sessaoApi("cliente.ver");
  if ("erro" in r) return r.erro;
  const canal = canalDe(req.nextUrl.searchParams.get("ano"), req.nextUrl.searchParams.get("area"));
  const { id: usuarioId, nome } = r.s.usuario;
  const enc = new TextEncoder();
  let fechar = () => {};

  const stream = new ReadableStream({
    start(ctrl) {
      const enviar = (evento: string, dados: unknown) => {
        try { ctrl.enqueue(enc.encode(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`)); } catch { fechar(); }
      };
      const aoMudar = (a: AvisoMudanca) => { if (a.canal === canal) enviar("mudou", { id: a.id, tipo: a.tipo, por: a.por, porNome: a.porNome }); };
      const aoPresenca = (p: Presenca) => { if (p.canal === canal) enviar("presenca", p.pessoas); };
      barramento.on("mudanca", aoMudar);
      barramento.on("presenca", aoPresenca);
      entrar(canal, usuarioId, nome);
      enviar("presenca", quemEsta(canal));
      // Mantém a conexão viva atrás do proxy
      const pulso = setInterval(() => { try { ctrl.enqueue(enc.encode(": ok\n\n")); } catch { fechar(); } }, 20_000);
      let fechado = false;
      fechar = () => {
        if (fechado) return;
        fechado = true;
        clearInterval(pulso);
        barramento.off("mudanca", aoMudar);
        barramento.off("presenca", aoPresenca);
        sair(canal, usuarioId);
        try { ctrl.close(); } catch {}
      };
      req.signal.addEventListener("abort", () => fechar());
    },
    cancel() { fechar(); },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
