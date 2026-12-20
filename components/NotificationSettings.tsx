"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import EnablePush from "@/components/EnablePush";
import { DEFAULT_PREFS } from "@/lib/notifications";
import type { NotificationPrefs, Role } from "@/lib/types";


const OPTIONS: { key: keyof NotificationPrefs; label: string; hint: string; roles: Role[] }[] = [
  {
    key: "workout_reminder",
    label: "Lembrete de treino",
    hint: "Às 7h nos dias de treino, se ainda não treinou.",
    roles: ["aluno"],
  },
  { key: "new_workout", label: "Ficha nova", hint: "Quando uma ficha ou fase nova é liberada.", roles: ["aluno"] },
  { key: "messages", label: "Mensagens", hint: "Novas mensagens no chat.", roles: ["aluno", "personal"] },
  {
    key: "student_finished",
    label: "Aluno concluiu treino",
    hint: "Aviso a cada treino concluído pelos alunos.",
    roles: ["personal"],
  },
  {
    key: "weekly_digest",
    label: "Resumo semanal",
    hint: "Segunda às 7h: alunos em risco ou sumidos.",
    roles: ["personal"],
  },
  {
    key: "billing",
    label: "Cobranças",
    hint: "Vencimento, atraso e pagamentos das mensalidades.",
    roles: ["aluno", "personal"],
  },
  {
    key: "automations",
    label: "Mensagens automáticas",
    hint: "Boas-vindas, recordes e lembretes que o personal deixa programados.",
    roles: ["aluno"],
  },
  {
    key: "quiet_hours",
    label: "Silêncio das 22h às 7h",
    hint: "Só mensagens chegam por push nesse horário.",
    roles: ["aluno", "personal"],
  },
];

export default function NotificationSettings({
  userId,
  role,
  initial,
}: {
  userId: string;
  role: Role;
  initial: Partial<NotificationPrefs> | null;
}) {
  const [prefs, setPrefs] = useState<NotificationPrefs>({ ...DEFAULT_PREFS, ...(initial ?? {}) });
  const [error, setError] = useState<string | null>(null);

  async function toggle(key: keyof NotificationPrefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    const { error: dbError } = await createClient()
      .from("notification_prefs")
      .upsert({ user_id: userId, ...next });
    setError(dbError ? dbError.message : null);
  }

  return (
    <div className="space-y-4">
      <EnablePush mode="settings" />
      <div className="card divide-y divide-ink-700">
        {OPTIONS.filter((o) => o.roles.includes(role)).map((o) => (
          <label key={o.key} className="flex cursor-pointer items-center gap-3 p-4">
            <div className="flex-1">
              <p className="text-sm font-semibold">{o.label}</p>
              <p className="text-xs text-zinc-400">{o.hint}</p>
            </div>
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand-400"
              checked={prefs[o.key]}
              onChange={() => toggle(o.key)}
            />
          </label>
        ))}
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
