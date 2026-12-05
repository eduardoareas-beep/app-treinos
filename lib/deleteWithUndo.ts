import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { omit } from "@/lib/omit";

/**
 * Exclui uma linha e oferece "Desfazer", que a insere de novo (com outro id).
 * `generated`: colunas que o banco calcula e não aceitam valor no insert.
 */
export async function deleteWithUndo<Row extends { id: string }>(
  supabase: SupabaseClient,
  table: string,
  row: Row,
  {
    message,
    generated = [],
    onDeleted,
    onRestored,
  }: {
    message: string;
    generated?: (keyof Row)[];
    onDeleted: () => void;
    onRestored: (row: Row) => void;
  },
): Promise<boolean> {
  const { error } = await supabase.from(table).delete().eq("id", row.id);
  if (error) {
    toast.error(friendlyError(error));
    return false;
  }
  onDeleted();
  toast.undo(message, async () => {
    const { data, error: restoreError } = await supabase
      .from(table)
      .insert(omit(row, "id", ...generated) as Record<string, unknown>)
      .select()
      .single();
    if (restoreError || !data) return toast.error(friendlyError(restoreError, "Não foi possível desfazer."));
    onRestored(data as Row);
  });
  return true;
}
