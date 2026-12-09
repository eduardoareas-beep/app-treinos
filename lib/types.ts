// Vocabulário do domínio: os valores aceitos pelos CHECKs do supabase/schema.sql.
// Os tipos derivam daqui e os schemas zod usam os mesmos arrays; vocabulary.test.ts
// confere cada lista contra o schema.sql.

export const ROLES = ["personal", "aluno"] as const;
export type Role = (typeof ROLES)[number];

export const SEXES = ["M", "F"] as const;
export type Sex = (typeof SEXES)[number];

export const SCHEDULE_MODES = ["none", "weekly", "rotation"] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

/** Tipo do item da ficha: musculação (séries) ou um bloco com timer. */
export const ITEM_KINDS = ["strength", "tabata", "amrap", "emom", "fortime", "run"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const SWAP_REASONS = ["ocupado", "sem_equipamento", "desconforto"] as const;
export type SwapReason = (typeof SWAP_REASONS)[number];

/** Nível de treino: do catálogo de exercícios e do pedido de ficha à IA. */
export const LEVELS = ["iniciante", "intermediario", "avancado"] as const;
export type Level = (typeof LEVELS)[number];

export const MECHANICS = ["composto", "isolado"] as const;
export type Mechanic = (typeof MECHANICS)[number];

export const AI_FEATURES = ["generate_workout", "import_workout", "substitute_exercise"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const APPOINTMENT_STATUSES = ["agendado", "realizado", "faltou"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const PAYMENT_PROVIDERS = ["manual", "asaas"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = ["pending", "confirmed", "received", "overdue", "refunded", "canceled"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const CYCLES = ["MONTHLY", "QUARTERLY", "SEMIANNUALLY"] as const;
export type Cycle = (typeof CYCLES)[number];

export const SUBSCRIPTION_STATUSES = ["active", "canceled"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const BILLING_TYPES = ["UNDEFINED", "PIX", "CREDIT_CARD"] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const BILLING_POLICIES = ["avisar", "bloquear"] as const;
export type BillingPolicy = (typeof BILLING_POLICIES)[number];

export const ASAAS_ENVIRONMENTS = ["sandbox", "production"] as const;
export type AsaasEnvironment = (typeof ASAAS_ENVIRONMENTS)[number];

export const CHECKIN_RESPONSE_STATUSES = ["rascunho", "enviado", "respondido"] as const;
export type CheckinResponseStatus = (typeof CHECKIN_RESPONSE_STATUSES)[number];

/** Limites que o banco impõe (CHECKs e storage); a UI e as rotas validam com os mesmos. */
export const LIMITS = {
  dueDay: { min: 1, max: 28 },
  blockAfterDays: { min: 3, max: 30 },
  workoutWeeks: { min: 1, max: 52 },
  weeklyTarget: { min: 1, max: 7 },
  rpe: { min: 1, max: 10 },
  reportReason: { min: 3, max: 500 },
  messageMaxChars: 4000,
  exerciseVideoMaxBytes: 3 * 1024 * 1024,
} as const;

export const MONTHLY_REPORT_STATUSES = ["rascunho", "liberado"] as const;
export type MonthlyReportStatus = (typeof MONTHLY_REPORT_STATUSES)[number];

export type Profile = {
  id: string;
  role: Role;
  full_name: string | null;
  onboarding_dismissed_at?: string | null; // checklist do painel dispensado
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
  sex: Sex | null; // usado no cálculo de % gordura por dobras cutâneas
  birth_date: string | null; // ISO date — idem
  weekly_target: number | null; // meta de treinos por semana (adesão)
  automations_paused?: boolean; // personal pausou as mensagens automáticas para este aluno
  last_seen_at?: string | null; // último acesso do aluno ao app (risco de churn)
  cpf?: string | null; // exigido pelo Asaas para cobrar
  asaas_customer_id?: string | null;
  billing_waived_until?: string | null; // cortesia: não cobra nem bloqueia até esta data
  import_batch?: string | null; // lote da importação em massa (desfazer)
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
  catalog_id?: string | null; // personalização de um item de exercise_catalog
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
  catalog_id?: string | null; // exercício do catálogo global usado sem copiar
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
  kind: ItemKind;
  config: BlockConfig;
  progression: { type: "double" | "linear" | "none"; step_kg?: number };
  created_at: string;
};

export type RunZone = 1 | 2 | 3 | 4 | 5;

// Configuração dos blocos (jsonb). Só os campos do tipo do item são usados.
export type BlockConfig = {
  // tabata
  work_s?: number;
  rest_s?: number;
  rounds?: number;
  // amrap / emom / fortime / corrida contínua
  minutes?: number;
  // emom
  interval_s?: number;
  // corrida
  run_mode?: "continuo" | "intervalado";
  zone?: RunZone;
  warmup_min?: number;
  cooldown_min?: number;
  reps?: number; // tiros
  distance_m?: number; // por tiro (se não usar tempo)
  // work_s (tempo por tiro) e rest_s (descanso entre tiros) reaproveitam os campos do tabata
};

export type SessionDetailItem = {
  item_id: string;
  name: string;
  sets_done: number;
  sets_total: number;
  load: string | null;
  // Blocos com timer: resultado em texto (ex.: "5 rounds", "12:34", "6/6 tiros")
  kind?: ItemKind;
  result?: string | null;
  // Sugestão de carga: o que foi sugerido e a maior carga feita (kg)
  suggested_kg?: number | null;
  done_kg?: number | null;
  // Troca feita pelo aluno neste treino (docs/specs-troca-exercicio.md): name é o
  // exercício feito; swapped_from, o que estava na ficha.
  swapped_from?: string | null;
  swap_reason?: SwapReason | null;
  swap_source?: "ia" | "lista" | null;
};

export type SessionLog = {
  id: string;
  student_id: string;
  day_id: string | null;
  completed_at: string;
  scheduled_date: string | null; // dia planejado que este treino cumpriu
  started_at: string | null;
  detail: SessionDetailItem[] | null;
  rpe?: number | null; // esforço percebido 1–10 (Borg CR10), dado pelo aluno no fim
  client_id?: string | null; // id gerado no aparelho: reenvio offline não duplica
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
  meta: { session?: SessionMeta; automation?: { id: string; name: string } } | null;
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
  tag?: string | null;
  dedupe_key?: string | null;
  read_at: string | null;
  pushed_at?: string | null;
  created_at: string;
};

export type NotificationPrefs = {
  workout_reminder: boolean;
  new_workout: boolean;
  messages: boolean;
  student_finished: boolean;
  weekly_digest: boolean;
  quiet_hours: boolean;
  billing: boolean;
  automations: boolean;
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
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

// Regiões do corpo (equilíbrio de treino, passo de carga, trocas parecidas)
export const UPPER_BODY_GROUPS: readonly MuscleGroup[] = ["Peito", "Costas", "Ombros", "Bíceps", "Tríceps"];
export const LOWER_BODY_GROUPS: readonly MuscleGroup[] = ["Pernas", "Glúteos"];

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
  fold_calf: number | null; // panturrilha medial (Petroski)
  protocol: SkinfoldProtocol | null;
  // bioimpedância
  bio_fat_pct: number | null;
  bio_muscle_kg: number | null;
  bio_water_pct: number | null;
  bio_visceral: number | null;
  bio_bmr: number | null;
  bio_metabolic_age: number | null;
  // VO2máx (ml/kg/min)
  vo2max: number | null;
  vo2_method: "cooper" | "manual" | null;
  cooper_distance_m: number | null;
  // avaliação postural
  posture: Partial<Record<PostureKey, PostureGrade>>;
  posture_notes: string | null;
  notes: string | null;
  photos: string[]; // URLs assinadas do Supabase Storage
  created_at: string;
};

export type SkinfoldProtocol = "pollock7" | "pollock3" | "guedes" | "petroski";

export type PostureGrade = "leve" | "moderado" | "acentuado";

export type PostureKey =
  | "cabeca_anteriorizada"
  | "ombros_protusos"
  | "desnivel_ombros"
  | "hipercifose"
  | "hiperlordose"
  | "retificacao_lombar"
  | "escoliose"
  | "desnivel_pelvico"
  | "joelho_valgo"
  | "joelho_varo"
  | "joelho_hiperextensao"
  | "pe_plano"
  | "pe_cavo";

export const SKINFOLD_FIELDS: { key: keyof Assessment; label: string }[] = [
  { key: "fold_chest", label: "Peitoral" },
  { key: "fold_midaxillary", label: "Axilar média" },
  { key: "fold_triceps", label: "Tríceps" },
  { key: "fold_subscapular", label: "Subescapular" },
  { key: "fold_abdominal", label: "Abdominal" },
  { key: "fold_suprailiac", label: "Suprailíaca" },
  { key: "fold_thigh", label: "Coxa" },
  { key: "fold_calf", label: "Panturrilha medial" },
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
  status: AppointmentStatus;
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
  paid: boolean; // gerado do status no banco: só leitura (use isPaid)
  paid_date: string | null;
  created_at: string;
  subscription_id?: string | null;
  provider: PaymentProvider;
  provider_payment_id?: string | null;
  invoice_url?: string | null;
  status: PaymentStatus;
  net_amount?: number | null;
};

export type Subscription = {
  id: string;
  personal_id: string;
  student_id: string;
  description: string;
  amount: number;
  due_day: number;
  cycle: Cycle;
  start_date: string;
  status: SubscriptionStatus;
  provider: PaymentProvider;
  billing_type: BillingType;
  provider_subscription_id: string | null;
  created_at: string;
};

export type BillingSettings = {
  personal_id: string;
  policy: BillingPolicy;
  block_after_days: number;
  reminders: Partial<Record<"d_minus_3" | "d0" | "d_plus_1" | "d_plus_3" | "d_plus_7", boolean>>;
  reminder_texts: Partial<Record<"d_minus_3" | "d0" | "d_plus_1" | "d_plus_3" | "d_plus_7", { title?: string; body?: string }>>;
  pix_key_manual: string | null;
};

// ---------- Check-in semanal e devolutiva mensal ----------
export type CheckinQuestionType = "numero" | "escala" | "sim_nao" | "texto" | "foto";

export type CheckinQuestion = {
  id: string;
  type: CheckinQuestionType;
  label: string;
  required: boolean;
};

export type CheckinForm = {
  id: string;
  personal_id: string;
  name: string;
  questions: CheckinQuestion[];
  created_at: string;
};

export type CheckinAssignment = {
  id: string;
  form_id: string;
  personal_id: string;
  student_id: string;
  weekday: number; // 0 (domingo) a 6 (sábado)
  remind_at: string; // HH:MM
  active: boolean;
  created_at: string;
};

export type CheckinAnswerValue = string | number | boolean | null;

export type CheckinResponse = {
  id: string;
  student_id: string;
  personal_id: string;
  form_id: string | null;
  week_start: string; // ISO date, sempre domingo
  answers: Record<string, CheckinAnswerValue>;
  photos: string[];
  status: CheckinResponseStatus;
  coach_reply: string | null;
  replied_at: string | null;
  submitted_at: string | null;
  created_at: string;
};

export type MonthlyReportMetrics = {
  workouts_done: number;
  workouts_planned: number;
  adherence_pct: number;
  loads_up: { exercise_name: string; before_kg: number; after_kg: number }[];
  new_records: number;
  weight_change_kg: number | null;
  checkins_responded: number;
  checkins_total: number;
  first_photo: string | null;
  last_photo: string | null;
};

export type MonthlyReport = {
  id: string;
  student_id: string;
  personal_id: string;
  month: string; // ISO date, primeiro dia do mês
  metrics: MonthlyReportMetrics;
  coach_note: string | null;
  status: MonthlyReportStatus;
  released_at: string | null;
  created_at: string;
};
