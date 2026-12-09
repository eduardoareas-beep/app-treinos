import type { SupabaseClient } from "@supabase/supabase-js";
import { pushConfigured, sendPending } from "@/lib/push";
import { wanted, type NotificationRow } from "@/lib/notifications";
import type { NotificationPrefs } from "@/lib/types";

/**
 * Grava as notificações (o dedupe_key impede repetir), respeitando as
 * preferências de cada usuário, e envia por push o que estiver pendente.
 */
export async function notify(admin: SupabaseClient, rows: NotificationRow[], opts: { flush?: boolean } = {}) {
  // flush: envia o que já estiver pendente mesmo sem linhas novas (ex.: mensagens automáticas)
  if (rows.length === 0 && !opts.flush) return { created: 0 };
  const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const { data: prefs } = await admin.from("notification_prefs").select("*").in("user_id", userIds);
  const prefsByUser = new Map(
    ((prefs ?? []) as (Partial<NotificationPrefs> & { user_id: string })[]).map((p) => [p.user_id, p]),
  );
  const keep = wanted(rows, prefsByUser);
  if (keep.length) {
    const { error } = await admin.from("notifications").upsert(keep, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (error) throw new Error(`notificações não gravadas: ${error.message}`);
  }
  const push = pushConfigured() ? await sendPending(admin) : { skipped: "push não configurado" };
  return { created: keep.length, push };
}
