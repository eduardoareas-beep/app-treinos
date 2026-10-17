import type { Sex } from "@/lib/types";

// Protocolo de Jackson & Pollock (1978), 7 dobras cutâneas + fórmula de Siri.
// sum7 = soma das 7 dobras em mm. age = idade em anos completos.
export function pollock7BodyFat(sum7: number, age: number, sex: Sex): number {
  const density =
    sex === "M"
      ? 1.112 - 0.00043499 * sum7 + 0.00000055 * sum7 * sum7 - 0.00028826 * age
      : 1.097 - 0.00046971 * sum7 + 0.00000056 * sum7 * sum7 - 0.00012828 * age;
  const bodyFat = 495 / density - 450;
  return Math.round(bodyFat * 10) / 10;
}

export function ageFromBirthDate(birthDate: string, atDate: string): number {
  const b = new Date(birthDate + "T00:00:00");
  const a = new Date(atDate + "T00:00:00");
  let age = a.getFullYear() - b.getFullYear();
  const m = a.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && a.getDate() < b.getDate())) age--;
  return age;
}
