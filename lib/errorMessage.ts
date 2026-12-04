// Traduz erros crus do Postgres/PostgREST (via Supabase) para PT-BR, sem nunca
// vazar SQL/código pro usuário final. Sem padrão reconhecido, cai num texto
// genérico — nunca error.message puro na tela.
export function friendlyError(
  error: unknown,
  fallback = "Não foi possível completar a ação. Tente de novo.",
): string {
  // Erros do Supabase chegam como objetos simples ({ message, code }), não como Error.
  const raw =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string"
        ? (error as { message: string }).message
        : "";
  if (!raw) return fallback;

  if (/duplicate key value violates unique constraint/i.test(raw)) {
    return "Já existe um registro com esses dados.";
  }
  if (/violates foreign key constraint/i.test(raw)) {
    return "Esse registro está em uso em outro lugar e não pode ser removido.";
  }
  if (/violates row-level security policy|permission denied/i.test(raw)) {
    return "Você não tem permissão para fazer isso.";
  }
  if (/violates check constraint|invalid input syntax/i.test(raw)) {
    return "Um dos valores informados não é válido.";
  }
  if (/failed to fetch|networkerror|network request failed/i.test(raw)) {
    return "Sem conexão. Verifique a internet e tente de novo.";
  }
  if (/jwt expired|invalid claim|refresh_token_not_found/i.test(raw)) {
    return "Sua sessão expirou. Atualize a página e entre de novo.";
  }
  return fallback;
}
