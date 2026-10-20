import type { MetadataRoute } from "next";

// Permite "Adicionar à Tela de Início" — no iPhone é o que libera o push.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Treino — Fichas de treino",
    short_name: "Treino",
    start_url: "/treino",
    display: "standalone",
    background_color: "#0a0b0d",
    theme_color: "#0a0b0d",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
