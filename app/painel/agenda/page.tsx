import { requirePersonal } from "@/lib/auth";
import type { Appointment, Student } from "@/lib/types";
import AgendaClient from "@/components/AgendaClient";

export default async function AgendaPage() {
  const { supabase, user } = await requirePersonal();

  const { data: appointments } = await supabase
    .from("appointments")
    .select("*")
    .eq("personal_id", user.id)
    .order("datetime", { ascending: true });

  const { data: students } = await supabase
    .from("students")
    .select("id, full_name")
    .eq("personal_id", user.id);

  return (
    <AgendaClient
      personalId={user.id}
      initialAppointments={(appointments ?? []) as Appointment[]}
      students={(students ?? []) as Pick<Student, "id" | "full_name">[]}
    />
  );
}
