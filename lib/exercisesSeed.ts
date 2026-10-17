// Catálogo padrão de exercícios para o botão "Carregar biblioteca" em
// app/painel/exercicios. Cobre todos os MUSCLE_GROUPS de lib/types.ts com
// exercícios comuns de academia, em português.
export const EXERCISES_SEED: { name: string; muscle_group: string }[] = [
  // Peito
  { name: "Supino reto com barra", muscle_group: "Peito" },
  { name: "Supino inclinado com halteres", muscle_group: "Peito" },
  { name: "Supino reto com halteres", muscle_group: "Peito" },
  { name: "Crucifixo com halteres", muscle_group: "Peito" },
  { name: "Crossover no cabo (polia)", muscle_group: "Peito" },
  { name: "Flexão de braço (push-up)", muscle_group: "Peito" },

  // Costas
  { name: "Puxada frontal (pulley)", muscle_group: "Costas" },
  { name: "Puxada supinada", muscle_group: "Costas" },
  { name: "Remada curvada com barra", muscle_group: "Costas" },
  { name: "Remada baixa (cabo)", muscle_group: "Costas" },
  { name: "Remada unilateral com halter", muscle_group: "Costas" },
  { name: "Levantamento terra (deadlift)", muscle_group: "Costas" },

  // Ombros
  { name: "Desenvolvimento com halteres", muscle_group: "Ombros" },
  { name: "Desenvolvimento com barra (militar)", muscle_group: "Ombros" },
  { name: "Elevação lateral com halteres", muscle_group: "Ombros" },
  { name: "Elevação frontal com halteres", muscle_group: "Ombros" },
  { name: "Remada alta (upright row)", muscle_group: "Ombros" },

  // Bíceps
  { name: "Rosca direta com barra", muscle_group: "Bíceps" },
  { name: "Rosca alternada com halteres", muscle_group: "Bíceps" },
  { name: "Rosca scott", muscle_group: "Bíceps" },
  { name: "Rosca martelo", muscle_group: "Bíceps" },
  { name: "Rosca no cabo", muscle_group: "Bíceps" },

  // Tríceps
  { name: "Tríceps pulley (corda)", muscle_group: "Tríceps" },
  { name: "Tríceps testa com barra", muscle_group: "Tríceps" },
  { name: "Tríceps francês com halter", muscle_group: "Tríceps" },
  { name: "Mergulho no banco (bench dip)", muscle_group: "Tríceps" },
  { name: "Tríceps coice (kickback)", muscle_group: "Tríceps" },

  // Pernas
  { name: "Agachamento livre", muscle_group: "Pernas" },
  { name: "Leg press", muscle_group: "Pernas" },
  { name: "Cadeira extensora", muscle_group: "Pernas" },
  { name: "Cadeira flexora", muscle_group: "Pernas" },
  { name: "Afundo (passada)", muscle_group: "Pernas" },
  { name: "Stiff (levantamento terra romeno)", muscle_group: "Pernas" },
  { name: "Panturrilha em pé (calf raise)", muscle_group: "Pernas" },

  // Glúteos
  { name: "Elevação pélvica (hip thrust)", muscle_group: "Glúteos" },
  { name: "Cadeira abdutora", muscle_group: "Glúteos" },
  { name: "Agachamento búlgaro", muscle_group: "Glúteos" },
  { name: "Glúteo no cabo (coice no cabo)", muscle_group: "Glúteos" },

  // Abdômen
  { name: "Abdominal supra", muscle_group: "Abdômen" },
  { name: "Abdominal infra", muscle_group: "Abdômen" },
  { name: "Prancha isométrica (plank)", muscle_group: "Abdômen" },
  { name: "Abdominal bicicleta", muscle_group: "Abdômen" },
  { name: "Abdominal oblíquo", muscle_group: "Abdômen" },

  // Cardio
  { name: "Esteira", muscle_group: "Cardio" },
  { name: "Bicicleta ergométrica", muscle_group: "Cardio" },
  { name: "Pular corda", muscle_group: "Cardio" },
  { name: "Remo (ergômetro)", muscle_group: "Cardio" },

  // Corpo inteiro
  { name: "Burpee", muscle_group: "Corpo inteiro" },
  { name: "Kettlebell swing", muscle_group: "Corpo inteiro" },
  { name: "Thruster", muscle_group: "Corpo inteiro" },
  { name: "Mountain climber", muscle_group: "Corpo inteiro" },
];
