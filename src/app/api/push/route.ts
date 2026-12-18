import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { obterSessao } from "@/lib/sessao";
import { prisma } from "@/lib/db";
import { chavePublicaPush, pushLigado } from "@/lib/push";

export const dynamic = "force-dynamic";

const Assinatura = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith("https://"), "endpoint inválido"),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(5).max(100) }),
});

/** Descrição curta do aparelho a partir do navegador (só para mostrar na tela). */
function aparelho(ua: string) {
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  return "Outro aparelho";
}

/** Chave pública para o navegador assinar as notificações. */
export async function GET() {
  const s = await obterSessao();
  if (!s) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  return NextResponse.json({ chave: chavePublicaPush(), ligado: pushLigado() });
}

/** Guarda o aparelho que ativou as notificações (o mesmo aparelho em outro usuário passa para quem está logado). */
export async function POST(req: NextRequest) {
  const s = await obterSessao();
  if (!s) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!pushLigado()) return NextResponse.json({ erro: "Notificações ainda não configuradas no servidor." }, { status: 503 });
  const p = Assinatura.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados do aparelho inválidos." }, { status: 400 });
  const { endpoint, keys } = p.data;
  const dados = { usuarioId: s.usuario.id, p256dh: keys.p256dh, auth: keys.auth, aparelho: aparelho(req.headers.get("user-agent") ?? "") };
  await prisma.pushAssinatura.upsert({ where: { endpoint }, create: { endpoint, ...dados }, update: dados });
  return NextResponse.json({ ok: true });
}

/** Desativa as notificações neste aparelho. */
export async function DELETE(req: NextRequest) {
  const s = await obterSessao();
  if (!s) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (b.endpoint) await prisma.pushAssinatura.deleteMany({ where: { endpoint: String(b.endpoint), usuarioId: s.usuario.id } });
  return NextResponse.json({ ok: true });
}
