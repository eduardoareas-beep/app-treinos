import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hourNow } from "@/lib/dates";
import { must } from "@/lib/supabase/query";

type Pending = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  url: string | null;
  tag: string | null;
};

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

export function pushConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

// Envia por push as notificações ainda não enviadas (criadas pelos gatilhos do
// banco ou pelo cron). Cada linha é marcada com pushed_at antes do envio, com ou
// sem push: quem marca é quem envia, então chamadas simultâneas não duplicam.
export async function sendPending(admin: SupabaseClient) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:contato@example.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );

  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const pending = await must(
    admin.from("notifications").select("id").is("pushed_at", null).gte("created_at", since).order("created_at").limit(300),
  );
  if (!pending?.length) return { sent: 0 };
  const claimed = await must(
    admin
      .from("notifications")
      .update({ pushed_at: new Date().toISOString() })
      .in("id", pending.map((n) => n.id as string))
      .is("pushed_at", null)
      .select("id, user_id, type, title, body, url, tag"),
  );
  const list = (claimed ?? []) as Pending[];
  if (list.length === 0) return { sent: 0 };

  const userIds = Array.from(new Set(list.map((n) => n.user_id)));
  const [{ data: subs }, { data: prefs }] = await Promise.all([
    admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", userIds),
    admin.from("notification_prefs").select("user_id, quiet_hours").in("user_id", userIds),
  ]);
  const quiet = new Map((prefs ?? []).map((p) => [p.user_id as string, p.quiet_hours as boolean]));
  const isQuietNow = hourNow() >= 22 || hourNow() < 7;

  let sent = 0;
  const dead: string[] = [];
  for (const n of list) {
    // Silêncio das 22h às 7h, exceto mensagens.
    const silenced = isQuietNow && n.type !== "message" && (quiet.get(n.user_id) ?? true);
    if (!silenced) {
      const payload = JSON.stringify({
        title: n.title,
        body: n.body ?? "",
        url: n.url ?? "/",
        tag: n.tag ?? n.id,
      });
      for (const s of ((subs ?? []) as Sub[]).filter((x) => x.user_id === n.user_id)) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 60 * 60 * 12 },
          );
          sent++;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) dead.push(s.id);
        }
      }
    }
  }

  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
  return { sent, removed: dead.length };
}
