// Modelos de treino prontos (aplicáveis a um cliente em 1 clique).

type TItem = {
  name: string;
  muscle_group: string;
  sets: string;
  reps: string;
  rest_seconds: number;
};

export type WorkoutTemplate = {
  id: string;
  name: string;
  goal: string;
  description: string;
  days: { label: string; title: string; items: TItem[] }[];
};

const i = (
  name: string,
  muscle_group: string,
  sets: string,
  reps: string,
  rest_seconds = 60,
): TItem => ({ name, muscle_group, sets, reps, rest_seconds });

export const TEMPLATES: WorkoutTemplate[] = [
  {
    id: "abc-hipertrofia",
    name: "ABC — Hipertrofia",
    goal: "Hipertrofia",
    description: "3 dias: Peito/Tríceps, Costas/Bíceps, Pernas/Ombros.",
    days: [
      {
        label: "A",
        title: "Peito e Tríceps",
        items: [
          i("Supino reto com barra", "Peito", "4", "8-12", 90),
          i("Supino inclinado com halteres", "Peito", "3", "10-12", 75),
          i("Crossover na polia", "Peito", "3", "12-15", 60),
          i("Tríceps pulley (corda)", "Tríceps", "4", "12-15", 60),
          i("Tríceps testa", "Tríceps", "3", "10-12", 60),
        ],
      },
      {
        label: "B",
        title: "Costas e Bíceps",
        items: [
          i("Puxada frontal (pulley)", "Costas", "4", "10-12", 75),
          i("Remada curvada com barra", "Costas", "4", "8-12", 90),
          i("Remada baixa (máquina)", "Costas", "3", "12", 60),
          i("Rosca direta com barra", "Bíceps", "4", "10-12", 60),
          i("Rosca alternada com halteres", "Bíceps", "3", "12", 60),
        ],
      },
      {
        label: "C",
        title: "Pernas e Ombros",
        items: [
          i("Agachamento livre", "Pernas", "4", "8-12", 120),
          i("Leg press 45°", "Pernas", "4", "12-15", 90),
          i("Cadeira extensora", "Pernas", "3", "15", 60),
          i("Mesa flexora", "Pernas", "3", "12-15", 60),
          i("Desenvolvimento com halteres", "Ombros", "4", "10-12", 75),
          i("Elevação lateral", "Ombros", "3", "15", 45),
        ],
      },
    ],
  },
  {
    id: "abcd-avancado",
    name: "ABCD — Avançado",
    goal: "Hipertrofia",
    description: "4 dias: Peito, Costas, Pernas, Ombros/Braços.",
    days: [
      {
        label: "A",
        title: "Peito",
        items: [
          i("Supino reto com barra", "Peito", "4", "8-10", 90),
          i("Supino inclinado com halteres", "Peito", "4", "10-12", 75),
          i("Crucifixo com halteres", "Peito", "3", "12-15", 60),
          i("Voador (peck deck)", "Peito", "3", "15", 45),
        ],
      },
      {
        label: "B",
        title: "Costas",
        items: [
          i("Barra fixa", "Costas", "4", "máx", 90),
          i("Remada curvada com barra", "Costas", "4", "8-10", 90),
          i("Puxada aberta", "Costas", "3", "12", 60),
          i("Remada unilateral com halter", "Costas", "3", "12", 60),
        ],
      },
      {
        label: "C",
        title: "Pernas",
        items: [
          i("Agachamento livre", "Pernas", "4", "8-10", 120),
          i("Leg press 45°", "Pernas", "4", "12", 90),
          i("Cadeira extensora", "Pernas", "4", "15", 60),
          i("Mesa flexora", "Pernas", "4", "12", 60),
          i("Panturrilha em pé", "Pernas", "4", "15-20", 45),
        ],
      },
      {
        label: "D",
        title: "Ombros e Braços",
        items: [
          i("Desenvolvimento militar com barra", "Ombros", "4", "8-10", 90),
          i("Elevação lateral", "Ombros", "4", "12-15", 45),
          i("Rosca direta com barra", "Bíceps", "4", "10-12", 60),
          i("Tríceps pulley (corda)", "Tríceps", "4", "12-15", 60),
        ],
      },
    ],
  },
  {
    id: "fullbody-iniciante",
    name: "Full Body — Iniciante",
    goal: "Condicionamento",
    description: "Corpo inteiro, ideal para começar (3x por semana).",
    days: [
      {
        label: "A",
        title: "Corpo inteiro",
        items: [
          i("Agachamento livre", "Pernas", "3", "12", 90),
          i("Supino reto com barra", "Peito", "3", "12", 75),
          i("Puxada frontal (pulley)", "Costas", "3", "12", 75),
          i("Desenvolvimento com halteres", "Ombros", "3", "12", 60),
          i("Rosca direta com barra", "Bíceps", "2", "12", 45),
          i("Tríceps pulley (corda)", "Tríceps", "2", "12", 45),
        ],
      },
    ],
  },
  {
    id: "emagrecimento",
    name: "Emagrecimento — Circuito + Cardio",
    goal: "Emagrecimento",
    description: "Circuito de força + aeróbico para gasto calórico.",
    days: [
      {
        label: "A",
        title: "Circuito full body",
        items: [
          i("Agachamento livre", "Pernas", "3", "15", 40),
          i("Leg press 45°", "Pernas", "3", "15", 40),
          i("Supino reto com barra", "Peito", "3", "15", 40),
          i("Puxada frontal (pulley)", "Costas", "3", "15", 40),
        ],
      },
      {
        label: "B",
        title: "Cardio + core",
        items: [
          i("Panturrilha em pé", "Pernas", "3", "20", 30),
          i("Rosca direta com barra", "Bíceps", "3", "15", 30),
        ],
      },
    ],
  },
];
