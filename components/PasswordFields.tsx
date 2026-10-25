"use client";

import PasswordInput from "@/components/PasswordInput";

export const MIN_PASSWORD = 8;

// Regras mínimas de senha, iguais nas telas de redefinir e alterar.
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use letras e números na senha.";
  if (password !== confirm) return "As senhas não conferem.";
  return null;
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

export default function PasswordFields({
  password,
  confirm,
  onPassword,
  onConfirm,
  newLabel = "Nova senha",
}: {
  password: string;
  confirm: string;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
  newLabel?: string;
}) {
  return (
    <>
      <div>
        <label className="label" htmlFor="new-password">
          {newLabel}
        </label>
        <PasswordInput
          id="new-password"
          required
          minLength={MIN_PASSWORD}
          autoComplete="new-password"
          className="input"
          value={password}
          onChange={(e) => onPassword(e.target.value)}
        />
        <p className="mt-1 text-xs text-zinc-500">Mínimo de {MIN_PASSWORD} caracteres, com letras e números.</p>
      </div>
      <div>
        <label className="label" htmlFor="confirm-password">
          Confirmar nova senha
        </label>
        <PasswordInput
          id="confirm-password"
          required
          autoComplete="new-password"
          className="input"
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
        />
      </div>
    </>
  );
}
