"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Check, Plus } from "@/components/Icons";
import DraftEditor from "@/components/ai/DraftEditor";
import { saveDraftAsWorkout } from "@/lib/saveDraft";
import { dispatchPush } from "@/lib/dispatchPush";
import { WORKOUT_IMPORT, acceptAttr, rejectReason, sizeLabel } from "@/lib/importFiles";
import type { ImportedWorkout } from "@/lib/ai/workoutSchema";
import { workoutState } from "@/lib/schedule";
import { confirmDialog } from "@/lib/confirmDialog";
import type { Workout } from "@/lib/types";
import { normalizeName } from "@/lib/text";
import { friendlyError } from "@/lib/errorMessage";
import { BUCKETS, storagePath, upload } from "@/lib/supabase/storage";

type Status = "uploading" | "reading" | "ready" | "error";

type Draft = {
  workout: ImportedWorkout;
  target: string; // id do aluno, "new" (criar aluno) ou ""
  newName: string;
  saved: boolean;
  saving: boolean;
};

type Entry = {
  key: string;
  name: string;
  preview: string | null; // object URL para imagens
  jobId: string | null;
  status: Status;
  error: string | null;
  drafts: Draft[];
  open: boolean;
};

const STATUS_LABEL: Record<Status, string> = {
  uploading: "Enviando…",
  reading: "Lendo com IA…",
  ready: "Pronto para conferir",
  error: "Erro",
};

