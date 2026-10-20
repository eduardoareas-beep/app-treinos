import { requirePersonal } from "@/lib/auth";
import NotificationSettings from "@/components/NotificationSettings";
import type { NotificationPrefs } from "@/lib/types";

export default async function ConfiguracoesPage() {
  const { supabase, user } = await requirePersonal();
  const { data } = await supabase
    .from("notification_prefs")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-bold">Notificações</h1>
      <NotificationSettings
        userId={user.id}
        role="personal"
        initial={(data ?? null) as Partial<NotificationPrefs> | null}
      />
    </div>
  );
}
