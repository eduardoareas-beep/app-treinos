import { addDays, diffDays, localDateOf } from "@/lib/dates";
import { formatKg } from "@/lib/format";
import { exerciseKey, toSetPerf, bestOf } from "@/lib/progress";

// Automações (docs/specs-proximas-features.md, item 7): regras "se acontecer X,
// mande Y" que o personal liga em /painel/automacoes. Aqui fica só a lógica
// pura (receitas, variáveis, anti-spam, gatilhos), testada em automations.test.ts.
// Quem lê o banco e envia é lib/automationsRun.ts.

export type AutomationTrigger = "vinculou" | "sem_treinar" | "recorde";
export type RecipeKey = "boas_vindas" | "sumido" | "recorde";

export type Automation = {
  id: string;
  personal_id: string;
  recipe: RecipeKey | null;
  name: string;
  trigger: AutomationTrigger;
  params: { days?: number };
  delay_hours: number;
  action: "chat" | "push" | "notify_personal";
  message: string;
  scope: "all" | "group" | "student";
  student_ids: string[];
  excluded_ids: string[];
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type AutomationRun = {
  id: string;
  automation_id: string;
  personal_id: string;
  student_id: string;
  dedupe_key: string;
  status: "enviado" | "ignorado" | "erro";
  reason: string | null;
  message: string | null;
  created_at: string;
};

/** Variáveis de cada gatilho. {nome} e {personal} valem em todos. */
export const TRIGGER_VARS: Record<AutomationTrigger, string[]> = {
  vinculou: ["nome", "personal"],
  sem_treinar: ["nome", "personal", "dias"],
  recorde: ["nome", "personal", "exercicio", "carga"],
};

export const VAR_HINTS: Record<string, string> = {
  nome: "primeiro nome do aluno",
  personal: "seu primeiro nome",
  dias: "dias sem treinar",
  exercicio: "exercício do recorde",
  carga: "carga do recorde, em kg",
};

export type Recipe = {
  key: RecipeKey;
  name: string;
  description: string;
  trigger: AutomationTrigger;
  params: { days?: number };
  message: string;
};

export const SUMIDO_DEFAULT_DAYS = 5;
export const SUMIDO_MIN_DAYS = 2;
export const SUMIDO_MAX_DAYS = 30;
/** Folga para o cron que falhou um dia: além disso o aluno já está sumido há muito e não recebe. */
export const SUMIDO_WINDOW_DAYS = 2;
/** Evento mais velho que isso é descartado (ex.: treinos importados de outro app). */
export const EVENT_MAX_AGE_HOURS = 48;

export const RECIPES: Recipe[] = [
  {
    key: "boas_vindas",
    name: "Boas-vindas",
    description: "Quando o aluno vincula a conta pelo código ou link de convite.",
    trigger: "vinculou",
    params: {},
    message:
      "Oi, {nome}! Que bom ter você aqui. Sua ficha já está no app: é só abrir a aba Treino. Qualquer dúvida, me chama por aqui. {personal}",
  },
  {
    key: "sumido",
    name: "Aluno sumido",
    description: "Quando o aluno passa alguns dias sem registrar treino. Uma vez só, até ele treinar de novo.",
    trigger: "sem_treinar",
    params: { days: SUMIDO_DEFAULT_DAYS },
    message:
      "Oi, {nome}! Senti sua falta nos treinos esses {dias} dias. Está tudo bem? Se precisar ajustar algo na ficha ou nos horários, me fala.",
  },
  {
    key: "recorde",
    name: "Parabéns pelo recorde",
    description: "Quando o aluno bate a maior carga que já registrou em um exercício.",
    trigger: "recorde",
    params: {},
    message: "Parabéns, {nome}! Novo recorde no {exercicio}: {carga} kg. Continue assim! 💪",
  },
];

export function recipeOf(key: RecipeKey): Recipe {
  return RECIPES.find((r) => r.key === key)!;
}

export function firstName(full: string | null | undefined): string {
  return (full ?? "").trim().split(/\s+/)[0] ?? "";
}

/** Variáveis usadas no texto, sem repetir: "{nome} e {nome}" → ["nome"]. */
export function varsIn(template: string): string[] {
  return Array.from(new Set(Array.from(template.matchAll(/\{([^{}\s]+)\}/g), (m) => m[1])));
}

/** Motivo pelo qual a regra não pode ser ligada, ou null se está tudo certo. */
export function validateMessage(template: string, trigger: AutomationTrigger): string | null {
  if (!template.trim()) return "Escreva a mensagem.";
  if (template.length > 1000) return "A mensagem pode ter no máximo 1000 caracteres.";
  const unknown = varsIn(template).filter((v) => !TRIGGER_VARS[trigger].includes(v));
  if (unknown.length) {
    return `Variável que não existe aqui: ${unknown.map((v) => `{${v}}`).join(", ")}.`;
  }
  return null;
}

export function validateDays(days: number | undefined): string | null {
  if (days == null || !Number.isInteger(days) || days < SUMIDO_MIN_DAYS || days > SUMIDO_MAX_DAYS) {
    return `Escolha entre ${SUMIDO_MIN_DAYS} e ${SUMIDO_MAX_DAYS} dias.`;
  }
  return null;
}

/** Troca as variáveis conhecidas; as que faltarem viram texto vazio. */
export function renderMessage(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{([^{}\s]+)\}/g, (_, name: string) => vars[name] ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Regra vale para este aluno (escopo e exclusões). */
export function appliesTo(a: Pick<Automation, "scope" | "student_ids" | "excluded_ids">, studentId: string): boolean {
  if (a.excluded_ids.includes(studentId)) return false;
  if (a.scope === "all") return true;
  return a.student_ids.includes(studentId);
}

// ---------------- Anti-spam ----------------

export const LIMIT_PER_DAY = 1;
export const LIMIT_PER_WEEK = 3;

/**
 * Motivo para segurar uma automática, ou null se pode enviar. `sentAt` são os
 * envios (status "enviado") do aluno nos últimos 7 dias, de todas as regras.
 */
export function limitReason(sentAt: string[], now: Date): string | null {
  const today = localDateOf(now.toISOString());
  const weekAgo = now.getTime() - 7 * 86_400_000;
  if (sentAt.filter((t) => localDateOf(t) === today).length >= LIMIT_PER_DAY) return "limite diário";
  if (sentAt.filter((t) => new Date(t).getTime() > weekAgo).length >= LIMIT_PER_WEEK) return "limite semanal";
  return null;
}

/** Silêncio das 22h às 7h (mesma janela do push): a mensagem espera a manhã. */
export function isQuietHour(hour: number): boolean {
  return hour >= 22 || hour < 7;
}

/** O aluno falou com o personal há menos de 24 h: lembretes de "sumido" pausam. */
export function repliedRecently(lastStudentMessageAt: string | null, now: Date): boolean {
  return lastStudentMessageAt != null && now.getTime() - new Date(lastStudentMessageAt).getTime() < 86_400_000;
}

// ---------------- Gatilhos ----------------

/**
 * Aluno sumido: dias desde o último treino, se ele completou `days` (com a
 * folga do cron), ou null. Quem nunca treinou não entra: é caso de boas-vindas.
 */
export function sumidoDays(lastTrainedAt: string | null, today: string, days: number): number | null {
  if (!lastTrainedAt) return null;
  const since = diffDays(today, localDateOf(lastTrainedAt));
  return since >= days && since <= days + SUMIDO_WINDOW_DAYS ? since : null;
}

/** Desde quando buscar treinos para achar o último de cada aluno no cron. */
export function sumidoSince(today: string, maxDays: number): string {
  return addDays(today, -(maxDays + SUMIDO_WINDOW_DAYS + 1));
}

type SetRow = {
  exercise_id: string | null;
  exercise_name: string;
  reps: number | null;
  load_kg: number | string | null;
  done?: boolean;
};

export type SessionRecord = { exercise: string; load: number; prev: number };

/**
 * Melhor recorde de carga de uma sessão contra todo o histórico anterior do
 * aluno (exercício novo, sem histórico, não conta). Com vários, o de maior
 * ganho percentual.
 */
export function bestRecord(sessionSets: SetRow[], previousSets: SetRow[]): SessionRecord | null {
  const prevBest = new Map<string, number>();
  for (const s of previousSets) {
    if (s.done === false) continue;
    const load = bestOf([toSetPerf(s)]).maxLoad;
    if (load == null) continue;
    const key = exerciseKey(s);
    prevBest.set(key, Math.max(prevBest.get(key) ?? 0, load));
  }
  let best: SessionRecord | null = null;
  for (const s of sessionSets) {
    if (s.done === false) continue;
    const load = toSetPerf(s).load_kg;
    const prev = prevBest.get(exerciseKey(s));
    if (load == null || prev == null || prev <= 0 || load <= prev) continue;
    if (!best || load / prev > best.load / best.prev) best = { exercise: s.exercise_name, load, prev };
  }
  return best;
}

export function recordVars(r: SessionRecord): Record<string, string> {
  return { exercicio: r.exercise, carga: formatKg(r.load) };
}

/** Chave que impede repetir: regra:aluno:evento. */
export function dedupeKey(automationId: string, studentId: string, event: string): string {
  return `${automationId}:${studentId}:${event}`;
}

/** Variáveis de exemplo para a pré-visualização, quando o aluno real não tem o dado. */
export const SAMPLE_VARS: Record<string, string> = { dias: String(SUMIDO_DEFAULT_DAYS), exercicio: "Supino reto", carga: "42,5" };
