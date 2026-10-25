"use client";

import { salvarTema, useTema, type Tema } from "@/lib/theme";

const OPCOES: { value: Tema; label: string; hint: string }[] = [
  { value: "escuro", label: "Escuro", hint: "Fundo preto" },
  { value: "claro", label: "Claro", hint: "Fundo branco" },
  { value: "auto", label: "Automático", hint: "Segue o aparelho" },
];

export default function ThemeSettings() {
  const { tema } = useTema();
  return (
    <div className="card p-4">
      <div role="radiogroup" aria-label="Aparência" className="grid grid-cols-3 gap-2">
        {OPCOES.map((o) => {
          const ativo = tema === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={ativo}
              onClick={() => salvarTema(o.value)}
              className={`rounded-xl border px-2 py-3 text-center transition-colors ${
                ativo
                  ? "border-brand-400 bg-brand-300/15 text-zinc-100"
                  : "border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800"
              }`}
            >
              <span className="block text-sm font-semibold">{o.label}</span>
              <span className="block text-[11px] text-zinc-400">{o.hint}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-zinc-400">A escolha vale só neste aparelho.</p>
    </div>
  );
}
