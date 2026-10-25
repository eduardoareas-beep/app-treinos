"use client";

import { Moon, Sun } from "@/components/Icons";
import { salvarTema, useTema } from "@/lib/theme";

// Atalho sol/lua: alterna entre Escuro e Claro (e fixa a escolha, saindo do "Automático").
export default function ThemeToggle({ className = "", withLabel = false }: { className?: string; withLabel?: boolean }) {
  const { resolvido } = useTema();
  const paraClaro = resolvido === "escuro";
  const rotulo = paraClaro ? "Mudar para tema claro" : "Mudar para tema escuro";
  return (
    <button
      type="button"
      onClick={() => salvarTema(paraClaro ? "claro" : "escuro")}
      aria-label={rotulo}
      title={rotulo}
      className={className}
    >
      {paraClaro ? <Sun width={18} height={18} /> : <Moon width={18} height={18} />}
      {withLabel && (paraClaro ? "Tema claro" : "Tema escuro")}
    </button>
  );
}
