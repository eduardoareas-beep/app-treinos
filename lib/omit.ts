// Remove chaves de um objeto sem mutar o original.
export function omit<T extends object, K extends keyof T>(obj: T, ...keys: K[]): Omit<T, K> {
  const rest: Partial<T> = { ...obj };
  for (const k of keys) delete rest[k];
  return rest as Omit<T, K>;
}
