// Remove uma chave de um objeto sem mutar o original — usado pra reinserir uma
// linha (undo de delete) sem o id antigo, deixando o banco gerar um novo.
export function omitId<T extends { id: unknown }>(obj: T): Omit<T, "id"> {
  const rest: Partial<T> = { ...obj };
  delete rest.id;
  return rest as Omit<T, "id">;
}