/** Importar fichas: arquivos → IA → rascunhos para conferir → fichas. */
export default function ImportClient({
  personalId,
  students,
}: {
  personalId: string;
  students: { id: string; full_name: string }[];
}) {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [studentList, setStudentList] = useState(students);
  const [dragging, setDragging] = useState(false);
  const [addNew, setAddNew] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Rascunhos já salvos ("chave#índice"): saveAll salva vários seguidos com o
  // mesmo `entry` da renderização, que não vê os salvos no meio do caminho.
  const savedRef = useRef(new Set<string>());

  const patch = (key: string, p: Partial<Entry>) =>
    setEntries((prev) => prev.map((e) => (e.key === key ? { ...e, ...p } : e)));
  const patchDraft = (key: string, i: number, p: Partial<Draft>) =>
    setEntries((prev) =>
      prev.map((e) => (e.key === key ? { ...e, drafts: e.drafts.map((d, j) => (j === i ? { ...d, ...p } : d)) } : e)),
    );

  function guessTarget(w: ImportedWorkout) {
    if (!w.student_name) return { target: "", newName: "" };
    const n = normalizeName(w.student_name);
    const match = studentList.find((s) => {
      const name = normalizeName(s.full_name);
      return name.includes(n) || n.includes(name);
    });
    return match ? { target: match.id, newName: "" } : { target: "new", newName: w.student_name };
  }

  async function processFile(entry: Entry, file: File) {
    const path = storagePath.importFile(personalId, file);
    try {
      await upload(supabase, BUCKETS.imports, path, file);
    } catch (e) {
      return patch(entry.key, { status: "error", error: friendlyError(e) });
    }

    const { data: job, error: jobError } = await supabase
      .from("import_jobs")
      .insert({ personal_id: personalId, file_path: path, file_name: file.name })
      .select()
      .single();
    if (jobError || !job) return patch(entry.key, { status: "error", error: friendlyError(jobError) });

    patch(entry.key, { jobId: job.id, status: "reading" });
    const res = await fetch("/api/ai/import-workout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: job.id }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.workouts) {
      return patch(entry.key, { status: "error", error: json.error ?? "Não foi possível ler o arquivo." });
    }
    patch(entry.key, {
      status: "ready",
      open: true,
      drafts: (json.workouts as ImportedWorkout[]).map((w) => ({
        workout: w,
        saved: false,
        saving: false,
        ...guessTarget(w),
      })),
    });
  }

  async function addFiles(list: FileList | File[]) {
    setNotice(null);
    const files = Array.from(list);
    const room = WORKOUT_IMPORT.maxFiles - entries.filter((e) => e.status !== "error").length;
    if (files.length > room) setNotice(`Máximo de ${WORKOUT_IMPORT.maxFiles} arquivos por vez. Os excedentes foram ignorados.`);

    const accepted = files.slice(0, Math.max(0, room)).map((file) => {
      const rejected = rejectReason(WORKOUT_IMPORT, file.name, file.size);
      const entry: Entry = {
        key: `${file.name}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
        jobId: null,
        status: rejected ? "error" : "uploading",
        error: rejected,
        drafts: [],
        open: false,
      };
      return { entry, file, rejected };
    });
    setEntries((prev) => [...prev, ...accepted.map((a) => a.entry)]);

    // Até 3 arquivos ao mesmo tempo
    const queue = accepted.filter((a) => !a.rejected);
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        await processFile(next.entry, next.file).catch(() =>
          patch(next!.entry.key, { status: "error", error: "Falha de conexão." }),
        );
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  async function saveDraft(entry: Entry, i: number) {
    const d = entry.drafts[i];
    if (!d.target || (d.target === "new" && !d.newName.trim())) {
      patchDraft(entry.key, i, {});
      setNotice("Escolha o aluno de cada ficha antes de salvar.");
      return false;
    }
    patchDraft(entry.key, i, { saving: true });
    try {
      let studentId = d.target;
      if (d.target === "new") {
        const { data: s, error } = await supabase
          .from("students")
          .insert({ personal_id: personalId, full_name: d.newName.trim() })
          .select("id, full_name")
          .single();
        if (error || !s) throw error ?? new Error("Não foi possível criar o aluno.");
        studentId = s.id;
        setStudentList((prev) => [...prev, s]);
      }

      // Aluno existente pode já ter uma ficha ativa — pergunta antes de empilhar
      // outra sem avisar (mesmo cuidado do fluxo manual e do "Gerar com IA").
      let deactivateCurrent = false;
      if (d.target !== "new") {
        const { data: existing } = await supabase
          .from("workouts")
          .select("id, name, active, start_date, weeks")
          .eq("student_id", studentId);
        const active = ((existing ?? []) as Workout[]).filter((w) => workoutState(w) === "ativa");
        if (active.length > 0) {
          deactivateCurrent = await confirmDialog({
            title: `${active.length === 1 ? `"${active[0].name}" está ativa` : `${active.length} fichas já estão ativas`}`,
            description: "Desativar antes de salvar esta ficha importada, ou manter as duas ativas?",
            confirmLabel: "Desativar e salvar",
            cancelLabel: "Manter as duas",
          });
        }
      }

      await saveDraftAsWorkout(supabase, {
        personalId,
        studentId,
        draft: d.workout,
        addNewToLibrary: addNew,
        deactivateCurrent,
      });
      patchDraft(entry.key, i, { saving: false, saved: true, target: studentId });
      savedRef.current.add(`${entry.key}#${i}`);
      const allSaved = entry.drafts.every((x, j) => x.saved || savedRef.current.has(`${entry.key}#${j}`));
      if (allSaved && entry.jobId) {
        const { error } = await supabase.from("import_jobs").update({ status: "saved" }).eq("id", entry.jobId);
        if (error) console.error("import_jobs: não marcou como salvo", error);
      }
      return true;
    } catch (e) {
      patchDraft(entry.key, i, { saving: false });
      setNotice(friendlyError(e, "Não foi possível salvar."));
      return false;
    }
  }

  async function saveAll() {
    let count = 0;
    for (const entry of entries) {
      for (let i = 0; i < entry.drafts.length; i++) {
        const d = entry.drafts[i];
        if (!d.saved && d.target && (d.target !== "new" || d.newName.trim())) {
          if (await saveDraft(entry, i)) count++;
        }
      }
    }
    if (count) {
      dispatchPush();
      setNotice(`${count} ficha${count === 1 ? "" : "s"} salva${count === 1 ? "" : "s"}.`);
      router.refresh();
    }
  }

  const pending = entries.flatMap((e) => e.drafts).filter((d) => !d.saved).length;
  const busy = entries.some((e) => e.status === "uploading" || e.status === "reading");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Importar fichas</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Envie fotos, prints, PDFs ou planilhas das fichas que você já tem. A IA transcreve e você confere antes de
          salvar.
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className={`card flex flex-col items-center gap-3 border-dashed p-8 text-center ${
          dragging ? "border-brand-300 bg-brand-300/5" : ""
        }`}
      >
        <p className="font-semibold">Arraste os arquivos aqui</p>
        <p className="text-xs text-zinc-500">
          JPG, PNG, WEBP, PDF (com texto), XLSX ou CSV · até {WORKOUT_IMPORT.maxFiles} arquivos de {sizeLabel(WORKOUT_IMPORT.maxBytes)} · os arquivos são apagados em {WORKOUT_IMPORT.retentionDays} dias
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={acceptAttr(WORKOUT_IMPORT)}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button type="button" onClick={() => inputRef.current?.click()} className="btn-primary">
          <Plus width={16} height={16} />
          Escolher arquivos
        </button>
        <p className="max-w-md text-[11px] text-zinc-500">
          O conteúdo dos arquivos (inclusive nomes que aparecerem na ficha) é enviado à IA só para a transcrição.
        </p>
      </div>

      {notice && <p className="rounded-xl border border-ink-700 bg-ink-850 p-3 text-sm text-zinc-200">{notice}</p>}

      {entries.map((entry) => (
        <div key={entry.key} className="card overflow-hidden">
          <button
            type="button"
            onClick={() => patch(entry.key, { open: !entry.open })}
            className="flex w-full items-center gap-3 p-4 text-left"
          >
            {entry.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={entry.preview} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-ink-800 text-[10px] font-bold uppercase text-zinc-400">
                {entry.name.split(".").pop()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{entry.name}</p>
              <p
                className={`text-xs ${
                  entry.status === "error" ? "text-red-400" : entry.status === "ready" ? "text-brand-300" : "text-zinc-400"
                }`}
              >
                {entry.status === "error"
                  ? entry.error
                  : entry.status === "ready"
                    ? `${entry.drafts.length} ficha${entry.drafts.length === 1 ? "" : "s"} encontrada${entry.drafts.length === 1 ? "" : "s"} · ${entry.drafts.filter((d) => d.saved).length} salva(s)`
                    : STATUS_LABEL[entry.status]}
              </p>
            </div>
            {(entry.status === "uploading" || entry.status === "reading") && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-300 border-t-transparent" />
            )}
          </button>

          {entry.open && entry.status === "ready" && (
            <div className="space-y-6 border-t border-ink-700 p-4">
              {entry.preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={entry.preview} alt="Arquivo original" className="max-h-80 rounded-xl object-contain" />
              )}
              {entry.drafts.map((d, i) => (
                <div key={i} className="space-y-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="label flex-1">
                      Para qual aluno?{d.workout.source_hint ? ` (${d.workout.source_hint})` : ""}
                      <select
                        className="input mt-1.5 normal-case"
                        value={d.target}
                        disabled={d.saved}
                        onChange={(e) => patchDraft(entry.key, i, { target: e.target.value })}
                      >
                        <option value="">Escolha…</option>
                        <option value="new">+ Novo aluno</option>
                        {studentList.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {d.target === "new" && (
                      <input
                        aria-label="Nome do novo aluno"
                        className="input flex-1"
                        placeholder="Nome do aluno"
                        value={d.newName}
                        onChange={(e) => patchDraft(entry.key, i, { newName: e.target.value })}
                      />
                    )}
                    {d.saved ? (
                      <span className="chip gap-1 border-brand-300 text-brand-300">
                        <Check width={12} height={12} /> Salva
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await saveDraft(entry, i)) {
                            dispatchPush();
                            router.refresh();
                          }
                        }}
                        disabled={d.saving}
                        className="btn-primary"
                      >
                        {d.saving ? "Salvando…" : "Salvar ficha"}
                      </button>
                    )}
                  </div>
                  {!d.saved && (
                    <DraftEditor
                      draft={d.workout}
                      onChange={(w) => patchDraft(entry.key, i, { workout: w })}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {pending > 0 && (
        <div className="card sticky bottom-20 flex flex-wrap items-center gap-3 p-4 md:bottom-4">
          <label className="flex flex-1 items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={addNew} onChange={(e) => setAddNew(e.target.checked)} />
            Adicionar exercícios novos à minha biblioteca
          </label>
          <button type="button" onClick={saveAll} disabled={busy} className="btn-primary">
            Salvar todas com aluno escolhido
          </button>
        </div>
      )}
    </div>
  );
}
