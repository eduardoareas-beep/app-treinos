import { requirePersonal } from "@/lib/auth";
import AutomacoesClient from "@/components/AutomacoesClient";
import type { Automation, AutomationRun } from "@/lib/automations";

export default async function AutomacoesPage() {
  const { supabase, user, profile } = await requirePersonal();

  const [{ data: automations }, { data: students }, { data: runs }] = await Promise.all([
    supabase.from("automations").select("*").eq("personal_id", user.id),
    supabase.from("students").select("id, full_name, user_id").eq("personal_id", user.id).order("full_name"),
    supabase
      .from("automation_runs")
      .select("*")
      .eq("personal_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return (
    <AutomacoesClient
      personalId={user.id}
      personalName={profile?.full_name ?? ""}
      automations={(automations ?? []) as Automation[]}
      students={(students ?? []) as { id: string; full_name: string; user_id: string | null }[]}
      runs={(runs ?? []) as AutomationRun[]}
    />
  );
}
