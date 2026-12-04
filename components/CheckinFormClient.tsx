"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CheckinAnswerValue, CheckinForm, CheckinResponse } from "@/lib/types";
import { todayISO } from "@/lib/dates";
import { friendlyError } from "@/lib/errorMessage";

export default function CheckinFormClient({
  studentId,
  personalId,
  form,
  weekStart,
  initial,
}: {
  studentId: string;
  personalId: string;
  form: CheckinForm;
  weekStart: string;
  initial: CheckinResponse | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [answers, setAnswers] = useState<Record<string, CheckinAnswerValue>>(initial?.answers ?? {});
  const [photos, setPhotos] = useState<string[]>(initial?.photos ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(initial?.status === "enviado" || initial?.status === "respondido");

  function setAnswer(id: string, value: CheckinAnswerValue) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  async function uploadPhoto(file: File) {
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${studentId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error: upError } = await supabase.storage.from("checkin-photos").upload(path, file, { contentType: file.type });
    if (upError) {
      setError(upError.message);
      return;
    }
    setPhotos((prev) => [...prev, path]);
  }

  async function submit(status: "rascunho" | "enviado") {
    setSaving(true);
    setError(null);
    const payload: Record<string, unknown> = {
      student_id: studentId,
      personal_id: personalId,
      form_id: form.id,
      week_start: weekStart,
      answers,
      photos,
      status,
    };
    if (status === "enviado") payload.submitted_at = new Date().toISOString();
    const { error: err } = await supabase.from("checkin_responses").upsert(payload, { onConflict: "student_id,week_start" });
    setSaving(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    // Peso respondido alimenta os gráficos de avaliação (campo "peso" do modelo padrão).
    const peso = answers["peso"];
    if (status === "enviado" && typeof peso === "number" && peso > 0) {
      await supabase.from("assessments").insert({
        student_id: studentId,
        personal_id: personalId,
        date: todayISO(),
        weight: peso,
      });
    }
    if (status === "enviado") setDone(true);
  }

  if (done) {
    return (
      <div className="card p-5 text-center">
        <p className="font-medium">Check-in enviado 🙌</p>
        <p className="mt-1 text-sm text-zinc-400">Seu personal vai dar uma olhada em breve.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{form.name}</h1>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {form.questions.map((q) => (
        <div key={q.id} className="card p-4">
          <label className="label">{q.label}</label>
          {q.type === "numero" && (
            <input
              type="number"
              inputMode="decimal"
              className="input"
              onWheel={(e) => e.currentTarget.blur()}
              value={typeof answers[q.id] === "number" ? (answers[q.id] as number) : ""}
              onChange={(e) => setAnswer(q.id, e.target.value === "" ? null : Number(e.target.value))}
            />
          )}
          {q.type === "escala" && (
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  onClick={() => setAnswer(q.id, n)}
                  className={`h-10 w-10 rounded-xl text-sm font-semibold ${
                    answers[q.id] === n ? "bg-brand-300 text-on-brand" : "border border-ink-700 bg-ink-850 text-zinc-300"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
          {q.type === "sim_nao" && (
            <div className="flex gap-2">
              {[
                { v: true, label: "Sim" },
                { v: false, label: "Não" },
              ].map(({ v, label }) => (
                <button
                  key={label}
                  onClick={() => setAnswer(q.id, v)}
                  className={`rounded-xl px-4 py-2 text-sm font-medium ${
                    answers[q.id] === v ? "bg-brand-300 text-on-brand" : "border border-ink-700 bg-ink-850 text-zinc-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {q.type === "texto" && (
            <textarea
              className="input min-h-20"
              value={typeof answers[q.id] === "string" ? (answers[q.id] as string) : ""}
              onChange={(e) => setAnswer(q.id, e.target.value)}
            />
          )}
          {q.type === "foto" && (
            <input
              type="file"
              accept="image/*"
              className="text-sm text-zinc-400"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadPhoto(file);
              }}
            />
          )}
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn-ghost" disabled={saving} onClick={() => submit("rascunho")}>
          Salvar rascunho
        </button>
        <button className="btn-primary" disabled={saving} onClick={() => submit("enviado")}>
          Enviar
        </button>
      </div>
    </div>
  );
}
