import { requireAluno } from "@/lib/auth";
import type { CheckinForm, CheckinResponse } from "@/lib/types";
import CheckinFormClient from "@/components/CheckinFormClient";
import { weekStartOf } from "@/lib/checkin";
import { todayISO } from "@/lib/dates";

export default async function CheckinPage() {
  const { supabase, user } = await requireAluno();
  const weekStart = weekStartOf(todayISO());

  const { data: student } = await supabase.from("students").select("id").eq("user_id", user.id).maybeSingle();
  if (!student) {
    return <p className="text-sm text-zinc-400">Check-in disponível depois que seu personal te atribuir.</p>;
  }

  const [{ data: assignment }, { data: response }] = await Promise.all([
    supabase.from("checkin_assignments").select("*").eq("student_id", student.id).eq("active", true).limit(1).maybeSingle(),
    supabase.from("checkin_responses").select("*").eq("student_id", student.id).eq("week_start", weekStart).maybeSingle(),
  ]);

  if (!assignment) {
    return <p className="text-sm text-zinc-400">Seu personal ainda não ligou o check-in semanal para você.</p>;
  }

  const { data: form } = await supabase.from("checkin_forms").select("*").eq("id", assignment.form_id).maybeSingle();
  if (!form) {
    return <p className="text-sm text-zinc-400">Formulário de check-in não encontrado.</p>;
  }

  return (
    <CheckinFormClient
      studentId={student.id}
      personalId={assignment.personal_id}
      form={form as CheckinForm}
      weekStart={weekStart}
      initial={(response as CheckinResponse | null) ?? null}
    />
  );
}
