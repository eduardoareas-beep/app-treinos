// "Concluir treino" (docs/benchmark-ux-features.md, U1).
import type { ConfirmOptions } from "@/lib/confirmDialog";

export const canFinish = (done: number) => done > 0;

/** Confirmação a mostrar antes de gravar um treino incompleto; completo → null. */
export function finishPrompt(done: number, total: number, unit: string): ConfirmOptions | null {
  const left = total - done;
  if (left <= 0) return null;
  return {
    title: `${left === 1 ? "Falta" : "Faltam"} ${left} de ${total} ${unit}`,
    description: "O treino será salvo só com o que você marcou como feito.",
    confirmLabel: "Concluir assim",
    cancelLabel: "Voltar ao treino",
  };
}
