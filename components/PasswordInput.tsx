"use client";

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "@/components/Icons";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

// Campo de senha com botão para mostrar/ocultar (docs/specs-mostrar-senha.md).
// Começa oculto, volta a ocultar ao enviar o formulário e não tira o foco nem
// o cursor do campo ao alternar (no celular o teclado não fecha).
export default function PasswordInput({ id, className = "input", ...props }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const ref = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);

  // Volta a ocultar quando o formulário é enviado (sucesso ou erro)
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const hide = () => setVisible(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);

  function toggle() {
    const el = ref.current;
    const start = el?.selectionStart ?? null;
    const end = el?.selectionEnd ?? null;
    setVisible((v) => !v);
    // Trocar o type pode mover o cursor: devolve foco e posição depois do render
    setTimeout(() => {
      if (!el) return;
      el.focus();
      if (start != null && end != null) el.setSelectionRange(start, end);
    }, 0);
  }

  return (
    <div className="relative">
      <input ref={ref} id={inputId} type={visible ? "text" : "password"} className={`${className} pr-12`} {...props} />
      <button
        type="button"
        onClick={toggle}
        // Impede o botão de roubar o foco do campo
        onMouseDown={(e) => e.preventDefault()}
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        aria-pressed={visible}
        aria-controls={inputId}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-zinc-400 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-400/60"
      >
        {visible ? <EyeOff width={18} height={18} /> : <Eye width={18} height={18} />}
      </button>
    </div>
  );
}
