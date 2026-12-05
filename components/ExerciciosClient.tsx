"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { uploadExerciseVideo } from "@/lib/supabase/storage";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { deleteWithUndo } from "@/lib/deleteWithUndo";
import { friendlyError } from "@/lib/errorMessage";
import type { Exercise } from "@/lib/types";
import { LIMITS, MUSCLE_GROUPS } from "@/lib/types";
import {
  matchesQuery,
  personalizeFromCatalog,
  videoProblem,
  type CatalogExercise,
} from "@/lib/exerciseCatalog";
import {
  CATALOG_PAGE,
  LEVEL_LABEL,
  catalogEquipment,
  readVideoDuration,
  searchCatalog,
} from "@/lib/exerciseCatalogClient";
import { Plus, Trash, List } from "@/components/Icons";
import ExerciseThumb from "@/components/ExerciseThumb";
import ExerciseDemo from "@/components/ExerciseDemo";
import UseInWorkoutSheet from "@/components/UseInWorkoutSheet";

type Tab = "catalogo" | "meus";
type SheetTarget = { kind: "catalog"; exercise: CatalogExercise } | { kind: "mine"; exercise: Exercise };

export default function ExerciciosClient({
  personalId,
  initialExercises,
}: {
  personalId: string;
  initialExercises: Exercise[];
}) {
  const [supabase] = useState(() => createClient());
  const [tab, setTab] = useState<Tab>("catalogo");
  const [exercises, setExercises] = useState<Exercise[]>(initialExercises);
  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const customizedIds = useMemo(
    () => new Set(exercises.map((e) => e.catalog_id).filter(Boolean) as string[]),
    [exercises],
  );

  async function personalize(c: CatalogExercise) {
    setNotice(null);
    const { data, error } = await supabase
      .from("exercises")
      .insert(personalizeFromCatalog(c, personalId))
      .select()
      .single();
    if (error || !data) {
      setNotice(friendlyError(error, "Não foi possível personalizar."));
      return;
    }
    setExercises((prev) => [data as Exercise, ...prev]);
    setNotice(`“${c.name}” agora está em Meus, pronto para você editar.`);
    setTab("meus");
  }

  async function report(c: CatalogExercise) {
    const reason = prompt(`O que está errado em “${c.name}”?`);
    if (reason == null) return;
    if (reason.trim().length < LIMITS.reportReason.min) {
      toast.error("Descreva o problema em poucas palavras.");
      return;
    }
    const { error } = await supabase
      .from("exercise_reports")
      .insert({ catalog_id: c.id, reporter_id: personalId, reason: reason.trim().slice(0, 500) });
    if (error) toast.error(friendlyError(error));
    else toast.success("Obrigado! Vamos revisar este exercício.");
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Exercícios</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Catálogo pronto em português e os seus próprios.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2" role="tablist">
        {(
          [
            ["catalogo", "Catálogo"],
            ["meus", `Meus (${exercises.length})`],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn-ghost ${tab === id ? "border-brand-300 text-brand-300" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && <p className="mt-3 text-sm text-zinc-300">{notice}</p>}

      {tab === "catalogo" ? (
        <CatalogTab
          supabase={supabase}
          customizedIds={customizedIds}
          onUse={(c) => setSheet({ kind: "catalog", exercise: c })}
          onPersonalize={personalize}
          onReport={report}
          onShowMine={() => setTab("meus")}
        />
      ) : (
        <MineTab
          supabase={supabase}
          personalId={personalId}
          exercises={exercises}
          setExercises={setExercises}
          onUse={(e) => setSheet({ kind: "mine", exercise: e })}
          onGoCatalog={() => setTab("catalogo")}
        />
      )}

      {sheet && (
        <UseInWorkoutSheet
          supabase={supabase}
          personalId={personalId}
          target={sheet}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Aba Catálogo
// ---------------------------------------------------------------------------

function CatalogTab({
  supabase,
  customizedIds,
  onUse,
  onPersonalize,
  onReport,
  onShowMine,
}: {
  supabase: ReturnType<typeof createClient>;
  customizedIds: Set<string>;
  onUse: (c: CatalogExercise) => void;
  onPersonalize: (c: CatalogExercise) => void;
  onReport: (c: CatalogExercise) => void;
  onShowMine: () => void;
}) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [equipment, setEquipment] = useState("");
  const [level, setLevel] = useState("");
  const [equipmentOptions, setEquipmentOptions] = useState<string[]>([]);
  const [items, setItems] = useState<CatalogExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    catalogEquipment(supabase).then(setEquipmentOptions);
  }, [supabase]);

  // Nova busca a cada mudança de texto/filtro, com pausa na digitação
  // Cada mudança de filtro abre uma nova "geração"; respostas de uma geração
  // antiga (busca ou "carregar mais") são descartadas.
  const generation = useRef(0);
  useEffect(() => {
    const mine = ++generation.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await searchCatalog(supabase, { q, group, equipment, level });
      if (generation.current !== mine) return;
      setItems(res.items);
      setHasMore(res.items.length === CATALOG_PAGE);
      setError(res.error);
      setLoading(false);
    }, 250);
    return () => clearTimeout(t);
  }, [supabase, q, group, equipment, level]);

  const loadMore = useCallback(async () => {
    const mine = generation.current;
    setLoading(true);
    const res = await searchCatalog(supabase, { q, group, equipment, level }, items.length);
    if (generation.current !== mine) return;
    setItems((prev) => [...prev, ...res.items.filter((n) => !prev.some((p) => p.id === n.id))]);
    setHasMore(res.items.length === CATALOG_PAGE);
    setError(res.error);
    setLoading(false);
  }, [supabase, q, group, equipment, level, items.length]);

  return (
    <div className="mt-4">
      <input
        className="input"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por nome ou apelido (ex.: pulley)"
        aria-label="Buscar no catálogo"
      />

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setGroup(null)}
          className={`chip shrink-0 ${!group ? "border-brand-300 text-brand-300" : ""}`}
        >
          Todos
        </button>
        {MUSCLE_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(group === g ? null : g)}
            className={`chip shrink-0 ${group === g ? "border-brand-300 text-brand-300" : ""}`}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <select className="input" value={equipment} onChange={(e) => setEquipment(e.target.value)} aria-label="Equipamento">
          <option value="">Equipamento</option>
          {equipmentOptions.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <select className="input" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Nível">
          <option value="">Nível</option>
          {Object.entries(LEVEL_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      {!error && !loading && items.length === 0 && (
        <div className="card mt-4 flex flex-col items-center gap-3 p-8 text-center">
          <List width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhum exercício encontrado</p>
          <p className="text-sm text-zinc-400">Tente outro nome ou limpe os filtros.</p>
        </div>
      )}

      <div className="mt-4 space-y-3">
        {items.map((c) => {
          const mine = customizedIds.has(c.id);
          return (
            <div key={c.id} className="card p-3">
              <div className="flex items-center gap-3">
                <ExerciseThumb imageUrl={c.images[0]} muscleGroup={c.muscle_group} name={c.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-zinc-100">{c.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="chip">{c.muscle_group}</span>
                    {c.equipment && <span className="chip">{c.equipment}</span>}
                    {c.level && <span className="chip">{LEVEL_LABEL[c.level]}</span>}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onUse(c)} className="btn-primary !px-3 !py-2">
                  Usar na ficha
                </button>
                {mine ? (
                  <button type="button" onClick={onShowMine} className="btn-ghost !px-3 !py-2">
                    Já personalizado
                  </button>
                ) : (
                  <button type="button" onClick={() => onPersonalize(c)} className="btn-ghost !px-3 !py-2">
                    Personalizar
                  </button>
                )}
                <ExerciseDemo name={c.name} image={c.images[0]} image2={c.images[1]} video={c.video_url} />
                <button
                  type="button"
                  onClick={() => onReport(c)}
                  className="ml-auto text-xs text-zinc-500 hover:text-zinc-300"
                >
                  Exercício errado?
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {loading && <p className="mt-4 text-center text-sm text-zinc-500">Buscando…</p>}
      {!loading && hasMore && (
        <button type="button" onClick={loadMore} className="btn-ghost mt-4 w-full">
          Ver mais
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Aba Meus
// ---------------------------------------------------------------------------

function MineTab({
  supabase,
  personalId,
  exercises,
  setExercises,
  onUse,
  onGoCatalog,
}: {
  supabase: ReturnType<typeof createClient>;
  personalId: string;
  exercises: Exercise[];
  setExercises: React.Dispatch<React.SetStateAction<Exercise[]>>;
  onUse: (e: Exercise) => void;
  onGoCatalog: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [muscleGroup, setMuscleGroup] = useState<string>(MUSCLE_GROUPS[0]);
  const [imageUrl, setImageUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [instructions, setInstructions] = useState("");

  function resetForm() {
    setName("");
    setMuscleGroup(MUSCLE_GROUPS[0]);
    setImageUrl("");
    setVideoUrl("");
    setInstructions("");
    setError(null);
  }

  const groupsInUse = useMemo(() => {
    const set = new Set(exercises.map((e) => e.muscle_group).filter(Boolean) as string[]);
    return MUSCLE_GROUPS.filter((g) => set.has(g));
  }, [exercises]);

  const filtered = useMemo(
    () =>
      exercises.filter(
        (e) => (!activeGroup || e.muscle_group === activeGroup) && matchesQuery(q, e.name),
      ),
    [exercises, activeGroup, q],
  );

  async function handleSave() {
    if (!name.trim()) {
      setError("Informe o nome do exercício.");
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: insertError } = await supabase
      .from("exercises")
      .insert({
        personal_id: personalId,
        name: name.trim(),
        muscle_group: muscleGroup,
        image_url: imageUrl.trim() || null,
        media_url: videoUrl.trim() || null,
        instructions: instructions.trim() || null,
      })
      .select()
      .single();
    setSaving(false);
    if (insertError || !data) {
      setError(friendlyError(insertError, "Não foi possível salvar o exercício."));
      return;
    }
    setExercises((prev) => [data as Exercise, ...prev]);
    setShowForm(false);
    resetForm();
  }

  async function handleDelete(exercise: Exercise) {
    const ok = await confirmDialog({ title: "Excluir este exercício?", confirmLabel: "Excluir", danger: true });
    if (!ok) return;
    await deleteWithUndo(supabase, "exercises", exercise, {
      message: "Exercício excluído.",
      onDeleted: () => setExercises((prev) => prev.filter((e) => e.id !== exercise.id)),
      onRestored: (row) => setExercises((prev) => [row, ...prev]),
    });
  }

  async function handleVideo(exercise: Exercise, file: File | undefined) {
    if (!file) return;
    setError(null);
    const problem = videoProblem(file, await readVideoDuration(file));
    if (problem) {
      setError(problem);
      return;
    }
    setUploadingId(exercise.id);
    try {
      const url = await uploadExerciseVideo(supabase, personalId, file);
      const { error: updateError } = await supabase.from("exercises").update({ media_url: url }).eq("id", exercise.id);
      if (updateError) throw updateError;
      setExercises((prev) => prev.map((e) => (e.id === exercise.id ? { ...e, media_url: url } : e)));
    } catch (e) {
      setError((e as Error).message || "Não foi possível enviar o vídeo.");
    } finally {
      setUploadingId(null);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar nos meus exercícios"
          aria-label="Buscar nos meus exercícios"
        />
        <button type="button" onClick={() => setShowForm((v) => !v)} className="btn-primary shrink-0">
          <Plus width={18} height={18} />
          Novo
        </button>
      </div>

      {showForm && (
        <div className="card mt-4 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Nome*</label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Supino reto com barra"
              />
            </div>
            <div>
              <label className="label">Grupo muscular</label>
              <select className="input" value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)}>
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Imagem / GIF (opcional)</label>
              <input className="input" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." />
            </div>
            <div>
              <label className="label">Link de vídeo (opcional)</label>
              <input
                className="input"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://youtube.com/..."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Instruções (opcional)</label>
              <textarea
                className="input min-h-20"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Como executar o movimento"
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Depois de salvar, use “Enviar meu vídeo” no cartão para subir um MP4 curto seu.
          </p>
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="btn-ghost"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && !showForm && <p className="mt-3 text-sm text-red-400">{error}</p>}

      {groupsInUse.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveGroup(null)}
            className={`chip shrink-0 ${!activeGroup ? "border-brand-300 text-brand-300" : ""}`}
          >
            Todos
          </button>
          {groupsInUse.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setActiveGroup(g)}
              className={`chip shrink-0 ${activeGroup === g ? "border-brand-300 text-brand-300" : ""}`}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card mt-4 flex flex-col items-center gap-3 p-8 text-center">
          <List width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">
            {exercises.length === 0 ? "Você ainda não tem exercícios próprios" : "Nenhum exercício encontrado"}
          </p>
          {exercises.length === 0 && (
            <>
              <p className="text-sm text-zinc-400">
                O catálogo já tem centenas de exercícios prontos. Crie um exercício seu aqui ou personalize um do catálogo.
              </p>
              <button type="button" onClick={onGoCatalog} className="btn-ghost">
                Ver catálogo
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {filtered.map((exercise) => (
            <div key={exercise.id} className="card p-3">
              <div className="flex items-center gap-3">
                <ExerciseThumb imageUrl={exercise.image_url} muscleGroup={exercise.muscle_group} name={exercise.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-zinc-100">{exercise.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {exercise.muscle_group && <span className="chip">{exercise.muscle_group}</span>}
                    {exercise.catalog_id && <span className="chip">Do catálogo</span>}
                    {exercise.media_url && <span className="chip">Com vídeo</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(exercise)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
                  aria-label="Excluir exercício"
                >
                  <Trash width={16} height={16} />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onUse(exercise)} className="btn-primary !px-3 !py-2">
                  Usar na ficha
                </button>
                <label
                  className={`btn-ghost cursor-pointer !px-3 !py-2 ${uploadingId === exercise.id ? "pointer-events-none opacity-50" : ""}`}
                >
                  {uploadingId === exercise.id ? "Enviando…" : exercise.media_url ? "Trocar meu vídeo" : "Enviar meu vídeo"}
                  <input
                    type="file"
                    accept="video/mp4"
                    className="hidden"
                    onChange={(e) => {
                      handleVideo(exercise, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <ExerciseDemo
                  name={exercise.name}
                  image={exercise.image_url}
                  image2={exercise.image2_url}
                  video={exercise.media_url}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-zinc-500">Vídeo: MP4 de até 10 segundos e 3 MB. Só é baixado quando o aluno toca em “Tocar vídeo”.</p>
    </div>
  );
}
