import type { SupabaseClient } from "@supabase/supabase-js";
import type { CatalogExercise } from "@/lib/exerciseCatalog";

export const CATALOG_PAGE = 40;

export type CatalogFilters = {
  q?: string;
  group?: string | null;
  equipment?: string | null;
  level?: string | null;
};

// Busca no catálogo global pela função search_exercise_catalog (pg_trgm, sem acento).
export async function searchCatalog(
  supabase: SupabaseClient,
  f: CatalogFilters,
  offset = 0,
  limit = CATALOG_PAGE,
): Promise<{ items: CatalogExercise[]; error: string | null }> {
  const { data, error } = await supabase.rpc("search_exercise_catalog", {
    q: f.q ?? "",
    p_group: f.group || null,
    p_equipment: f.equipment || null,
    p_level: f.level || null,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return { items: [], error: error.message };
  return { items: (data ?? []) as CatalogExercise[], error: null };
}

// Valores para os filtros. Lista pequena (coluna única) e igual para todos.
export async function catalogEquipment(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase.from("exercise_catalog").select("equipment").not("equipment", "is", null);
  return Array.from(new Set((data ?? []).map((r: { equipment: string }) => r.equipment))).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export const LEVEL_LABEL: Record<string, string> = {
  iniciante: "Iniciante",
  intermediario: "Intermediário",
  avancado: "Avançado",
};

// Duração do vídeo escolhido, lida no próprio aparelho (só os metadados, sem enviar nada).
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    const done = (d: number | null) => {
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(null);
    v.src = url;
  });
}
