"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";
import { rateSession } from "@/lib/offline";
import { formatKg } from "@/lib/format";
import type { NewRecord } from "@/lib/progress";
import type { SessionMeta, WorkoutDay } from "@/lib/types";
import { Check } from "@/components/Icons";
import EnablePush from "@/components/EnablePush";
import { dayTitle } from "@/lib/schedule";
// Tela de fim de treino: resumo, recordes, esforço percebido e comentário ao personal.
export default function FinishScreen({
  day,
  studentId,
  doneSets,
  totalSets,
  unit,
  result,
  onClose,
}: {
  unit: string;
  day: WorkoutDay;
  studentId: string;
  doneSets: number;
  totalSets: number;
  result: {
    sessionId: string | null;
    clientId: string;
    durationMin: number;
    records: (NewRecord & { name: string })[];
  };
  onClose: () => void;
}) {
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendComment() {
    const body = comment.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    const supabase = createClient();
    const { data: threadId, error: threadError } = await supabase.rpc("get_or_create_direct_thread", {
      p_student_id: studentId,
    });
    if (threadError || !threadId) {
      setSending(false);
      setError("Não foi possível enviar agora.");
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const meta: { session: SessionMeta } = {
      session: {
        label: day.label,
        title: dayTitle(day),
        sets_done: doneSets,
        sets_total: totalSets,
        duration_min: result.durationMin,
      },
    };
    const { error: msgError } = await supabase.from("messages").insert({
      thread_id: threadId,
      sender_id: user?.id,
      body,
      session_log_id: result.sessionId!,
      meta,
    });
    setSending(false);
    if (msgError) {
      setError("Não foi possível enviar agora.");
      return;
    }
    dispatchPush();
    setSent(true);
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink-950 px-6 py-10">
      <div className="mx-auto max-w-sm text-center">
        <div className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-full bg-brand-300 text-on-brand">
          <Check width={40} height={40} strokeWidth={3} />
        </div>
        <p className="text-lg font-bold">Treino concluído!</p>
        <p className="mt-1 text-sm text-zinc-400">
          {doneSets} de {totalSets} {unit} · {result.durationMin} min
        </p>

        {result.records.length > 0 && (
          <div className="card mt-6 space-y-2 p-4 text-left">
            <p className="text-sm font-bold text-brand-300">Novo recorde!</p>
            {result.records.map((r) => (
              <p key={r.name} className="text-sm text-zinc-200">
                {r.name}
                {r.kind === "1rm" ? " (1RM est.)" : ""}:{" "}
                <span className="font-semibold">{formatKg(r.value)} kg</span>{" "}
                <span className="text-zinc-500">(antes {formatKg(r.prev)} kg)</span>
              </p>
            ))}
          </div>
        )}

        <RpePicker clientId={result.clientId} />

        {!result.sessionId ? (
          <div className="card mt-6 border-amber-900/50 p-4 text-left">
            <p className="text-sm font-semibold text-amber-200">Treino salvo no aparelho</p>
            <p className="mt-1 text-sm text-zinc-400">
              Vamos enviar ao seu personal quando a internet voltar. Não precisa fazer nada.
            </p>
          </div>
        ) : (
        <div className="card mt-6 p-4 text-left">
          {sent ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-zinc-300">
              <Check width={14} height={14} strokeWidth={3} className="text-brand-300" />
              Comentário enviado ao seu personal
            </p>
          ) : (
            <>
              <label className="label" htmlFor="finish-comment">
                Como foi o treino?
              </label>
              <textarea
                id="finish-comment"
                rows={3}
                className="input resize-none"
                placeholder="Ex.: senti o ombro no desenvolvimento"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
              <button
                type="button"
                onClick={sendComment}
                disabled={sending || !comment.trim()}
                className="btn-ghost mt-3 w-full"
              >
                {sending ? "Enviando..." : "Enviar ao personal"}
              </button>
            </>
          )}
        </div>
        )}

        <EnablePush
          className="mt-4"
          prompt="Quer um lembrete nos dias de treino?"
        />

        <button type="button" onClick={onClose} className="btn-primary mt-6 w-full">
          Voltar ao início
        </button>
      </div>
    </div>
  );
}

// Esforço percebido (Borg CR10). Opcional: um toque grava, dá para trocar.
// docs/specs-churn-rpe.md, item 1.
const RPE_LABELS: Record<number, string> = { 1: "Leve", 5: "Moderado", 9: "Máximo" };

function rpeHint(n: number) {
  if (n <= 2) return "Leve";
  if (n <= 4) return "Tranquilo";
  if (n <= 6) return "Moderado";
  if (n <= 8) return "Pesado";
  return "Máximo";
}

function RpePicker({ clientId }: { clientId: string }) {
  const [value, setValue] = useState<number | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "ok" | "error">("idle");

  async function choose(n: number) {
    setValue(n);
    setStatus("saving");
    const res = await rateSession(createClient(), clientId, n).catch(() => "error" as const);
    setStatus(res === "error" ? "error" : "ok");
  }

  return (
    <div className="card mt-6 p-4 text-left">
      <p className="label" id="rpe-label">
        Quanto esforço foi esse treino?
      </p>
      <div role="radiogroup" aria-labelledby="rpe-label" className="grid grid-cols-10 gap-1">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const active = value === n;
          const tone = n >= 9 ? "bg-red-500/80" : n >= 7 ? "bg-orange-400/80" : n >= 5 ? "bg-amber-300/80" : "bg-brand-300/80";
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${n} de 10, ${rpeHint(n)}`}
              onClick={() => choose(n)}
              className={`h-11 rounded-lg border text-sm font-bold ${
                active ? `${tone} border-transparent text-on-brand` : "border-ink-700 text-zinc-300 hover:bg-ink-800"
              }`}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 grid grid-cols-10 text-[10px] text-zinc-500">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <span key={n} className="whitespace-nowrap">
            {RPE_LABELS[n] ?? ""}
          </span>
        ))}
      </div>
      <p className="mt-2 min-h-[1rem] text-xs" aria-live="polite">
        {status === "ok" && value != null && <span className="text-zinc-400">{rpeHint(value)} · enviado ao seu personal</span>}
        {status === "saving" && <span className="text-zinc-500">Salvando…</span>}
        {status === "error" && <span className="text-red-400">Não foi possível salvar a nota. Toque de novo.</span>}
      </p>
    </div>
  );
}

// Folha de troca de exercício (docs/specs-troca-exercicio.md, item 1).
