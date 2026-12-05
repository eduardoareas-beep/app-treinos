import type { MetadataRoute } from "next";
import { HOME } from "@/lib/routes";
import { THEME_DARK } from "@/lib/themeShared";

// Permite "Adicionar à Tela de Início" — no iPhone é o que libera o push.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Treino — Fichas de treino",
    short_name: "Treino",
    start_url: HOME.aluno,
    display: "standalone",
    background_color: THEME_DARK,
    theme_color: THEME_DARK,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
