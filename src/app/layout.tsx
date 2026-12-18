import type { Metadata, Viewport } from "next";
import "./globals.css";

/** Telas de iPhone (pontos CSS × escala) para a tela de abertura do app instalado. */
const TELAS_IPHONE: [w: number, h: number, escala: number][] = [
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [420, 912, 3], // Air
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16, 16e
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [414, 736, 3], // 8 Plus
  [375, 667, 2], // 8, SE
];

export const metadata: Metadata = {
  title: "Sales ERP",
  description: "ERP comercial",
  applicationName: "Sales ERP",
  appleWebApp: {
    capable: true,
    title: "Sales ERP",
    statusBarStyle: "default",
    startupImage: TELAS_IPHONE.map(([w, h, e]) => ({
      url: `/icone/splash?w=${w * e}&h=${h * e}`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${e}) and (orientation: portrait)`,
    })),
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
