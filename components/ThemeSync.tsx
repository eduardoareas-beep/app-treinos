"use client";

import { useEffect } from "react";
import { aplicarTema, lerTema } from "@/lib/theme";

// Mantém o tema aplicado: ajusta a barra do navegador e acompanha o sistema quando está em "Automático".
export default function ThemeSync() {
  useEffect(() => {
    aplicarTema(lerTema());
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      if (lerTema() === "auto") aplicarTema("auto");
    };
    const onStorage = () => aplicarTema(lerTema());
    mq.addEventListener("change", onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}
