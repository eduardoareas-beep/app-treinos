"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errorMessage";
import { toast } from "@/lib/toast";

// No perfil do aluno: pausa as mensagens automáticas só para ele.
export default function AutomationPause({ studentId, initial }: { studentId: string; initial: boolean }) {
  const [paused, setPaused] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function toggle() {
    const next = !paused;
    setSaving(true);
    setPaused(next);
    const { error } = await createClient().from("students").update({ automations_paused: next }).eq("id", studentId);
    setSaving(false);
    if (error) {
      setPaused(!next);
      toast.error(friendlyError(error, "Não deu para salvar. Tente de novo."));
    }
  }

  return (
    <div className="card mt-4 flex items-center gap-3 p-4">
      <div className="flex-1">
        <p className="text-sm font-semibold">Mensagens automáticas</p>
        <p className="text-xs text-zinc-400">
          {paused ? "Pausadas para este aluno." : "Este aluno recebe as automações ligadas."}{" "}
          <Link href="/painel/automacoes" className="underline">
            Ver automações
          </Link>
        </p>
      </div>
      <button type="button" className="btn-ghost" onClick={toggle} disabled={saving} aria-pressed={paused}>
        {paused ? "Retomar" : "Pausar automações"}
      </button>
    </div>
  );
}
