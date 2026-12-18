import type { MetadataRoute } from "next";

/** Permite "Adicionar à tela de início" no celular/tablet e abrir como aplicativo. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sales ERP",
    short_name: "Sales ERP",
    description: "ERP comercial",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F6F8FB",
    theme_color: "#2150E8",
    lang: "pt-BR",
    icons: [
      { src: "/icone/192", sizes: "192x192", type: "image/png" },
      { src: "/icone/512", sizes: "512x512", type: "image/png" },
      { src: "/icone/512?m=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
