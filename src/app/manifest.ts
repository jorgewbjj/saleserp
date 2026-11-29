import type { MetadataRoute } from "next";

/** Permite "Adicionar à tela de início" no celular/tablet e abrir como aplicativo. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hanier ERP",
    short_name: "Hanier",
    description: "ERP comercial da Hanier",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f172a",
    lang: "pt-BR",
    icons: [
      { src: "/icone/192", sizes: "192x192", type: "image/png" },
      { src: "/icone/512", sizes: "512x512", type: "image/png" },
      { src: "/icone/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
