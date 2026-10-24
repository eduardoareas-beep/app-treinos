import type { Assessment, PostureGrade, PostureKey } from "@/lib/types";
import { SKINFOLD_FIELDS } from "@/lib/types";
import { PROTOCOLS } from "@/lib/bodyfat";

// Definições compartilhadas entre a aba Avaliações (personal) e a tela
// "Minhas avaliações" (aluno).

export const CIRCUMFERENCE_FIELDS: { key: keyof Assessment; label: string }[] = [
  { key: "neck", label: "Pescoço" },
  { key: "shoulder", label: "Ombro" },
  { key: "chest", label: "Peito" },
  { key: "waist", label: "Cintura" },
  { key: "abdomen", label: "Abdômen" },
  { key: "hip", label: "Quadril" },
  { key: "arm", label: "Braço" },
  { key: "thigh", label: "Coxa" },
  { key: "calf", label: "Panturrilha" },
];

export const BIO_FIELDS: { key: keyof Assessment; label: string; unit: string; integer?: boolean }[] = [
  { key: "bio_fat_pct", label: "% de gordura", unit: "%" },
  { key: "bio_muscle_kg", label: "Massa muscular", unit: "kg" },
  { key: "bio_water_pct", label: "Água corporal", unit: "%" },
  { key: "bio_visceral", label: "Gordura visceral", unit: "nível" },
  { key: "bio_bmr", label: "Taxa metabólica basal", unit: "kcal", integer: true },
  { key: "bio_metabolic_age", label: "Idade metabólica", unit: "anos", integer: true },
];

export const POSTURE_ITEMS: { key: PostureKey; label: string }[] = [
  { key: "cabeca_anteriorizada", label: "Anteriorização da cabeça" },
  { key: "ombros_protusos", label: "Ombros protusos" },
  { key: "desnivel_ombros", label: "Desnível de ombros" },
  { key: "hipercifose", label: "Hipercifose torácica" },
  { key: "hiperlordose", label: "Hiperlordose lombar" },
  { key: "retificacao_lombar", label: "Retificação lombar" },
  { key: "escoliose", label: "Escoliose" },
  { key: "desnivel_pelvico", label: "Desnível pélvico" },
  { key: "joelho_valgo", label: "Joelho valgo" },
  { key: "joelho_varo", label: "Joelho varo" },
  { key: "joelho_hiperextensao", label: "Hiperextensão de joelho" },
  { key: "pe_plano", label: "Pé plano" },
  { key: "pe_cavo", label: "Pé cavo" },
];

export const POSTURE_GRADES: PostureGrade[] = ["leve", "moderado", "acentuado"];

export function formatDateBR(iso: string) {
  return iso.split("-").reverse().join("/");
}

function formatShortDate(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function fmtNum(n: number) {
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

// Soma das dobras preenchidas (null se nenhuma).
export function foldSum(a: Assessment): number | null {
  const vals = SKINFOLD_FIELDS.map((f) => a[f.key] as number | null);
  return vals.some((v) => v != null) ? vals.reduce((s: number, v) => s + (v ?? 0), 0) : null;
}

export function protocolLabel(a: Assessment) {
  return a.protocol ? PROTOCOLS[a.protocol].label : null;
}

export function bmi(a: Assessment | null) {
  return a?.weight && a?.height ? a.weight / Math.pow(a.height / 100, 2) : null;
}

export type ChartSpec = { title: string; unit: string; color?: string; data: { label: string; value: number }[] };

// Séries para os gráficos; só entram as que têm algum dado.
export function assessmentCharts(sorted: Assessment[]): ChartSpec[] {
  const series = (pick: (a: Assessment) => number | null) =>
    sorted
      .map((a) => ({ label: formatShortDate(a.date), value: pick(a) }))
      .filter((p): p is { label: string; value: number } => p.value != null);

  const all: ChartSpec[] = [
    { title: "Peso (kg)", unit: "kg", data: series((a) => a.weight) },
    { title: "% de gordura", unit: "%", color: "#f59e0b", data: series((a) => a.body_fat) },
    { title: "Cintura (cm)", unit: "cm", color: "#38bdf8", data: series((a) => a.waist) },
    { title: "Massa muscular (kg)", unit: "kg", color: "#a78bfa", data: series((a) => a.bio_muscle_kg) },
    { title: "VO2máx (ml/kg/min)", unit: "", color: "#34d399", data: series((a) => a.vo2max) },
    { title: "Soma das dobras (mm)", unit: "mm", color: "#f472b6", data: series(foldSum) },
  ];
  // Peso e % de gordura aparecem sempre (mesmo vazios); os demais só com dados.
  return all.filter((c, i) => i < 2 || c.data.length > 0);
}
