"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CheckinAssignment, CheckinForm, CheckinResponse, MonthlyReport, Student } from "@/lib/types";
import { DEFAULT_CHECKIN_FORM_NAME, DEFAULT_CHECKIN_QUESTIONS, questionLabel } from "@/lib/checkin";
import { monthLabel } from "@/lib/format";
import { Check, Chat } from "@/components/Icons";
import { friendlyError } from "@/lib/errorMessage";
import { toast } from "@/lib/toast";

type StudentLite = Pick<Student, "id" | "full_name">;

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export default function CheckinsClient({
  personalId,
  students,
  forms: initialForms,
  assignments: initialAssignments,
  responses: initialResponses,
  reports: initialReports,
  weekStart,
}: {
  personalId: string;
  students: StudentLite[];
  forms: CheckinForm[];
  assignments: CheckinAssignment[];
  responses: CheckinResponse[];
  reports: MonthlyReport[];
  weekStart: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"fila" | "devolutivas">("fila");

  const [forms, setForms] = useState(initialForms);
  const [assignments, setAssignments] = useState(initialAssignments);
  const [responses, setResponses] = useState(initialResponses);
  const [reports, setReports] = useState(initialReports);

  const [assignStudent, setAssignStudent] = useState("");
  const [assignWeekday, setAssignWeekday] = useState(0);
  const [assignTime, setAssignTime] = useState("18:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentName = useMemo(() => {
    const map = new Map(students.map((s) => [s.id, s.full_name]));
    return (id: string) => map.get(id) ?? "Aluno";
  }, [students]);

  const defaultForm = forms[0] ?? null;

  async function ensureDefaultForm(): Promise<string | null> {
    if (defaultForm) return defaultForm.id;
    const { data, error: err } = await supabase
      .from("checkin_forms")
      .insert({ personal_id: personalId, name: DEFAULT_CHECKIN_FORM_NAME, questions: DEFAULT_CHECKIN_QUESTIONS })
      .select("*")
      .single();
    if (err || !data) {
      setError(friendlyError(err, "Não deu para criar o formulário padrão."));
      return null;
    }
    setForms([data as CheckinForm]);
    return (data as CheckinForm).id;
  }

  async function assign() {
    if (!assignStudent) return;
    setSaving(true);
    setError(null);
    const formId = await ensureDefaultForm();
    if (!formId) {
      setSaving(false);
      return;
    }
    const { data, error: err } = await supabase
      .from("checkin_assignments")
      .upsert(
        {
          form_id: formId,
          personal_id: personalId,
          student_id: assignStudent,
          weekday: assignWeekday,
          remind_at: assignTime,
          active: true,
        },
        { onConflict: "form_id,student_id" },
      )
      .select("*")
      .single();
    setSaving(false);
    if (err || !data) {
      setError(friendlyError(err, "Não deu para atribuir o check-in."));
      return;
    }
    setAssignments((prev) => [...prev.filter((a) => a.id !== (data as CheckinAssignment).id), data as CheckinAssignment]);
    setAssignStudent("");
  }

  async function toggleAssignment(a: CheckinAssignment) {
    const { data, error: err } = await supabase
      .from("checkin_assignments")
      .update({ active: !a.active })
      .eq("id", a.id)
      .select("*")
      .single();
    if (err || !data) return toast.error(friendlyError(err));
    setAssignments((prev) => prev.map((x) => (x.id === a.id ? (data as CheckinAssignment) : x)));
  }

  async function reply(r: CheckinResponse, text: string) {
    if (!text.trim()) return;
    const { data, error: err } = await supabase
      .from("checkin_responses")
      .update({ coach_reply: text.trim(), replied_at: new Date().toISOString(), status: "respondido" })
      .eq("id", r.id)
      .select("*")
      .single();
    if (err || !data) return toast.error(friendlyError(err));
    setResponses((prev) => prev.map((x) => (x.id === r.id ? (data as CheckinResponse) : x)));
  }

  async function releaseReport(r: MonthlyReport, note: string) {
    const { data, error: err } = await supabase
      .from("monthly_reports")
      .update({ coach_note: note, status: "liberado", released_at: new Date().toISOString() })
      .eq("id", r.id)
      .select("*")
      .single();
    if (err || !data) return toast.error(friendlyError(err));
    setReports((prev) => prev.map((x) => (x.id === r.id ? (data as MonthlyReport) : x)));
  }

  const activeAssignments = assignments.filter((a) => a.active);
  const thisWeek = responses.filter((r) => r.week_start === weekStart);
  const respondedIds = new Set(thisWeek.map((r) => r.student_id));
  const pendingStudents = activeAssignments.filter((a) => !respondedIds.has(a.student_id));
  const waitingReply = thisWeek.filter((r) => r.status === "enviado");
  const answered = thisWeek.filter((r) => r.status === "respondido");

  const draftReports = reports.filter((r) => r.status === "rascunho");
  const releasedReports = reports.filter((r) => r.status === "liberado");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Check-ins</h1>
        <p className="text-sm text-zinc-400">Rotina semanal com os alunos e a devolutiva mensal automática.</p>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab("fila")}
          className={`rounded-xl px-3.5 py-2 text-sm font-medium ${tab === "fila" ? "bg-brand-300 text-on-brand" : "border border-ink-700 bg-ink-850 text-zinc-300"}`}
        >
          Fila da semana
        </button>
        <button
          onClick={() => setTab("devolutivas")}
          className={`rounded-xl px-3.5 py-2 text-sm font-medium ${tab === "devolutivas" ? "bg-brand-300 text-on-brand" : "border border-ink-700 bg-ink-850 text-zinc-300"}`}
        >
          Devolutivas {draftReports.length > 0 && <span className="ml-1 rounded-full bg-on-brand/20 px-1.5">{draftReports.length}</span>}
        </button>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {tab === "fila" && (
        <div className="space-y-5">
          <section className="card space-y-3 p-4">
            <h2 className="text-sm font-semibold">Atribuir check-in semanal</h2>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1">
                <label className="label">Aluno</label>
                <select className="input" value={assignStudent} onChange={(e) => setAssignStudent(e.target.value)}>
                  <option value="">Escolher…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Dia</label>
                <select className="input" value={assignWeekday} onChange={(e) => setAssignWeekday(Number(e.target.value))}>
                  {WEEKDAYS.map((label, i) => (
                    <option key={i} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Horário</label>
                <input
                  type="time"
                  className="input"
                  value={assignTime}
                  onChange={(e) => setAssignTime(e.target.value)}
                />
              </div>
              <button className="btn-primary" disabled={!assignStudent || saving} onClick={assign}>
                Atribuir
              </button>
            </div>
            {activeAssignments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {activeAssignments.map((a) => (
                  <button key={a.id} onClick={() => toggleAssignment(a)} className="chip hover:bg-ink-800" title="Clique para desativar">
                    {studentName(a.student_id)} · {WEEKDAYS[a.weekday]} {a.remind_at.slice(0, 5)}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-zinc-300">
              Aguardando resposta {pendingStudents.length > 0 && `(${pendingStudents.length})`}
            </h2>
            {pendingStudents.length === 0 ? (
              <p className="text-sm text-zinc-500">Ninguém pendente esta semana.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {pendingStudents.map((a) => (
                  <span key={a.id} className="chip">
                    {studentName(a.student_id)}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-300">
              Para comentar {waitingReply.length > 0 && `(${waitingReply.length})`}
            </h2>
            {waitingReply.length === 0 ? (
              <p className="text-sm text-zinc-500">Nada esperando resposta.</p>
            ) : (
              waitingReply.map((r) => <ResponseCard key={r.id} r={r} name={studentName(r.student_id)} form={forms.find((f) => f.id === r.form_id)} onReply={reply} />)
            )}
          </section>

          {answered.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-zinc-300">Já respondidos</h2>
              {answered.map((r) => (
                <ResponseCard key={r.id} r={r} name={studentName(r.student_id)} form={forms.find((f) => f.id === r.form_id)} onReply={reply} />
              ))}
            </section>
          )}
        </div>
      )}

      {tab === "devolutivas" && (
        <div className="space-y-5">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-300">
              Rascunhos para liberar {draftReports.length > 0 && `(${draftReports.length})`}
            </h2>
            {draftReports.length === 0 ? (
              <p className="text-sm text-zinc-500">Nenhum rascunho agora. São gerados automaticamente no dia 1.</p>
            ) : (
              draftReports.map((r) => <ReportCard key={r.id} r={r} name={studentName(r.student_id)} onRelease={releaseReport} />)
            )}
          </section>
          {releasedReports.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-zinc-300">Liberadas</h2>
              <div className="flex flex-wrap gap-2">
                {releasedReports.map((r) => (
                  <span key={r.id} className="chip">
                    {studentName(r.student_id)} · {monthLabel(r.month)}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function ResponseCard({
  r,
  name,
  form,
  onReply,
}: {
  r: CheckinResponse;
  name: string;
  form: CheckinForm | undefined;
  onReply: (r: CheckinResponse, text: string) => Promise<unknown>;
}) {
  const [text, setText] = useState(r.coach_reply ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="card space-y-2 p-4">
      <div className="flex items-center justify-between">
        <p className="font-medium">{name}</p>
        <span className="chip">{r.status === "respondido" ? "Respondido" : "Aguardando"}</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        {Object.entries(r.answers).map(([id, value]) => (
          <div key={id}>
            <dt className="text-xs text-zinc-500">{form ? questionLabel(form.questions, id) : id}</dt>
            <dd className="text-zinc-200">{String(value ?? "—")}</dd>
          </div>
        ))}
      </dl>
      {r.status !== "respondido" && (
        <div className="flex items-center gap-2 pt-1">
          <input className="input" placeholder="Responder…" value={text} onChange={(e) => setText(e.target.value)} />
          <button
            className="btn-ghost shrink-0"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onReply(r, text);
              setBusy(false);
            }}
          >
            <Chat width={16} height={16} />
          </button>
        </div>
      )}
      {r.status === "respondido" && r.coach_reply && (
        <p className="rounded-xl bg-ink-850 p-2.5 text-sm text-zinc-300">
          <Check width={14} height={14} className="mb-0.5 mr-1 inline text-brand-300" />
          {r.coach_reply}
        </p>
      )}
    </div>
  );
}

function ReportCard({ r, name, onRelease }: { r: MonthlyReport; name: string; onRelease: (r: MonthlyReport, note: string) => Promise<unknown> }) {
  const [note, setNote] = useState(r.coach_note ?? "");
  const [busy, setBusy] = useState(false);
  const m = r.metrics;
  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-center justify-between">
        <p className="font-medium">
          {name} · {monthLabel(r.month)}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-zinc-500">Treinos</dt>
          <dd>
            {m.workouts_done}/{m.workouts_planned || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-500">Adesão</dt>
          <dd>{m.adherence_pct}%</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-500">Cargas que subiram</dt>
          <dd>{m.loads_up.length}</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-500">Peso</dt>
          <dd>{m.weight_change_kg == null ? "—" : `${m.weight_change_kg > 0 ? "+" : ""}${m.weight_change_kg} kg`}</dd>
        </div>
      </dl>
      <div>
        <label className="label">Recado para o aluno</label>
        <textarea className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button
        className="btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onRelease(r, note);
          setBusy(false);
        }}
      >
        Liberar para o aluno
      </button>
    </div>
  );
}
