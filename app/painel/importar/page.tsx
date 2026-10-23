import { requirePersonal } from "@/lib/auth";
import ImportClient from "@/components/ai/ImportClient";

export default async function ImportarPage() {
  const { supabase, user } = await requirePersonal();
  const { data: students } = await supabase
    .from("students")
    .select("id, full_name")
    .eq("personal_id", user.id)
    .order("full_name");

  return <ImportClient personalId={user.id} students={students ?? []} />;
}
