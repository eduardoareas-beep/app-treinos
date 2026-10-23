import { z } from "zod";
import { MUSCLE_GROUPS } from "@/lib/types";

// Formato de ficha que a IA devolve (gerar ficha e importar fichas).
// É só um rascunho: nada vai para o banco antes do personal confirmar.

export const DraftItemSchema = z.object({
  exercise_id: z
    .string()
    .nullable()
    .describe("id do exercício da biblioteca do personal, se houver correspondência; senão null"),
  name: z.string().describe("Nome do exercício em português"),
  muscle_group: z.enum(MUSCLE_GROUPS),
  sets: z.string().describe('Séries, ex.: "3" ou "3-4"'),
  reps: z.string().describe('Repetições, ex.: "10-12", "15", "30s", "até a falha"'),
  load: z.string().nullable().describe('Carga, ex.: "20 kg", "moderada", "RPE 7"; null se não houver'),
  rest_seconds: z.number().int().describe("Descanso em segundos"),
  notes: z.string().nullable().describe("Técnica, cadência, bi-set, observações"),
  confidence: z
    .enum(["high", "low"])
    .describe('Na importação, "low" quando a leitura do arquivo foi incerta; ao gerar, sempre "high"'),
});

export const DraftDaySchema = z.object({
  label: z.string().describe('Letra do treino: "A", "B", "C"...'),
  title: z.string().describe('Nome curto do dia, ex.: "Inferiores" ou "Peito e tríceps"'),
  items: z.array(DraftItemSchema),
});

export const DraftWorkoutSchema = z.object({
  name: z.string().describe('Nome da ficha, ex.: "ABC — Hipertrofia intermediário"'),
  goal: z.string(),
  notes: z
    .string()
    .nullable()
    .describe("Avisos ao personal (ex.: liberação médica recomendada); null se não houver"),
  schedule_mode: z.enum(["none", "weekly", "rotation"]),
  weekdays: z
    .array(z.number().int())
    .nullable()
    .describe("No modo weekly, dias da semana (0 = domingo … 6 = sábado), um por dia de treino, na ordem A, B, C…"),
  days: z.array(DraftDaySchema),
});

export const GenerateOutputSchema = z.object({ workout: DraftWorkoutSchema });

export const ImportOutputSchema = z.object({
  found: z.boolean().describe("false se o arquivo não contém uma ficha de treino"),
  message: z.string().nullable().describe("Explicação curta quando found = false"),
  workouts: z.array(
    DraftWorkoutSchema.extend({
      source_hint: z.string().nullable().describe('Onde estava no arquivo, ex.: "página 2" ou "aba Treino B"'),
      student_name: z.string().nullable().describe("Nome do aluno, se aparecer na ficha"),
    }),
  ),
});

export type DraftItem = z.infer<typeof DraftItemSchema>;
export type DraftDay = z.infer<typeof DraftDaySchema>;
export type DraftWorkout = z.infer<typeof DraftWorkoutSchema>;
export type ImportedWorkout = z.infer<typeof ImportOutputSchema>["workouts"][number];
