import { requireAluno } from "@/lib/auth";
import NotificationSettings from "@/components/NotificationSettings";
import ThemeSettings from "@/components/ThemeSettings";
import ChangePassword from "@/components/ChangePassword";
import LogoutButton from "@/components/LogoutButton";
import type { NotificationPrefs } from "@/lib/types";

export default async function ConfiguracoesPage() {
  const { supabase, user } = await requireAluno();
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
        role="aluno"
        initial={(data ?? null) as Partial<NotificationPrefs> | null}
      />
      <h2 className="pt-4 text-sm font-semibold uppercase tracking-wide text-zinc-400">Conta</h2>
      <ChangePassword email={user.email ?? ""} />
      <LogoutButton className="flex items-center gap-2 rounded-xl border border-ink-700 bg-ink-850 px-3 py-2.5 text-sm font-medium text-zinc-100 hover:bg-ink-800" />
    </div>
  );
}
