import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Versão que está no ar agora; a tela compara com a versão com que foi aberta. */
export function GET() {
  return NextResponse.json({ versao: process.env.NEXT_PUBLIC_VERSAO ?? "" }, { headers: { "Cache-Control": "no-store" } });
}
