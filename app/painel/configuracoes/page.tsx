import { requirePersonal } from "@/lib/auth";
import NotificationSettings from "@/components/NotificationSettings";
import ThemeSettings from "@/components/ThemeSettings";
import AsaasConnectCard from "@/components/AsaasConnectCard";
import BillingSettingsCard from "@/components/BillingSettingsCard";
import ChangePassword from "@/components/ChangePassword";
import Link from "next/link";
import type { BillingSettings, NotificationPrefs } from "@/lib/types";

export default async function ConfiguracoesPage() {
  const { supabase, user } = await requirePersonal();
  const [{ data }, { data: billing }] = await Promise.all([
    supabase.from("notification_prefs").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("billing_settings").select("*").eq("personal_id", user.id).maybeSingle(),
  ]);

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
      <Link href="/painel/automacoes" className="card flex items-center gap-3 p-4 hover:bg-ink-800">
        <div className="flex-1">
          <p className="text-sm font-semibold">Mensagens automáticas</p>
          <p className="text-xs text-zinc-400">Boas-vindas, aluno sumido e parabéns por recorde.</p>
        </div>
        <span aria-hidden>›</span>
      </Link>
      <h2 className="pt-4 text-sm font-semibold uppercase tracking-wide text-zinc-400">Cobrança</h2>
      <AsaasConnectCard />
      <BillingSettingsCard personalId={user.id} initial={(billing ?? null) as BillingSettings | null} />
      <h2 className="pt-4 text-sm font-semibold uppercase tracking-wide text-zinc-400">Conta</h2>
      <ChangePassword email={user.email ?? ""} />
    </div>
  );
}
