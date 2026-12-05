import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/dates";
import {
  buildReminders,
  dueDatesToCreate,
  REMINDER_OFFSET,
  type BillingPayment,
  type ReminderSettings,
  type ReminderStudent,
  type SubscriptionLite,
  manualCharge,
  OPEN_STATUSES,
} from "@/lib/billing";
import type { Cycle } from "@/lib/types";
import type { NotificationRow } from "@/lib/notifications";

type SubRow = SubscriptionLite & {
  personal_id: string;
  student_id: string;
  description: string;
  amount: number;
  provider: string;
};

/**
 * Parte de cobrança do cron diário:
 * 1) cria a cobrança das mensalidades manuais que vencem nos próximos 5 dias
 *    (idempotente: unique (subscription_id, due_date));
 * 2) monta a régua de lembretes. Devolve as linhas de `notifications` para o
 *    cron gravar junto com as demais (dedupe_key garante que não repete).
 */
export async function runBilling(admin: SupabaseClient, today: string) {
  const { data: subs } = await admin
    .from("subscriptions")
    .select("id, personal_id, student_id, description, amount, due_day, cycle, start_date, status, provider")
    .eq("status", "active")
    .eq("provider", "manual");

  const toCreate: Record<string, unknown>[] = [];
  for (const s of (subs ?? []) as SubRow[]) {
    for (const due of dueDatesToCreate({ ...s, cycle: s.cycle as Cycle }, today)) {
      toCreate.push(manualCharge(s, due));
    }
  }
  let created = 0;
  if (toCreate.length) {
    const { data } = await admin
      .from("payments")
      .upsert(toCreate, { onConflict: "subscription_id,due_date", ignoreDuplicates: true })
      .select("id");
    created = data?.length ?? 0;
  }

  // Régua: só as cobranças que caem exatamente num marco (D-3, D0, D+1, D+3, D+7).
  const dueDates = Object.values(REMINDER_OFFSET).map((off) => addDays(today, -off));
  const { data: open } = await admin
    .from("payments")
    .select("id, student_id, amount, due_date, status")
    .in("status", OPEN_STATUSES)
    .in("due_date", dueDates);
  const payments = (open ?? []) as BillingPayment[];

  let reminders: NotificationRow[] = [];
  if (payments.length) {
    const studentIds = Array.from(new Set(payments.map((p) => p.student_id)));
    const { data: studs } = await admin
      .from("students")
      .select("id, user_id, personal_id, full_name")
      .in("id", studentIds);
    const students = (studs ?? []) as ReminderStudent[];
    const personalIds = Array.from(new Set(students.map((s) => s.personal_id)));
    const { data: settings } = await admin
      .from("billing_settings")
      .select("personal_id, reminders, reminder_texts")
      .in("personal_id", personalIds);
    const settingsByPersonal = new Map<string, ReminderSettings>(
      (settings ?? []).map((r) => [
        r.personal_id as string,
        { reminders: (r.reminders ?? {}) as ReminderSettings["reminders"], texts: (r.reminder_texts ?? {}) as ReminderSettings["texts"] },
      ]),
    );
    reminders = buildReminders({
      payments,
      students,
      settingsByPersonal,
      today,
    });
  }
  return { created, reminders };
}
