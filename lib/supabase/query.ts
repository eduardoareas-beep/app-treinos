// supabase-js devolve o erro em vez de lançar, e o PostgREST corta toda resposta
// em 1000 linhas, qualquer que seja o .limit(). Estas duas funções cuidam disso.

export const PAGE_ROWS = 1000;

type Result<T> = { data: T; error: { message: string } | null };

/** Os dados da consulta; erro do banco vira exceção em vez de "nada encontrado". */
export async function must<T>(query: PromiseLike<Result<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Todas as linhas, página por página (até `max`). `page` precisa ordenar por algo
 * estável (termine em uma coluna única), senão linhas se repetem ou somem.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<Result<T[] | null>>,
  max = Infinity,
): Promise<T[]> {
  const out: T[] = [];
  while (out.length < max) {
    const size = Math.min(PAGE_ROWS, max - out.length);
    const rows = (await must(page(out.length, out.length + size - 1))) ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}
