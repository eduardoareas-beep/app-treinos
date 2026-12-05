"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Check } from "@/components/Icons";
import { saveDraftAsWorkout } from "@/lib/saveDraft";
import { SAMPLE_STUDENT, SAMPLE_WORKOUT } from "@/lib/sampleWorkout";
import type { Checklist } from "@/lib/onboarding";
import { friendlyError } from "@/lib/errorMessage";

/** Checklist do início do painel. Os passos vêm calculados do servidor; aqui só dispensar e criar o exemplo. */
export default function OnboardingChecklist({
  personalId,
  checklist,
  canCreateSample,
}: {
  personalId: string;
  checklist: Checklist;
  canCreateSample: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function dismiss() {
    setBusy(true);
    const { error: err } = await createClient()
      .from("profiles")
      .update({ onboarding_dismissed_at: new Date().toISOString() })
      .eq("id", personalId);
    setBusy(false);
    if (err) return setError(friendlyError(err));
    router.refresh();
  }

  async function createSample() {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    let sampleId: string | null = null;
    try {
      const { data: student, error: sErr } = await supabase
        .from("students")
        .insert({ personal_id: personalId, ...SAMPLE_STUDENT })
        .select("id")
        .single();
      if (sErr || !student) throw sErr ?? new Error("Não foi possível criar o aluno de exemplo.");
      sampleId = student.id as string;
      await saveDraftAsWorkout(supabase, {
        personalId,
        studentId: student.id,
        draft: SAMPLE_WORKOUT,
        addNewToLibrary: true,
        deactivateCurrent: false, // aluno acabou de ser criado, nunca tem ficha ativa
      });
      router.push(`/painel/alunos/${student.id}`);
      router.refresh();
    } catch (e) {
      // Sem a ficha o exemplo não serve, e tentar de novo criaria um segundo aluno
      if (sampleId) await supabase.from("students").delete().eq("id", sampleId);
      setError(friendlyError(e, "Não foi possível criar o exemplo."));
      setBusy(false);
    }
  }

  const { steps, doneCount } = checklist;
  const next = steps.find((s) => !s.done);
  // Com 0 alunos, o caminho de menor esforço (ver o exemplo pronto) vira o CTA em
  // destaque; "Cadastrar" (passo real, mais trabalho) fica em segundo plano até
  // o personal já ter visto o resultado. Ver docs/ — diagnóstico comportamental
  // do primeiro uso.
  const primaryStep = canCreateSample && next?.key === "aluno" ? null : next;

  return (
    <div className="card mt-6 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">Comece por aqui</p>
          <p className="text-xs text-zinc-500">
            {doneCount} de {steps.length} passos
          </p>
        </div>
        <button type="button" onClick={dismiss} disabled={busy} className="shrink-0 text-xs text-zinc-400 hover:text-zinc-200">
          Dispensar
        </button>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-800">
        <div className="h-full rounded-full bg-brand-300 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>

      {canCreateSample && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-300/30 bg-brand-300/5 p-3">
          <p className="basis-full text-sm text-zinc-200">
            Quer ver como funciona antes de cadastrar seus alunos? Criamos um aluno de exemplo com uma ficha pronta — dá para apagar depois.
          </p>
          <button type="button" onClick={createSample} disabled={busy} className="btn-primary px-3 py-1.5 text-xs">
            {busy ? "Criando…" : "Criar ficha de exemplo"}
          </button>
          <Link href="/painel/importar?aba=alunos" className="btn-ghost px-3 py-1.5 text-xs">
            Importar planilha
          </Link>
        </div>
      )}

      <ul className="mt-3 divide-y divide-ink-700">
        {steps.map((s) => (
          <li key={s.key} className="flex items-center gap-3 py-2.5">
            <span
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${
                s.done ? "border-brand-300 bg-brand-300/15 text-brand-300" : "border-ink-600 text-transparent"
              }`}
            >
              <Check width={12} height={12} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${s.done ? "text-zinc-500 line-through" : ""}`}>{s.title}</p>
              {!s.done && <p className="text-xs text-zinc-400">{s.hint}</p>}
            </div>
            {!s.done && (
              <Link href={s.href} className={`${s === primaryStep ? "btn-primary" : "btn-ghost"} shrink-0 px-3 py-1.5 text-xs`}>
                {s.cta}
              </Link>
            )}
          </li>
        ))}
      </ul>

      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
