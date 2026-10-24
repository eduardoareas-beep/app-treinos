import type { Assessment, Sex, SkinfoldProtocol } from "@/lib/types";

type FoldKey = keyof Pick<
  Assessment,
  | "fold_chest"
  | "fold_midaxillary"
  | "fold_triceps"
  | "fold_subscapular"
  | "fold_abdominal"
  | "fold_suprailiac"
  | "fold_thigh"
  | "fold_calf"
>;

// Densidade corporal por protocolo; S = soma das dobras (mm), age = anos.
// Coeficientes conferidos no material de composição corporal da USP (Guedes e
// Petroski) e em Jackson & Pollock (1978, 1980).
type Protocol = {
  label: string;
  hint: string;
  folds: Record<Sex, FoldKey[]>;
  density: (sum: number, age: number, sex: Sex) => number;
};

export const PROTOCOLS: Record<SkinfoldProtocol, Protocol> = {
  pollock7: {
    label: "Jackson & Pollock — 7 dobras",
    hint: "Adultos em geral.",
    folds: {
      M: ["fold_chest", "fold_midaxillary", "fold_triceps", "fold_subscapular", "fold_abdominal", "fold_suprailiac", "fold_thigh"],
      F: ["fold_chest", "fold_midaxillary", "fold_triceps", "fold_subscapular", "fold_abdominal", "fold_suprailiac", "fold_thigh"],
    },
    density: (s, age, sex) =>
      sex === "M"
        ? 1.112 - 0.00043499 * s + 0.00000055 * s * s - 0.00028826 * age
        : 1.097 - 0.00046971 * s + 0.00000056 * s * s - 0.00012828 * age,
  },
  pollock3: {
    label: "Jackson & Pollock — 3 dobras",
    hint: "Mais rápido; adultos em geral.",
    folds: {
      M: ["fold_chest", "fold_abdominal", "fold_thigh"],
      F: ["fold_triceps", "fold_suprailiac", "fold_thigh"],
    },
    density: (s, age, sex) =>
      sex === "M"
        ? 1.10938 - 0.0008267 * s + 0.0000016 * s * s - 0.0002574 * age
        : 1.0994921 - 0.0009929 * s + 0.0000023 * s * s - 0.0001392 * age,
  },
  guedes: {
    label: "Guedes — 3 dobras",
    hint: "Validado em universitários brasileiros de 17 a 30 anos.",
    folds: {
      M: ["fold_triceps", "fold_suprailiac", "fold_abdominal"],
      F: ["fold_thigh", "fold_suprailiac", "fold_subscapular"],
    },
    density: (s, _age, sex) =>
      sex === "M" ? 1.1714 - 0.0671 * Math.log10(s) : 1.1665 - 0.0706 * Math.log10(s),
  },
  petroski: {
    label: "Petroski — 4 dobras",
    hint: "Validado em adultos do sul do Brasil (homens 18–61, mulheres 18–51 anos).",
    folds: {
      M: ["fold_subscapular", "fold_triceps", "fold_suprailiac", "fold_calf"],
      F: ["fold_midaxillary", "fold_suprailiac", "fold_thigh", "fold_calf"],
    },
    density: (s, age, sex) =>
      sex === "M"
        ? 1.10726863 - 0.00081201 * s + 0.00000212 * s * s - 0.00041761 * age
        : 1.1954713 - 0.07513507 * Math.log10(s) - 0.00041072 * age,
  },
};

export const PROTOCOL_KEYS = Object.keys(PROTOCOLS) as SkinfoldProtocol[];

// Fórmula de Siri: % de gordura a partir da densidade.
function siri(density: number): number {
  return Math.round((495 / density - 450) * 10) / 10;
}

// % de gordura pelo protocolo; null se faltar alguma dobra do protocolo.
export function estimateBodyFat(
  protocol: SkinfoldProtocol,
  folds: Partial<Record<FoldKey, number | null>>,
  sex: Sex,
  age: number,
): number | null {
  const keys = PROTOCOLS[protocol].folds[sex];
  const values = keys.map((k) => folds[k]);
  if (values.some((v) => v == null || !(v > 0))) return null;
  const sum = (values as number[]).reduce((a, b) => a + b, 0);
  return siri(PROTOCOLS[protocol].density(sum, age, sex));
}

export function ageFromBirthDate(birthDate: string, atDate: string): number {
  const b = new Date(birthDate + "T00:00:00");
  const a = new Date(atDate + "T00:00:00");
  let age = a.getFullYear() - b.getFullYear();
  const m = a.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && a.getDate() < b.getDate())) age--;
  return age;
}

// Teste de Cooper (12 minutos): VO2máx em ml/kg/min a partir da distância em metros.
export function cooperVo2(distanceM: number): number {
  return Math.round(((distanceM - 504.9) / 44.73) * 10) / 10;
}
