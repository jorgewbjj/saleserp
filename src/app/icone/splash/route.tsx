import { ImageResponse } from "next/og";

/**
 * Tela de abertura do app no iPhone (apple-touch-startup-image): fundo claro, símbolo e nome "Sales ERP".
 * ?w=&h= em pixels reais da tela (ex.: 1179x2556). Tamanhos aceitos em TELAS_IPHONE (layout.tsx).
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const w = Math.min(Math.max(Number(sp.get("w")) || 1179, 320), 2100);
  const h = Math.min(Math.max(Number(sp.get("h")) || 2556, 480), 2900);
  const lado = Math.round(Math.min(w, h) * 0.26);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#F6F8FB" }}>
        <div style={{ width: lado, height: lado, borderRadius: lado * 0.23, background: "#2150E8", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width={lado * 0.78} height={lado * 0.78} viewBox="0 0 64 64">
            <path d="M41 18H26a7 7 0 0 0 0 14h12a7 7 0 0 1 0 14H23" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M36 18H41" fill="none" stroke="#10B981" strokeWidth="7" strokeLinecap="round" />
          </svg>
        </div>
        <div style={{ marginTop: lado * 0.28, fontSize: lado * 0.3, fontWeight: 700, color: "#0F172A", letterSpacing: -1 }}>Sales ERP</div>
      </div>
    ),
    { width: w, height: h, headers: { "Cache-Control": "public, max-age=604800" } },
  );
}
