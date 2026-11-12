import { requirePersonal } from "@/lib/auth";
import type { CheckinAssignment, CheckinForm, CheckinResponse, MonthlyReport, Student } from "@/lib/types";
import CheckinsClient from "@/components/CheckinsClient";
import { weekStartOf } from "@/lib/checkin";
import { todayISO } from "@/lib/dates";

export default async function CheckinsPage() {
  const { supabase, user } = await requirePersonal();
  const weekStart = weekStartOf(todayISO());

  const [{ data: students }, { data: forms }, { data: assignments }, { data: responses }, { data: reports }] =
    await Promise.all([
      supabase.from("students").select("id, full_name").eq("personal_id", user.id).order("full_name"),
      supabase.from("checkin_forms").select("*").eq("personal_id", user.id).order("created_at"),
      supabase.from("checkin_assignments").select("*").eq("personal_id", user.id),
      supabase
        .from("checkin_responses")
        .select("*")
        .eq("personal_id", user.id)
        .order("week_start", { ascending: false })
        .limit(200),
      supabase
        .from("monthly_reports")
        .select("*")
        .eq("personal_id", user.id)
        .order("month", { ascending: false })
        .limit(100),
    ]);

  return (
    <CheckinsClient
      personalId={user.id}
      students={(students ?? []) as Pick<Student, "id" | "full_name">[]}
      forms={(forms ?? []) as CheckinForm[]}
      assignments={(assignments ?? []) as CheckinAssignment[]}
      responses={(responses ?? []) as CheckinResponse[]}
      reports={(reports ?? []) as MonthlyReport[]}
      weekStart={weekStart}
    />
  );
}
