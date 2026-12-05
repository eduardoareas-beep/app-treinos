// Remove chaves de um objeto sem mutar o original — usado pra reinserir uma
// linha (undo de delete) sem o id antigo nem colunas que o banco gera.
export function omit<T extends object, K extends keyof T>(obj: T, ...keys: K[]): Omit<T, K> {
  const rest: Partial<T> = { ...obj };
  for (const k of keys) delete rest[k];
  return rest as Omit<T, K>;
}

export function omitId<T extends { id: unknown }>(obj: T): Omit<T, "id"> {
  return omit(obj, "id");
}
