import { NextResponse } from "next/server";
import { obterSessao } from "@/lib/sessao";
import { enviarPush, pushLigado } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Manda uma notificação de teste para os aparelhos de quem está logado. */
export async function POST() {
  const s = await obterSessao();
  if (!s) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!pushLigado()) return NextResponse.json({ erro: "Notificações ainda não configuradas no servidor." }, { status: 503 });
  const n = await enviarPush(s.usuario.id, { titulo: "✅ Sales ERP", corpo: "Notificações funcionando neste aparelho.", url: "/app", tag: "teste" });
  if (!n) return NextResponse.json({ erro: "Nenhum aparelho recebeu. Ative as notificações de novo." }, { status: 404 });
  return NextResponse.json({ ok: true, aparelhos: n });
}
