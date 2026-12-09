"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  RECIPES,
  SAMPLE_VARS,
  SUMIDO_DEFAULT_DAYS,
  SUMIDO_MAX_DAYS,
  SUMIDO_MIN_DAYS,
  TRIGGER_VARS,
  VAR_HINTS,
  firstName,
  renderMessage,
  validateDays,
  validateMessage,
  type Automation,
  type AutomationRun,
  type Recipe,
} from "@/lib/automations";
import { formatDateBR, formatTime } from "@/lib/format";
import { friendlyError } from "@/lib/errorMessage";
import { toast } from "@/lib/toast";

type StudentLite = { id: string; full_name: string; user_id: string | null };
type StatusFilter = "todos" | AutomationRun["status"];

const STATUS_LABEL: Record<AutomationRun["status"], string> = { enviado: "Enviado", ignorado: "Ignorado", erro: "Erro" };
const STATUS_CLASS: Record<AutomationRun["status"], string> = {
  enviado: "text-brand-300",
  ignorado: "text-zinc-400",
  erro: "text-red-400",
};

export default function AutomacoesClient({
  personalId,
  personalName,
  automations: initial,
  students,
  runs,
}: {
  personalId: string;
  personalName: string;
  automations: Automation[];
  students: StudentLite[];
  runs: AutomationRun[];
}) {
  const [tab, setTab] = useState<"receitas" | "historico">("receitas");
  const [automations, setAutomations] = useState(initial);
  const [filter, setFilter] = useState<StatusFilter>("todos");

  const studentName = useMemo(() => {
    const map = new Map(students.map((s) => [s.id, s.full_name]));
    return (id: string) => map.get(id) ?? "Aluno removido";
  }, [students]);
  const automationName = useMemo(() => {
    const map = new Map(automations.map((a) => [a.id, a.name]));
    return (id: string) => map.get(id) ?? "Automação";
  }, [automations]);

  const shown = filter === "todos" ? runs : runs.filter((r) => r.status === filter);
  const activeCount = automations.filter((a) => a.active).length;

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-bold">Automações</h1>
        <p className="text-sm text-zinc-400">
          Mensagens que o app manda por você no chat, com a marca &ldquo;mensagem automática&rdquo;. No máximo 1 por aluno por
          dia e 3 por semana, nunca entre 22h e 7h.
        </p>
      </div>

      <div className="flex gap-2" role="tablist">
        <button
          role="tab"
          aria-selected={tab === "receitas"}
          onClick={() => setTab("receitas")}
          className={`rounded-xl px-3.5 py-2 text-sm font-medium ${tab === "receitas" ? "bg-brand-300 text-on-brand" : "border border-ink-700 bg-ink-850 text-zinc-300"}`}
        >
          Receitas {activeCount > 0 && <span className="ml-1 rounded-full bg-on-brand/20 px-1.5">{activeCount} ligada{activeCount === 1 ? "" : "s"}</span>}
        </button>
        <button
          role="tab"
          aria-selected={tab === "historico"}
          onClick={() => setTab("historico")}
          className={`rounded-xl px-3.5 py-2 text-sm font-medium ${tab === "historico" ? "bg-brand-300 text-on-brand" : "border border-ink-700 bg-ink-850 text-zinc-300"}`}
        >
          Histórico
        </button>
      </div>

      {tab === "receitas" && (
        <div className="space-y-4">
          {RECIPES.map((r) => (
            <RecipeCard
              key={r.key}
              recipe={r}
              saved={automations.find((a) => a.recipe === r.key) ?? null}
              personalId={personalId}
              personalName={personalName}
              students={students.filter((s) => s.user_id)}
              onSaved={(a) => setAutomations((list) => [...list.filter((x) => x.id !== a.id), a])}
            />
          ))}
        </div>
      )}

      {tab === "historico" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(["todos", "enviado", "ignorado", "erro"] as StatusFilter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className={`chip ${filter === f ? "border-brand-300 text-brand-300" : ""}`}
              >
                {f === "todos" ? "Todos" : STATUS_LABEL[f]}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-zinc-500">
              {runs.length === 0 ? "Nenhuma mensagem automática ainda. Ligue uma receita para começar." : "Nada com esse filtro."}
            </p>
          ) : (
            <ul className="card divide-y divide-ink-700">
              {shown.map((r) => (
                <li key={r.id} className="space-y-1 p-4">
                  <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-semibold">{studentName(r.student_id)}</span>
                    <span className="text-zinc-400">· {automationName(r.automation_id)}</span>
                    <span className={`ml-auto text-xs font-semibold ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                  </div>
                  <p className="text-xs text-zinc-500">
                    {formatDateBR(r.created_at)} às {formatTime(r.created_at)}
                    {r.reason && ` · ${r.reason}`}
                  </p>
                  {r.message && <p className="whitespace-pre-wrap text-sm text-zinc-300">{r.message}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function RecipeCard({
  recipe,
  saved,
  personalId,
  personalName,
  students,
  onSaved,
}: {
  recipe: Recipe;
  saved: Automation | null;
  personalId: string;
  personalName: string;
  students: StudentLite[];
  onSaved: (a: Automation) => void;
}) {
  const [message, setMessage] = useState(saved?.message ?? recipe.message);
  const [days, setDays] = useState(saved?.params?.days ?? recipe.params.days ?? SUMIDO_DEFAULT_DAYS);
  const [previewId, setPreviewId] = useState(students[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const active = saved?.active ?? false;
  const hasDays = recipe.trigger === "sem_treinar";

  const invalid = validateMessage(message, recipe.trigger) ?? (hasDays ? validateDays(days) : null);
  const dirty = message !== (saved?.message ?? recipe.message) || (hasDays && days !== (saved?.params?.days ?? recipe.params.days));

  const previewStudent = students.find((s) => s.id === previewId);
  const preview = renderMessage(message, {
    ...SAMPLE_VARS,
    ...(hasDays ? { dias: String(days) } : {}),
    nome: firstName(previewStudent?.full_name) || "Ana",
    personal: firstName(personalName),
  });

  async function save(nextActive: boolean) {
    if (nextActive && invalid) return;
    setSaving(true);
    const { data, error } = await createClient()
      .from("automations")
      .upsert(
        {
          personal_id: personalId,
          recipe: recipe.key,
          name: recipe.name,
          trigger: recipe.trigger,
          params: hasDays ? { days } : {},
          message: invalid ? (saved?.message ?? recipe.message) : message,
          active: nextActive,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "personal_id,recipe" },
      )
      .select("*")
      .single();
    setSaving(false);
    if (error || !data) {
      toast.error(friendlyError(error, "Não deu para salvar a automação."));
      return;
    }
    onSaved(data as Automation);
    toast.success(nextActive === active ? "Automação salva." : nextActive ? `${recipe.name} ligada.` : `${recipe.name} desligada.`);
  }

  const fieldId = `msg-${recipe.key}`;

  return (
    <section className="card space-y-3 p-4" aria-labelledby={`title-${recipe.key}`}>
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <h2 id={`title-${recipe.key}`} className="text-sm font-semibold">
            {recipe.name}
          </h2>
          <p className="text-xs text-zinc-400">{recipe.description}</p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
          {active ? "Ligada" : "Desligada"}
          <input
            type="checkbox"
            role="switch"
            className="h-5 w-5 accent-brand-400"
            checked={active}
            disabled={saving || (!active && !!invalid)}
            onChange={() => save(!active)}
            aria-label={`${active ? "Desligar" : "Ligar"} ${recipe.name}`}
          />
        </label>
      </div>

      {hasDays && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`days-${recipe.key}`}>Enviar depois de</label>
          <input
            id={`days-${recipe.key}`}
            type="number"
            inputMode="numeric"
            min={SUMIDO_MIN_DAYS}
            max={SUMIDO_MAX_DAYS}
            className="input w-20"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          />
          <span>dias sem treinar</span>
        </div>
      )}

      <div>
        <label className="label" htmlFor={fieldId}>
          Mensagem
        </label>
        <textarea
          id={fieldId}
          className="input min-h-[90px]"
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {TRIGGER_VARS[recipe.trigger].map((v) => (
            <button
              key={v}
              type="button"
              className="chip text-xs hover:bg-ink-800"
              title={VAR_HINTS[v]}
              onClick={() => setMessage((m) => `${m}${m.endsWith(" ") || !m ? "" : " "}{${v}}`)}
            >
              {`{${v}}`}
            </button>
          ))}
        </div>
        {invalid && <p className="mt-1 text-xs text-red-400">{invalid}</p>}
      </div>

      <div className="rounded-xl border border-ink-700 bg-ink-900 p-3">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <p className="label !mb-0">Pré-visualização</p>
          {students.length > 0 && (
            <select
              className="input ml-auto w-auto py-1 text-xs"
              value={previewId}
              onChange={(e) => setPreviewId(e.target.value)}
              aria-label="Aluno da pré-visualização"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
          )}
        </div>
        <p className="whitespace-pre-wrap text-sm">{preview || "—"}</p>
        <p className="mt-1 text-[10px] uppercase tracking-wide text-zinc-500">mensagem automática</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={saving || !dirty || !!invalid} onClick={() => save(active)}>
          Salvar texto
        </button>
        {message !== recipe.message && (
          <button className="btn-ghost" type="button" onClick={() => setMessage(recipe.message)}>
            Voltar ao texto padrão
          </button>
        )}
      </div>
    </section>
  );
}
