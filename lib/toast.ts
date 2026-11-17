// Toast global simples (sem dependência externa): um módulo-fonte-da-verdade
// que components/Toaster.tsx assina. Chamar toast.error(...)/toast.success(...)
// de qualquer componente, sem precisar de contexto/provider por página.
export type ToastKind = "success" | "error";
export type ToastAction = { label: string; onClick: () => void };
export type ToastItem = { id: string; kind: ToastKind; message: string; action?: ToastAction };

let items: ToastItem[] = [];
let listeners: ((items: ToastItem[]) => void)[] = [];

function emit() {
  listeners.forEach((l) => l(items));
}

function dismiss(id: string) {
  items = items.filter((i) => i.id !== id);
  emit();
}

function push(kind: ToastKind, message: string, action?: ToastAction, duration?: number) {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());
  items = [...items, { id, kind, message, action }];
  emit();
  setTimeout(() => dismiss(id), duration ?? (kind === "error" ? 6000 : 4000));
  return id;
}

export const toast = {
  success(message: string) {
    return push("success", message);
  },
  error(message: string) {
    return push("error", message);
  },
  // Toast de sucesso com um botão "Desfazer" — pensado pra deletes baratos
  // (ver docs/specs-ux-retencao-ficha.md e a crítica de UX que motivou isto).
  undo(message: string, onUndo: () => void) {
    return push("success", message, { label: "Desfazer", onClick: onUndo }, 6000);
  },
  dismiss,
};

export function subscribeToasts(listener: (items: ToastItem[]) => void) {
  listeners.push(listener);
  listener(items);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}
