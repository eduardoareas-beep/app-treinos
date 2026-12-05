"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Exercise } from "@/lib/types";
import { pickerOptions, type CatalogExercise, type PickerOption } from "@/lib/exerciseCatalog";
import { searchCatalog } from "@/lib/exerciseCatalogClient";
import ExerciseThumb from "@/components/ExerciseThumb";

const MINE_MAX = 6;
const CATALOG_MAX = 12;

/**
 * Campo de exercício da ficha: busca nos exercícios do personal e no catálogo
 * global (por nome ou apelido, sem acento). Escolher um item avisa `onPick`;
 * digitar de novo limpa a escolha (vale o nome digitado, como antes).
 */
export default function ExercisePicker({
  supabase,
  library,
  value,
  onValueChange,
  onPick,
  placeholder,
  className = "",
}: {
  supabase: SupabaseClient;
  library: Exercise[];
  value: string;
  onValueChange: (v: string) => void;
  onPick: (opt: PickerOption | null) => void;
  placeholder: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  const q = value.trim();
  const options = pickerOptions(library, catalog, q);
  const mine = options.flatMap((o) => (o.kind === "mine" ? [o.exercise] : [])).slice(0, MINE_MAX);
  const fromCatalog = options.flatMap((o) => (o.kind === "catalog" ? [o.exercise] : [])).slice(0, CATALOG_MAX);

  // Catálogo: só depois de 2 letras e de uma pausa na digitação
  useEffect(() => {
    if (!open || q.length < 2) {
      setCatalog([]);
      setLoading(false);
      return;
    }
    const mySeq = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await searchCatalog(supabase, { q }, 0, CATALOG_MAX + 6);
      if (mySeq !== seq.current) return;
      setCatalog(res.items);
      setLoading(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q, open, supabase]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function choose(opt: PickerOption) {
    onValueChange(opt.exercise.name);
    onPick(opt);
    setOpen(false);
  }

  const showList = open && (mine.length > 0 || fromCatalog.length > 0 || loading || q.length >= 2);

  return (
    <div ref={wrapRef} className={`relative min-w-0 flex-1 ${className}`}>
      <input
        value={value}
        onChange={(e) => {
          onValueChange(e.target.value);
          onPick(null);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className="input min-w-0"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls="exercise-picker-list"
      />
      {showList && (
        <ul
          id="exercise-picker-list"
          role="listbox"
          className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 p-1 shadow-lg"
        >
          {mine.map((e) => (
            <Row key={`m-${e.id}`} name={e.name} group={e.muscle_group} image={e.image_url} tag="Meu" onPick={() => choose({ kind: "mine", exercise: e })} />
          ))}
          {fromCatalog.map((c) => (
            <Row
              key={`c-${c.id}`}
              name={c.name}
              group={c.muscle_group}
              sub={c.equipment}
              image={c.images[0] ?? null}
              tag="Catálogo"
              onPick={() => choose({ kind: "catalog", exercise: c })}
            />
          ))}
          {loading && <li className="px-3 py-2 text-xs text-zinc-500">Buscando no catálogo…</li>}
          {!loading && mine.length === 0 && fromCatalog.length === 0 && (
            <li className="px-3 py-2 text-xs text-zinc-500">Nada encontrado. Pode usar o nome digitado.</li>
          )}
        </ul>
      )}
    </div>
  );
}

function Row({
  name,
  group,
  sub,
  image,
  tag,
  onPick,
}: {
  name: string;
  group: string | null;
  sub?: string | null;
  image: string | null;
  tag: string;
  onPick: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onPick} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-ink-800">
        <ExerciseThumb imageUrl={image} muscleGroup={group} name={name} className="h-10 w-10" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-zinc-100">{name}</span>
          <span className="block truncate text-xs text-zinc-500">{[group, sub].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="chip shrink-0">{tag}</span>
      </button>
    </li>
  );
}
