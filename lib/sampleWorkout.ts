import type { DraftItem, DraftWorkout } from "@/lib/ai/workoutSchema";

// Ficha de exemplo do onboarding: o personal vê, com um clique, como o aluno enxerga a ficha.

export const SAMPLE_STUDENT = {
  full_name: "Aluno de exemplo",
  goal: "Exemplo: pode apagar quando quiser",
};

const item = (
  name: string,
  muscle_group: DraftItem["muscle_group"],
  sets: string,
  reps: string,
  rest_seconds: number,
  load: string | null = null,
): DraftItem => ({ exercise_id: null, name, muscle_group, sets, reps, load, rest_seconds, notes: null, confidence: "high" });

export const SAMPLE_WORKOUT: DraftWorkout = {
  name: "Ficha de exemplo — corpo inteiro AB",
  goal: "Condicionamento geral",
  notes: "Ficha de demonstração. Edite, duplique ou apague.",
  schedule_mode: "none",
  weekdays: null,
  days: [
    {
      label: "A",
      title: "Pernas e empurrar",
      items: [
        item("Agachamento livre", "Pernas", "3", "10-12", 90),
        item("Supino reto com halteres", "Peito", "3", "10-12", 60),
        item("Desenvolvimento com halteres", "Ombros", "3", "10-12", 60),
        item("Prancha isométrica (plank)", "Abdômen", "3", "30s", 45),
      ],
    },
    {
      label: "B",
      title: "Costas e puxar",
      items: [
        item("Leg press", "Pernas", "3", "12-15", 90),
        item("Puxada frontal (pulley)", "Costas", "3", "10-12", 60),
        item("Remada baixa (cabo)", "Costas", "3", "10-12", 60),
        item("Rosca direta com barra", "Bíceps", "3", "10-12", 60),
      ],
    },
  ],
};
