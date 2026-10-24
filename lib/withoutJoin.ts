// Consultas que filtram via join (ex.: "*, students!inner(user_id)") trazem o
// objeto do join em cada linha; isto o remove antes de mandar ao navegador.
export function withoutJoin<T extends object, K extends keyof T>(rows: T[] | null, key: K): Omit<T, K>[] {
  return (rows ?? []).map((row) => {
    const copy = { ...row };
    delete copy[key];
    return copy;
  });
}
