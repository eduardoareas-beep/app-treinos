// Confirmação estilizada do app, no lugar do confirm() nativo do navegador —
// mesmo padrão de módulo-fonte-da-verdade de lib/toast.ts. Uso:
//   const ok = await confirmDialog({ title: "Excluir X?", danger: true });
//   if (!ok) return;
export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  // true = ação destrutiva/irreversível (botão de confirmar em vermelho).
  danger?: boolean;
};

export type ConfirmRequest = ConfirmOptions & { id: string; resolve: (ok: boolean) => void };

let current: ConfirmRequest | null = null;
let listeners: ((req: ConfirmRequest | null) => void)[] = [];

function emit() {
  listeners.forEach((l) => l(current));
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    // Só um diálogo por vez — uma segunda chamada cancela a anterior.
    current?.resolve(false);
    current = {
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()),
      confirmLabel: "Confirmar",
      cancelLabel: "Cancelar",
      danger: false,
      ...options,
      resolve,
    };
    emit();
  });
}

export function subscribeConfirm(listener: (req: ConfirmRequest | null) => void) {
  listeners.push(listener);
  listener(current);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function answerConfirm(id: string, ok: boolean) {
  if (current?.id !== id) return;
  current.resolve(ok);
  current = null;
  emit();
}
