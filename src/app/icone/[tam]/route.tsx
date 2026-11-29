import { ImageResponse } from "next/og";

/** Ícone do aplicativo gerado na hora (192 ou 512 px). */
export async function GET(_: Request, { params }: { params: Promise<{ tam: string }> }) {
  const t = (await params).tam === "512" ? 512 : 192;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0f172a", color: "#fff", fontSize: t * 0.55, fontWeight: 700 }}>
        S
      </div>
    ),
    { width: t, height: t, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
