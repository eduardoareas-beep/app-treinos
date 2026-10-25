import { requirePersonal } from "@/lib/auth";
import NotificationSettings from "@/components/NotificationSettings";
import ThemeSettings from "@/components/ThemeSettings";
import ChangePassword from "@/components/ChangePassword";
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
      <h1 className="text-xl font-bold">Configurações</h1>
      <h2 className="pt-2 text-sm font-semibold uppercase tracking-wide text-zinc-400">Aparência</h2>
      <ThemeSettings />
      <h2 className="pt-4 text-sm font-semibold uppercase tracking-wide text-zinc-400">Notificações</h2>
      <NotificationSettings
        userId={user.id}
        role="personal"
        initial={(data ?? null) as Partial<NotificationPrefs> | null}
      />
      <h2 className="pt-4 text-sm font-semibold uppercase tracking-wide text-zinc-400">Conta</h2>
      <ChangePassword email={user.email ?? ""} />
    </div>
  );
}
