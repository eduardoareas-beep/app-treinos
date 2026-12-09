"use client";

import { useRef, useState, type ButtonHTMLAttributes } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Check } from "@/components/Icons";
import { saveDraftAsWorkout } from "@/lib/saveDraft";
import { SAMPLE_STUDENT, SAMPLE_WORKOUT } from "@/lib/sampleWorkout";
import type { Checklist } from "@/lib/onboarding";
import { friendlyError } from "@/lib/errorMessage";

const MAGNETIC_PULL = 0.35; // fração da distância até o cursor
const MAGNETIC_MAX = 10; // deslocamento máximo, em px

// Puxa o botão alguns px na direção do cursor, só em mouse e sem prefers-reduced-motion —
// o CTA de maior esforço de conversão do onboarding ganha um pouco de destaque extra.
function MagneticButton({ className, style, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLButtonElement>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || el.disabled) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * MAGNETIC_PULL;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * MAGNETIC_PULL;
    el.style.transform = `translate3d(${Math.max(-MAGNETIC_MAX, Math.min(MAGNETIC_MAX, dx))}px, ${Math.max(-MAGNETIC_MAX, Math.min(MAGNETIC_MAX, dy))}px, 0)`;
  }

  function reset() {
    if (ref.current) ref.current.style.transform = "";
  }

  return (
    <button
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={reset}
      className={className}
      style={{
        transitionProperty: "transform, background-color, border-color, color",
        transitionDuration: "180ms",
        transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
        ...style,
      }}
      {...props}
    />
  );
}

// Luz radial que segue o cursor dentro do card, só em mouse e sem prefers-reduced-motion.
function SpotlightCard({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    const glow = glowRef.current;
    if (!el || !glow || e.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    glow.style.setProperty("--x", `${e.clientX - rect.left}px`);
    glow.style.setProperty("--y", `${e.clientY - rect.top}px`);
    glow.style.opacity = "1";
  }

  function hide() {
    if (glowRef.current) glowRef.current.style.opacity = "0";
  }

  return (
    <div ref={ref} onPointerMove={handlePointerMove} onPointerLeave={hide} className={`relative overflow-hidden ${className ?? ""}`}>
      <div
        ref={glowRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
        style={{ background: "radial-gradient(220px circle at var(--x, 50%) var(--y, 50%), rgb(195 245 60 / 0.16), transparent 70%)" }}
      />
      <div className="relative flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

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
  // Dispensar só esconde o cartão: recarregar o painel inteiro recalcularia tudo à toa
  const [dismissed, setDismissed] = useState(false);

  async function dismiss() {
    setBusy(true);
    const { error: err } = await createClient()
      .from("profiles")
      .update({ onboarding_dismissed_at: new Date().toISOString() })
      .eq("id", personalId);
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setDismissed(true);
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

  if (dismissed) return null;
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
        <SpotlightCard className="mt-3 rounded-xl border border-brand-300/30 bg-brand-300/5 p-3">
          <p className="basis-full text-sm text-zinc-200">
            Quer ver como funciona antes de cadastrar seus alunos? Criamos um aluno de exemplo com uma ficha pronta — dá para apagar depois.
          </p>
          <MagneticButton type="button" onClick={createSample} disabled={busy} className="btn-primary px-3 py-1.5 text-xs">
            {busy ? "Criando…" : "Criar ficha de exemplo"}
          </MagneticButton>
          <Link href="/painel/importar?aba=alunos" className="btn-ghost px-3 py-1.5 text-xs">
            Importar planilha
          </Link>
        </SpotlightCard>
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
