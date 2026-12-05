export const MIN_PASSWORD = 8;

// Regras mínimas de senha, iguais ao criar conta, redefinir e alterar.
export function passwordWeakness(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use letras e números na senha.";
  return null;
}

export function passwordProblem(password: string, confirm: string): string | null {
  return passwordWeakness(password) ?? (password !== confirm ? "As senhas não conferem." : null);
}

// Traduz os erros mais comuns do Supabase Auth ao trocar a senha.
export function passwordErrorMessage(error: { message?: string; code?: string } | null) {
  const msg = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  if (msg.includes("same_password") || msg.includes("different from the old")) {
    return "A nova senha precisa ser diferente da atual.";
  }
  if (msg.includes("weak_password") || msg.includes("weak")) return "Senha fraca. Use uma senha mais forte.";
  if (msg.includes("reauthentication")) return "Por segurança, entre de novo e tente outra vez.";
  if (msg.includes("session")) return "Sua sessão expirou. Peça um novo link.";
  return "Não foi possível salvar a nova senha.";
}
