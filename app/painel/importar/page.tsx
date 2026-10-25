import { requirePersonal } from "@/lib/auth";
import ImportTabs from "@/components/ImportTabs";
import type { RecentBatch } from "@/components/ImportAlunos";

export default async function ImportarPage({ searchParams }: { searchParams: { aba?: string } }) {
  const { supabase, user, profile } = await requirePersonal();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

  const [{ data: students }, { data: batched }] = await Promise.all([
    supabase.from("students").select("id, full_name, email, phone").eq("personal_id", user.id).order("full_name"),
    supabase
      .from("students")
      .select("import_batch, user_id, created_at")
      .eq("personal_id", user.id)
      .not("import_batch", "is", null)
      .gt("created_at", since),
  ]);

  const byBatch = new Map<string, RecentBatch>();
  for (const s of batched ?? []) {
    const b = byBatch.get(s.import_batch) ?? { id: s.import_batch, count: 0, unlinked: 0, createdAt: s.created_at };
    b.count++;
    if (!s.user_id) b.unlinked++;
    if (s.created_at < b.createdAt) b.createdAt = s.created_at;
    byBatch.set(s.import_batch, b);
  }
  const recent = Array.from(byBatch.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const list = students ?? [];
  const initialTab = searchParams.aba === "fichas" ? "fichas" : searchParams.aba === "alunos" || list.length === 0 ? "alunos" : "fichas";

  return (
    <ImportTabs
      personalId={user.id}
      personalName={profile?.full_name ?? null}
      students={list}
      recent={recent}
      initialTab={initialTab}
    />
  );
}
