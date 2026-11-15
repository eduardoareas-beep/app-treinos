"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Anamnese } from "@/lib/types";
import { PARQ_QUESTIONS } from "@/lib/types";
import { Check } from "@/components/Icons";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";

type FormState = {
  objective: string;
  medical_history: string;
  injuries: string;
  medications: string;
  surgeries: string;
  restrictions: string;
  notes: string;
};

export default function AnamneseTab({
  studentId,
  personalId,
  initialAnamnese,
}: {
  studentId: string;
  personalId: string;
  initialAnamnese: Anamnese | null;
}) {
  const [form, setForm] = useState<FormState>({
    objective: initialAnamnese?.objective ?? "",
    medical_history: initialAnamnese?.medical_history ?? "",
    injuries: initialAnamnese?.injuries ?? "",
    medications: initialAnamnese?.medications ?? "",
    surgeries: initialAnamnese?.surgeries ?? "",
    restrictions: initialAnamnese?.restrictions ?? "",
    notes: initialAnamnese?.notes ?? "",
  });
  const [parq, setParq] = useState<boolean[]>(
    initialAnamnese?.parq ?? PARQ_QUESTIONS.map(() => false),
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function updateField(key: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function setParqAnswer(index: number, value: boolean) {
    setParq((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  const hasYes = parq.some(Boolean);

  async function handleSave() {
    setSaving(true);
    const supabase = createClient();

    const { error } = await supabase.from("anamneses").upsert({
      student_id: studentId,
      personal_id: personalId,
      objective: form.objective.trim() === "" ? null : form.objective,
      medical_history: form.medical_history.trim() === "" ? null : form.medical_history,
      injuries: form.injuries.trim() === "" ? null : form.injuries,
      medications: form.medications.trim() === "" ? null : form.medications,
      surgeries: form.surgeries.trim() === "" ? null : form.surgeries,
      restrictions: form.restrictions.trim() === "" ? null : form.restrictions,
      parq,
      notes: form.notes.trim() === "" ? null : form.notes,
      updated_at: new Date().toISOString(),
    });

    setSaving(false);

    if (error) {
      toast.error(friendlyError(error));
      return;
    }

    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  return (
    <div className="card p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Objetivo</label>
          <textarea
            className="input min-h-[70px]"
            value={form.objective}
            onChange={(e) => updateField("objective", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Histórico médico</label>
          <textarea
            className="input min-h-[70px]"
            value={form.medical_history}
            onChange={(e) => updateField("medical_history", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Lesões / dores</label>
          <textarea
            className="input min-h-[70px]"
            value={form.injuries}
            onChange={(e) => updateField("injuries", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Medicamentos</label>
          <textarea
            className="input min-h-[70px]"
            value={form.medications}
            onChange={(e) => updateField("medications", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Cirurgias</label>
          <textarea
            className="input min-h-[70px]"
            value={form.surgeries}
            onChange={(e) => updateField("surgeries", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Restrições / limitações</label>
          <textarea
            className="input min-h-[70px]"
            value={form.restrictions}
            onChange={(e) => updateField("restrictions", e.target.value)}
          />
        </div>
      </div>

      <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-zinc-300">
        PAR-Q
      </h3>
      <div className="mt-2 space-y-2">
        {PARQ_QUESTIONS.map((question, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 rounded-xl border border-ink-700 p-3"
          >
            <p className="text-sm text-zinc-300">{question}</p>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setParqAnswer(i, true)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  parq[i]
                    ? "bg-amber-500 text-on-brand"
                    : "border border-ink-700 bg-ink-850 text-zinc-400 hover:bg-ink-800"
                }`}
              >
                Sim
              </button>
              <button
                type="button"
                onClick={() => setParqAnswer(i, false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  !parq[i]
                    ? "bg-brand-300 text-on-brand"
                    : "border border-ink-700 bg-ink-850 text-zinc-400 hover:bg-ink-800"
                }`}
              >
                Não
              </button>
            </div>
          </div>
        ))}
      </div>

      {hasYes && (
        <div className="mt-4 rounded-xl border border-amber-900/40 bg-amber-950/10 p-3">
          <p className="text-sm font-medium text-amber-200">
            ⚠️ Há respostas SIM no PAR-Q. Recomenda-se liberação médica antes
            de iniciar.
          </p>
        </div>
      )}

      <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-zinc-300">
        Observações gerais
      </h3>
      <textarea
        className="input mt-2 min-h-[80px]"
        value={form.notes}
        onChange={(e) => updateField("notes", e.target.value)}
      />

      <div className="mt-5 flex items-center justify-end gap-3">
        {saved && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-brand-300">
            <Check width={16} height={16} />
            Salvo
          </span>
        )}
        <button type="button" onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? "Salvando..." : "Salvar anamnese"}
        </button>
      </div>
    </div>
  );
}
