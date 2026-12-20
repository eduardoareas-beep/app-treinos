import type { NotificationPrefs } from "@/lib/types";

// Notificações do app: cada tipo, a preferência que o desliga e o caminho único
// para gravar e enviar por push (notify, em lib/notify.ts, só no servidor). Os gatilhos do banco (message, new_workout,
// student_finished) conferem a preferência no próprio SQL.

/** Valores sem linha em notification_prefs (iguais aos defaults da tabela). */
export const DEFAULT_PREFS: NotificationPrefs = {
  workout_reminder: true,
  new_workout: true,
  messages: true,
  student_finished: false,
  weekly_digest: true,
  quiet_hours: true,
  billing: true,
  automations: true,
};

/** Tipo → preferência que o desliga (null: não há como desligar). */
export const KIND_PREF = {
  new_workout: "new_workout",
  workout_reminder: "workout_reminder",
  weekly_digest: "weekly_digest",
  billing: "billing",
  billing_personal: "billing",
  checkin_reminder: null,
  message: "messages",
  student_finished: "student_finished",
} as const satisfies Record<string, keyof NotificationPrefs | null>;

export type NotificationKind = keyof typeof KIND_PREF;

export type NotificationRow = {
  user_id: string;
  type: NotificationKind;
  title: string;
  body: string | null;
  url: string;
  dedupe_key: string;
};

/** Só as linhas que cada usuário quer receber. */
export function wanted(rows: NotificationRow[], prefsByUser: Map<string, Partial<NotificationPrefs>>) {
  return rows.filter((r) => {
    const pref = KIND_PREF[r.type];
    return pref == null || (prefsByUser.get(r.user_id)?.[pref] ?? DEFAULT_PREFS[pref]);
  });
}
