"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { BillingSettings } from "@/lib/types";
import {
  BLOCK_DAYS_MAX,
  BLOCK_DAYS_MIN,
  clampBlockDays,
  DEFAULT_REMINDERS,
  DEFAULT_TEXTS,
  REMINDER_LABEL,
  type ReminderKey,
} from "@/lib/billing";
import { friendlyError } from "@/lib/errorMessage";

const KEYS = Object.keys(REMINDER_LABEL) as ReminderKey[];

export default function BillingSettingsCard({
  personalId,
  initial,
}: {
  personalId: string;
  initial: BillingSettings | null;
}) {
  const [policy, setPolicy] = useState(initial?.policy ?? "avisar");
  const [days, setDays] = useState(String(initial?.block_after_days ?? 7));
  const [reminders, setReminders] = useState({ ...DEFAULT_REMINDERS, ...(initial?.reminders ?? {}) });
  const [texts, setTexts] = useState(initial?.reminder_texts ?? {});
  const [pix, setPix] = useState(initial?.pix_key_manual ?? "");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState("saving");
    setError(null);
    // Só grava o texto que difere do padrão; vazio volta ao padrão.
    const cleanTexts = Object.fromEntries(
      KEYS.flatMap((k) => {
        const t = texts[k];
        const title = t?.title?.trim();
        const body = t?.body?.trim();
        return title || body ? [[k, { ...(title ? { title } : {}), ...(body ? { body } : {}) }]] : [];
      }),
    );
    const { error: e } = await createClient()
      .from("billing_settings")
      .upsert({
        personal_id: personalId,
        policy,
        block_after_days: clampBlockDays(parseInt(days, 10)),
        reminders,
        reminder_texts: cleanTexts,
        pix_key_manual: pix.trim() || null,
      });
    if (e) {
      setState("error");
      setError(friendlyError(e));
      return;
    }
    setDays(String(clampBlockDays(parseInt(days, 10))));
    setState("saved");
  }

  return (
    <div className="card space-y-4 p-5">
      <div>
        <p className="label">Quando o aluno atrasa</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["avisar", "Só avisar"],
              ["bloquear", "Bloquear treino"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={policy === value}
              onClick={() => setPolicy(value)}
              className={`btn-ghost ${policy === value ? "border-brand-300 text-brand-300" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        {policy === "bloquear" ? (
          <div className="mt-3">
            <label className="label" htmlFor="bs-days">
              Bloquear depois de quantos dias de atraso ({BLOCK_DAYS_MIN} a {BLOCK_DAYS_MAX})
            </label>
            <input id="bs-days" className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            <p className="mt-2 text-xs text-zinc-500">
              O bloqueio é suave: o aluno vê o aviso e o botão de pagar, o treino do dia fica travado e o histórico
              continua visível. Você pode liberar um aluno por alguns dias na tela do Financeiro.
            </p>
          </div>
        ) : (
          <p className="mt-2 text-xs text-zinc-500">O aluno em atraso recebe avisos e continua treinando.</p>
        )}
      </div>

      <div>
        <p className="label">Chave Pix (para cobrança fora do Asaas)</p>
        <input className="input" value={pix} onChange={(e) => setPix(e.target.value)} placeholder="CPF, e-mail, telefone ou chave aleatória" aria-label="Chave Pix" />
        <p className="mt-1 text-xs text-zinc-500">Aparece para o aluno em Pagamentos e na mensagem do WhatsApp.</p>
      </div>

      <div>
        <p className="label">Lembretes ao aluno</p>
        <div className="space-y-2">
          {KEYS.map((k) => (
            <label key={k} className="flex items-center justify-between gap-3 text-sm">
              <span>{REMINDER_LABEL[k]}</span>
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand-300"
                checked={!!reminders[k]}
                onChange={() => setReminders((r) => ({ ...r, [k]: !r[k] }))}
              />
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          No máximo um aviso por dia por aluno, sempre fora do horário de silêncio. Você também recebe um aviso
          quando alguém passa 1 dia em atraso.
        </p>
        <button type="button" className="mt-2 text-xs text-brand-300 underline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Esconder textos" : "Editar textos dos lembretes"}
        </button>
        {open && (
          <div className="mt-3 space-y-3">
            <p className="text-xs text-zinc-500">Use {"{nome}"}, {"{valor}"} e {"{vencimento}"}. Em branco usa o texto padrão.</p>
            {KEYS.map((k) => (
              <div key={k} className="space-y-1.5">
                <p className="text-xs font-medium text-zinc-300">{REMINDER_LABEL[k]}</p>
                <input
                  className="input"
                  aria-label={`Título: ${REMINDER_LABEL[k]}`}
                  placeholder={DEFAULT_TEXTS[k].title}
                  value={texts[k]?.title ?? ""}
                  onChange={(e) => setTexts((t) => ({ ...t, [k]: { ...t[k], title: e.target.value } }))}
                />
                <input
                  className="input"
                  aria-label={`Texto: ${REMINDER_LABEL[k]}`}
                  placeholder={DEFAULT_TEXTS[k].body}
                  value={texts[k]?.body ?? ""}
                  onChange={(e) => setTexts((t) => ({ ...t, [k]: { ...t[k], body: e.target.value } }))}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex items-center gap-3">
        <button type="button" className="btn-primary" onClick={save} disabled={state === "saving"}>
          {state === "saving" ? "Salvando..." : "Salvar cobrança"}
        </button>
        {state === "saved" && <span className="text-sm text-emerald-400">Salvo</span>}
      </div>
    </div>
  );
}
