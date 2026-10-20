export type Role = "personal" | "aluno";

export type Profile = {
  id: string;
  role: Role;
  full_name: string | null;
  created_at: string;
};

export type Sex = "M" | "F";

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
  sex: Sex | null; // usado no cálculo de % gordura por dobras cutâneas
  birth_date: string | null; // ISO date — idem
  weekly_target: number | null; // meta de treinos por semana (adesão)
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
  start_date: string | null; // ISO date — início do programa
  weeks: number | null; // duração; null = sem término
  schedule_mode: ScheduleMode;
  created_at: string;
};

export type ScheduleMode = "none" | "weekly" | "rotation";

// Modo "weekly": dia da semana (0 = domingo) → dia da ficha
export type ScheduleEntry = {
  workout_id: string;
  weekday: number;
  day_id: string;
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
  scheduled_date: string | null; // dia planejado que este treino cumpriu
  started_at: string | null;
  detail: SessionDetailItem[] | null;
};

// Uma série registrada (tabela session_sets)
export type SessionSet = {
  id: string;
  session_id: string;
  student_id: string;
  exercise_id: string | null;
  exercise_name: string;
  set_index: number;
  reps: number | null;
  load_kg: number | null;
  done: boolean;
  performed_at: string;
};

// ---- Chat ----
export type ThreadSummary = {
  id: string;
  kind: "direct" | "group";
  title: string;
  announce_only: boolean;
  student_id: string | null;
  last_body: string | null;
  last_at: string;
  unread: number;
  member_count: number;
};

export type SessionMeta = {
  label: string;
  title: string;
  sets_done: number;
  sets_total: number;
  duration_min: number | null;
};

export type Message = {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_name: string | null;
  body: string | null;
  attachment_url: string | null;
  session_log_id: string | null;
  meta: { session?: SessionMeta } | null;
  deleted_at: string | null;
  created_at: string;
};

// ---- Notificações ----
export type AppNotification = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  url: string | null;
  read_at: string | null;
  created_at: string;
};

export type NotificationPrefs = {
  workout_reminder: boolean;
  new_workout: boolean;
  messages: boolean;
  student_finished: boolean;
  weekly_digest: boolean;
  quiet_hours: boolean;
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

// ---- Avaliação física ----
export type Assessment = {
  id: string;
  student_id: string;
  personal_id: string;
  date: string; // ISO date
  weight: number | null; // kg
  height: number | null; // cm
  body_fat: number | null; // %
  // circunferências (cm)
  neck: number | null;
  shoulder: number | null;
  chest: number | null;
  waist: number | null;
  abdomen: number | null;
  hip: number | null;
  arm: number | null;
  thigh: number | null;
  calf: number | null;
  // dobras cutâneas (mm) — protocolo Jackson & Pollock 7 dobras
  fold_triceps: number | null;
  fold_subscapular: number | null;
  fold_suprailiac: number | null;
  fold_abdominal: number | null;
  fold_chest: number | null;
  fold_midaxillary: number | null;
  fold_thigh: number | null;
  notes: string | null;
  photos: string[]; // URLs assinadas do Supabase Storage
  created_at: string;
};

export const SKINFOLD_FIELDS: { key: keyof Assessment; label: string }[] = [
  { key: "fold_chest", label: "Peitoral" },
  { key: "fold_midaxillary", label: "Axilar média" },
  { key: "fold_triceps", label: "Tríceps" },
  { key: "fold_subscapular", label: "Subescapular" },
  { key: "fold_abdominal", label: "Abdominal" },
  { key: "fold_suprailiac", label: "Suprailíaca" },
  { key: "fold_thigh", label: "Coxa" },
];

// ---- Anamnese / PAR-Q ----
export type Anamnese = {
  student_id: string;
  personal_id: string;
  objective: string | null;
  medical_history: string | null;
  injuries: string | null;
  medications: string | null;
  surgeries: string | null;
  restrictions: string | null;
  parq: boolean[]; // 7 respostas sim/não
  notes: string | null;
  updated_at: string;
};

export const PARQ_QUESTIONS = [
  "Algum médico já disse que você possui algum problema de coração e que só deveria fazer atividade física supervisionado?",
  "Você sente dor no peito quando pratica atividade física?",
  "No último mês, você sentiu dor no peito em repouso?",
  "Você perde o equilíbrio devido a tonturas ou já perdeu a consciência?",
  "Você tem algum problema ósseo ou articular que poderia piorar com a atividade física?",
  "Você toma algum medicamento para pressão arterial ou problema de coração?",
  "Você conhece alguma outra razão pela qual não deveria praticar atividade física?",
] as const;

// ---- Agenda ----
export type Appointment = {
  id: string;
  personal_id: string;
  student_id: string | null;
  title: string;
  datetime: string; // ISO
  duration_min: number;
  status: "agendado" | "realizado" | "faltou";
  notes: string | null;
  created_at: string;
};

// ---- Financeiro (controle de mensalidades, sem processar pagamento) ----
export type Payment = {
  id: string;
  personal_id: string;
  student_id: string;
  description: string;
  amount: number;
  due_date: string; // ISO date
  paid: boolean;
  paid_date: string | null;
  created_at: string;
};
