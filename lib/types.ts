export type Role = "personal" | "aluno";

export type Profile = {
  id: string;
  role: Role;
  full_name: string | null;
  created_at: string;
};

export type Student = {
  id: string;
  personal_id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  goal: string | null;
  notes: string | null;
  invite_code: string;
  created_at: string;
};

export type Exercise = {
  id: string;
  personal_id: string;
  name: string;
  muscle_group: string | null;
  image_url: string | null; // foto de demonstração (posição inicial)
  image2_url: string | null; // posição final (para animar o movimento)
  media_url: string | null; // vídeo (ex: YouTube)
  instructions: string | null;
  created_at: string;
};

export type Workout = {
  id: string;
  student_id: string;
  personal_id: string;
  name: string;
  goal: string | null;
  active: boolean;
  created_at: string;
};

export type WorkoutDay = {
  id: string;
  workout_id: string;
  label: string;
  title: string | null;
  order_index: number;
  created_at: string;
};

export type WorkoutItem = {
  id: string;
  day_id: string;
  exercise_id: string | null;
  name: string;
  muscle_group: string | null;
  image_url: string | null;
  image2_url: string | null;
  media_url: string | null;
  sets: string | null;
  reps: string | null;
  load: string | null;
  rest_seconds: number | null;
  notes: string | null;
  order_index: number;
  created_at: string;
};

export type SessionDetailItem = {
  item_id: string;
  name: string;
  sets_done: number;
  sets_total: number;
  load: string | null;
};

export type SessionLog = {
  id: string;
  student_id: string;
  day_id: string | null;
  completed_at: string;
  detail: SessionDetailItem[] | null;
};

export const MUSCLE_GROUPS = [
  "Peito",
  "Costas",
  "Ombros",
  "Bíceps",
  "Tríceps",
  "Pernas",
  "Glúteos",
  "Abdômen",
  "Cardio",
  "Corpo inteiro",
] as const;
