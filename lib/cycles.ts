import { addDays } from "@/lib/dates";

// Planejador de ciclo (docs/specs-progressao-offline-saude.md, 2b): fases
// encadeadas a partir da ficha atual, com séries/reps/descanso de cada preset.

export type PresetId = "adaptacao" | "hipertrofia" | "forca" | "deload";

export type Preset = {
  label: string;
  weeks: number;
  sets: string | null; // null: mantém o da ficha
  reps: string | null;
  rest_seconds: number | null;
  sets_factor?: number; // deload: fração das séries da fase anterior
  note?: string;
  hint: string;
};

export const PRESETS: Record<PresetId, Preset> = {
  adaptacao: { label: "Adaptação", weeks: 4, sets: "2-3", reps: "12-15", rest_seconds: 60, hint: "Técnica, cargas leves" },
  hipertrofia: { label: "Hipertrofia", weeks: 6, sets: "3-4", reps: "8-12", rest_seconds: 90, hint: "Volume moderado a alto" },
  forca: { label: "Força", weeks: 4, sets: "4-5", reps: "4-6", rest_seconds: 150, hint: "Cargas altas, descanso longo" },
  deload: {
    label: "Deload",
    weeks: 1,
    sets: null,
    reps: null,
    rest_seconds: null,
    sets_factor: 0.6,
    note: "Deload: carga −10%",
    hint: "Séries −40%, mesmas reps",
  },
};

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

export type PhaseInput = {
  preset: PresetId;
  weeks: number;
  sets: string | null;
  reps: string | null;
  rest_seconds: number | null;
};

export type PlannedPhase = PhaseInput & {
  name: string;
  start_date: string;
  end_date: string;
  sets_factor?: number;
  base_sets?: string | null; // deload: séries da fase anterior
  note?: string;
};

export function phaseFromPreset(preset: PresetId): PhaseInput {
  const p = PRESETS[preset];
  return { preset, weeks: p.weeks, sets: p.sets, reps: p.reps, rest_seconds: p.rest_seconds };
}

// Encadeia as datas: cada fase começa no dia seguinte ao fim da anterior.
export function planCycle(baseName: string, startDate: string, phases: PhaseInput[]): PlannedPhase[] {
  let start = startDate;
  let previousSets: string | null = null;
  return phases.map((ph, i) => {
    const preset = PRESETS[ph.preset];
    const weeks = Math.max(1, Math.round(ph.weeks));
    const end = addDays(start, weeks * 7 - 1);
    const out: PlannedPhase = {
      ...ph,
      weeks,
      name: `${preset.label} (fase ${i + 1}) — ${baseName}`,
      start_date: start,
      end_date: end,
    };
    if (preset.sets_factor) {
      out.sets_factor = preset.sets_factor;
      out.base_sets = previousSets;
      out.note = preset.note;
    } else {
      previousSets = ph.sets ?? previousSets;
    }
    start = addDays(end, 1);
    return out;
  });
}
