import { requirePersonal } from "@/lib/auth";
import type { Payment, Student } from "@/lib/types";
import FinanceiroClient from "@/components/FinanceiroClient";

export default async function FinanceiroPage() {
  const { supabase, user } = await requirePersonal();

  const [{ data: payments }, { data: students }] = await Promise.all([
    supabase
      .from("payments")
      .select("*")
      .eq("personal_id", user.id)
      .order("due_date", { ascending: false }),
    supabase
      .from("students")
      .select("id, full_name")
      .eq("personal_id", user.id),
  ]);

  return (
    <FinanceiroClient
      personalId={user.id}
      initialPayments={(payments ?? []) as Payment[]}
      students={(students ?? []) as Pick<Student, "id" | "full_name">[]}
    />
  );
}
