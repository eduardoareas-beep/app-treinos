"use client";

import PasswordInput from "@/components/PasswordInput";
import { MIN_PASSWORD } from "@/lib/password";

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
