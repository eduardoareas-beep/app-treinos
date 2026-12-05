import type { CheckinQuestion, CheckinResponseStatus } from "@/lib/types";
import { addDays, weekdayOf } from "@/lib/dates";

// Domingo da semana que contém `iso` (YYYY-MM-DD).
export function weekStartOf(iso: string): string {
  return addDays(iso, -weekdayOf(iso));
}

export const DEFAULT_CHECKIN_FORM_NAME = "Como foi sua semana?";

export const DEFAULT_CHECKIN_QUESTIONS: CheckinQuestion[] = [
  { id: "peso", type: "numero", label: "Peso (kg)", required: false },
  { id: "humor", type: "escala", label: "Como está seu humor?", required: true },
  { id: "sono", type: "escala", label: "Como está seu sono?", required: true },
  { id: "dor", type: "escala", label: "Alguma dor ou desconforto?", required: true },
  { id: "texto", type: "texto", label: "Quer contar mais alguma coisa?", required: false },
  { id: "foto", type: "foto", label: "Foto da semana (opcional)", required: false },
];

export function questionLabel(questions: CheckinQuestion[], id: string): string {
  return questions.find((q) => q.id === id)?.label ?? id;
}

/** O aluno respondeu o check-in da semana (enviado ou já respondido pelo personal). */
export function isCheckinAnswered(status: CheckinResponseStatus): boolean {
  return status === "enviado" || status === "respondido";
}
