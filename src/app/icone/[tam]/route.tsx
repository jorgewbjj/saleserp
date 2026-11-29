import { ImageResponse } from "next/og";
import { SimboloApp } from "../marca";

/** Ícone do aplicativo (192 ou 512 px; "?m=1" = versão com mais respiro para ícone "maskable"). */
export async function GET(req: Request, { params }: { params: Promise<{ tam: string }> }) {
  const t = (await params).tam === "512" ? 512 : 192;
  const mascara = new URL(req.url).searchParams.get("m") === "1";
  return new ImageResponse(<SimboloApp tam={t} margem={mascara ? 0.2 : 0.08} />, {
    width: t, height: t, headers: { "Cache-Control": "public, max-age=86400" },
  });
}
