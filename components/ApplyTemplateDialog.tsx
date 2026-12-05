"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";
import { STATUS_INFO, type Adherence, type AdherenceStatus } from "@/lib/adherence";
import type { Student } from "@/lib/types";
import { normalizeName } from "@/lib/text";
import { friendlyError } from "@/lib/errorMessage";

const MAX_STUDENTS = 50;

type Template = { id: string; name: string; goal: string | null; days: unknown[] };

// Aplica um modelo do personal a vários alunos de uma vez (2c).
export default function ApplyTemplateDialog({
  students,
  adherence,
  onClose,
  initialSelected,
}: {
  students: Student[];
  adherence: Record<string, Adherence>;
  onClose: () => void;
  // Pré-seleciona quem já estava marcado na lista de alunos, em vez de obrigar
  // o personal a re-selecionar dentro do diálogo (ver critique de usabilidade).
  initialSelected?: string[];
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialSelected?.slice(0, MAX_STUDENTS)));
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<AdherenceStatus | "">("");
  const [startDate, setStartDate] = useState("");
  const [deactivate, setDeactivate] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    createClient()
      .from("workout_templates")
      .select("id, name, goal, days")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setTemplates(data ?? []);
        if (data?.[0]) setTemplateId(data[0].id);
      });
  }, []);

  const visible = useMemo(() => {
    const q = normalizeName(search);
    return students.filter(
      (s) =>
        (!q || normalizeName(s.full_name).includes(q)) && (!status || adherence[s.id]?.status === status),
    );
  }, [students, adherence, search, status]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_STUDENTS) next.add(id);
      return next;
    });
  }

  const allVisibleSelected = visible.length > 0 && visible.every((s) => selected.has(s.id));
  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach((s) => next.delete(s.id));
      else for (const s of visible) if (next.size < MAX_STUDENTS) next.add(s.id);
      return next;
    });
  }

  async function apply() {
    setSaving(true);
    setMessage(null);
    const { data, error } = await createClient().rpc("apply_template", {
      p_template_id: templateId,
      p_student_ids: Array.from(selected),
      p_start_date: startDate || null,
      p_deactivate_current: deactivate,
    });
    setSaving(false);
    if (error) {
      setMessage({ ok: false, text: friendlyError(error) });
      return;
    }
    const count = ((data ?? []) as string[]).length;
    dispatchPush();
    router.refresh();
    setMessage({ ok: true, text: `Ficha criada para ${count} aluno${count === 1 ? "" : "s"}.` });
    setSelected(new Set());
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink-950/90 p-4 backdrop-blur">
      <div className="card mx-auto max-w-xl space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-bold">Aplicar modelo a vários alunos</p>
            <p className="text-sm text-zinc-400">Cria uma ficha por aluno a partir de um modelo seu.</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost px-3 py-2 text-xs">
            Fechar
          </button>
        </div>

        {templates && templates.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Você ainda não tem modelos. Abra uma ficha e use “Salvar como modelo”.
          </p>
        ) : (
          <>
            <div>
              <label className="label" htmlFor="tpl">
                Modelo
              </label>
              <select id="tpl" className="input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {(templates ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.days.length} dia{t.days.length === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="tpl-start">
                  Início (opcional)
                </label>
                <input
                  id="tpl-start"
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <label className="flex items-end gap-2 pb-2 text-sm text-zinc-300">
                <input type="checkbox" checked={deactivate} onChange={(e) => setDeactivate(e.target.checked)} />
                Desativar a ficha atual de cada aluno
              </label>
            </div>

            <div>
              <div className="flex flex-wrap gap-2">
                <input
                  className="input min-w-0 flex-1"
                  placeholder="Buscar aluno"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  aria-label="Filtrar por status"
                  className="input w-auto"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AdherenceStatus | "")}
                >
                  <option value="">Todos</option>
                  {(Object.keys(STATUS_INFO) as AdherenceStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STATUS_INFO[st].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-zinc-400">
                <button type="button" onClick={toggleAll} className="underline">
                  {allVisibleSelected ? "Desmarcar visíveis" : "Marcar visíveis"}
                </button>
                <span>
                  {selected.size} selecionado{selected.size === 1 ? "" : "s"} (máx. {MAX_STUDENTS})
                </span>
              </div>
              <ul className="mt-2 max-h-72 divide-y divide-ink-700 overflow-y-auto rounded-xl border border-ink-700">
                {visible.map((s) => {
                  const st = adherence[s.id]?.status;
                  return (
                    <li key={s.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-ink-850">
                        <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} />
                        <span className="min-w-0 flex-1 truncate">{s.full_name}</span>
                        {st && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_INFO[st].color}`} />}
                      </label>
                    </li>
                  );
                })}
                {visible.length === 0 && <li className="px-3 py-4 text-center text-sm text-zinc-500">Nenhum aluno.</li>}
              </ul>
            </div>

            {message && <p className={`text-sm ${message.ok ? "text-brand-300" : "text-red-400"}`}>{message.text}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="btn-ghost">
                Cancelar
              </button>
              <button
                type="button"
                onClick={apply}
                disabled={saving || !templateId || selected.size === 0}
                className="btn-primary"
              >
                {saving ? "Aplicando..." : `Aplicar a ${selected.size} aluno${selected.size === 1 ? "" : "s"}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
