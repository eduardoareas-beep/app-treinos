import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";

type RowUpdater<Row> = (update: (row: Row) => Row) => void;

/** true se o patch muda algum campo da linha (objetos contam sempre como mudança). */
export function hasChanges<Row>(row: Row, patch: Partial<Row>): boolean {
  return (Object.keys(patch) as (keyof Row)[]).some((key) => !Object.is(row[key], patch[key]));
}

/**
 * Mostra a mudança na hora, grava e, se a gravação falhar, avisa e volta os
 * campos ao valor anterior (a tela nunca mostra o que não foi salvo).
 */
export async function saveRow<Row extends { id: string }>(
  supabase: SupabaseClient,
  table: string,
  row: Row,
  patch: Partial<Row>,
  setRow: RowUpdater<Row>,
): Promise<boolean> {
  // Sair de um campo sem mexer nele não precisa ir ao banco
  if (!hasChanges(row, patch)) return true;
  const before: Partial<Row> = {};
  for (const key of Object.keys(patch) as (keyof Row)[]) before[key] = row[key];
  setRow((r) => ({ ...r, ...patch }));
  const { error } = await supabase.from(table).update(patch as Record<string, unknown>).eq("id", row.id);
  if (!error) return true;
  toast.error(friendlyError(error));
  setRow((r) => ({ ...r, ...before }));
  return false;
}

/** Atualizador de uma linha dentro de uma lista no estado do React. */
export function inList<Row extends { id: string }>(
  setList: (update: (rows: Row[]) => Row[]) => void,
  id: string,
): RowUpdater<Row> {
  return (update) => setList((rows) => rows.map((r) => (r.id === id ? update(r) : r)));
}
