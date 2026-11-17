"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Appointment, Student } from "@/lib/types";
import { Calendar, Check, Plus, Trash } from "@/components/Icons";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { omitId } from "@/lib/omit";

type StudentLite = Pick<Student, "id" | "full_name">;

const STATUS_OPTIONS: {
  value: Appointment["status"];
  label: string;
  activeClass: string;
}[] = [
  { value: "agendado", label: "Agendado", activeClass: "border-brand-300 text-brand-300" },
  { value: "realizado", label: "Realizado", activeClass: "border-emerald-400 text-emerald-400" },
  { value: "faltou", label: "Faltou", activeClass: "border-red-400 text-red-400" },
];

function todayISODate() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export default function AgendaClient({
  personalId,
  initialAppointments,
  students,
}: {
  personalId: string;
  initialAppointments: Appointment[];
  students: StudentLite[];
}) {
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("Aula");
  const [studentId, setStudentId] = useState<string>("");
  const [date, setDate] = useState(todayISODate());
  const [time, setTime] = useState("08:00");
  const [durationMin, setDurationMin] = useState(60);
  const [notes, setNotes] = useState("");

  const studentsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of students) map.set(s.id, s.full_name);
    return map;
  }, [students]);

  function resetForm() {
    setTitle("Aula");
    setStudentId("");
    setDate(todayISODate());
    setTime("08:00");
    setDurationMin(60);
    setNotes("");
    setError(null);
  }

  const { upcoming, past } = useMemo(() => {
    const now = Date.now();
    const upcoming: Appointment[] = [];
    const past: Appointment[] = [];
    for (const a of appointments) {
      if (new Date(a.datetime).getTime() >= now) upcoming.push(a);
      else past.push(a);
    }
    upcoming.sort((a, b) => new Date(a.datetime).getTime() - new Date(b.datetime).getTime());
    past.sort((a, b) => new Date(b.datetime).getTime() - new Date(a.datetime).getTime());
    return { upcoming, past };
  }, [appointments]);

  async function handleSave() {
    if (!title.trim()) {
      setError("Informe um título.");
      return;
    }
    if (!date || !time) {
      setError("Informe data e hora.");
      return;
    }

    const datetime = new Date(`${date}T${time}`);
    if (Number.isNaN(datetime.getTime())) {
      setError("Data/hora inválida.");
      return;
    }

    setSaving(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("appointments")
      .insert({
        personal_id: personalId,
        student_id: studentId || null,
        title: title.trim(),
        datetime: datetime.toISOString(),
        duration_min: durationMin,
        notes: notes.trim() || null,
      })
      .select()
      .single();

    setSaving(false);

    if (insertError || !data) {
      setError(insertError?.message ?? "Não foi possível salvar o compromisso.");
      return;
    }

    setAppointments((prev) => [...prev, data as Appointment]);
    setShowForm(false);
    resetForm();
  }

  async function handleStatusChange(id: string, status: Appointment["status"]) {
    const supabase = createClient();
    const { error: updateError } = await supabase
      .from("appointments")
      .update({ status })
      .eq("id", id);

    if (updateError) {
      toast.error(friendlyError(updateError));
      return;
    }

    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status } : a)),
    );
  }

  async function handleDelete(appointment: Appointment) {
    const ok = await confirmDialog({ title: "Excluir este compromisso?", confirmLabel: "Excluir", danger: true });
    if (!ok) return;

    const supabase = createClient();
    const { error: deleteError } = await supabase
      .from("appointments")
      .delete()
      .eq("id", appointment.id);

    if (deleteError) {
      toast.error(friendlyError(deleteError));
      return;
    }

    setAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
    toast.undo("Compromisso excluído.", async () => {
      const rest = omitId(appointment);
      const { data } = await supabase.from("appointments").insert(rest).select().single();
      if (data) setAppointments((prev) => [...prev, data as Appointment]);
    });
  }

  function renderCard(appointment: Appointment, faded: boolean) {
    const dt = new Date(appointment.datetime);
    const studentName = appointment.student_id
      ? studentsById.get(appointment.student_id) ?? "Aluno"
      : "Avulso";

    return (
      <div
        key={appointment.id}
        className={`card p-4 ${faded ? "opacity-70" : ""}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-zinc-100">{appointment.title}</p>
            <p className="mt-0.5 text-sm text-zinc-400">
              {dt.toLocaleDateString("pt-BR")} às{" "}
              {dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              {" · "}
              {studentName}
              {" · "}
              {appointment.duration_min} min
            </p>
            {appointment.notes && (
              <p className="mt-1.5 text-sm text-zinc-400">{appointment.notes}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleDelete(appointment)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
            aria-label="Excluir compromisso"
          >
            <Trash width={16} height={16} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((opt) => {
            const active = appointment.status === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleStatusChange(appointment.id, opt.value)}
                className={`chip ${active ? opt.activeClass : ""}`}
              >
                {active && <Check width={12} height={12} className="mr-1" />}
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agenda</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {appointments.length}{" "}
            {appointments.length === 1 ? "compromisso" : "compromissos"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary"
        >
          <Plus width={18} height={18} />
          Agendar
        </button>
      </div>

      {showForm && (
        <div className="card mt-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Título</label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Aula"
              />
            </div>
            <div>
              <label className="label">Cliente</label>
              <select
                className="input"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              >
                <option value="">Avulso</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Data</label>
              <input
                type="date"
                className="input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Hora</label>
              <input
                type="time"
                className="input"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Duração (min)</label>
              <input
                type="number"
                inputMode="numeric"
                onWheel={(e) => e.currentTarget.blur()}
                min={1}
                className="input"
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value) || 0)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Observações (opcional)</label>
              <textarea
                className="input min-h-20"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes do compromisso"
              />
            </div>
          </div>

          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-primary"
            >
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="btn-ghost"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && !showForm && <p className="mt-3 text-sm text-red-400">{error}</p>}

      {appointments.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center gap-3 p-10 text-center">
          <Calendar width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhum compromisso agendado</p>
          <p className="text-sm text-zinc-400">
            Agende aulas ou compromissos com seus clientes.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {upcoming.length > 0 && (
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">
                Próximos
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {upcoming.map((a) => renderCard(a, false))}
              </div>
            </div>
          )}

          {past.length > 0 && (
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">
                Anteriores
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {past.map((a) => renderCard(a, true))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
