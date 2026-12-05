import { ITEM_KINDS, type BlockConfig, type ItemKind, type RunZone, type WorkoutItem } from "@/lib/types";

// Blocos com timer na ficha (item 9): Tabata, AMRAP, EMOM, For Time e corrida.

export const KIND_LABEL: Record<ItemKind, string> = {
  strength: "Musculação",
  tabata: "Tabata",
  amrap: "AMRAP",
  emom: "EMOM",
  fortime: "For Time",
  run: "Corrida",
};

export const BLOCK_KINDS = ITEM_KINDS.filter((k) => k !== "strength");

/** Config de um item novo na ficha. */
export const DEFAULT_CONFIG: Record<ItemKind, BlockConfig> = {
  strength: {},
  tabata: { work_s: 20, rest_s: 10, rounds: 8 },
  amrap: { minutes: 12 },
  emom: { minutes: 10, interval_s: 60 },
  fortime: { minutes: 20 },
  run: { run_mode: "intervalado", warmup_min: 10, reps: 6, distance_m: 400, rest_s: 90, zone: 4, cooldown_min: 5 },
};

// Valores que valem quando o campo está vazio na config salva. Só os campos que
// o timer precisa; aquecimento, desaquecimento, zona e distância ficam opcionais.
const FALLBACK: Record<ItemKind, BlockConfig> = {
  strength: {},
  tabata: { work_s: 20, rest_s: 10, rounds: 8 },
  amrap: { minutes: 12 },
  emom: { minutes: 10, interval_s: 60 },
  fortime: { minutes: 20 },
  run: { minutes: 30, reps: 6, work_s: 60, rest_s: 90 },
};

type Resolved<K extends keyof BlockConfig> = BlockConfig & Required<Pick<BlockConfig, K>>;
type Full = Resolved<"work_s" | "rest_s" | "rounds" | "minutes" | "interval_s" | "reps">;

/** Config salva + valores padrão dos campos vazios do tipo. */
export function resolveConfig(kind: ItemKind, config: BlockConfig | null | undefined): Full {
  const out: BlockConfig = { ...FALLBACK[kind] };
  for (const [k, v] of Object.entries(config ?? {})) {
    if (v != null) (out as Record<string, unknown>)[k] = v;
  }
  return out as Full;
}

export const ZONES: Record<RunZone, { label: string; desc: string }> = {
  1: { label: "Z1", desc: "muito leve · 50–60% da FC máx" },
  2: { label: "Z2", desc: "leve, dá para conversar · 60–70%" },
  3: { label: "Z3", desc: "moderado · 70–80%" },
  4: { label: "Z4", desc: "forte · 80–90%" },
  5: { label: "Z5", desc: "máximo · 90–100%" },
};

export function isBlock(item: Pick<WorkoutItem, "kind">) {
  return item.kind !== "strength";
}

/** 75 → "1:15". */
export function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Resumo do que foi prescrito, para a ficha, o PDF e a execução.
export function describeBlock(kind: ItemKind, config: BlockConfig | null | undefined): string {
  const c = resolveConfig(kind, config);
  switch (kind) {
    case "tabata":
      return `${c.rounds} rounds · ${c.work_s}s trabalho / ${c.rest_s}s descanso`;
    case "amrap":
      return `Máximo de rounds em ${c.minutes} min`;
    case "emom":
      return `${c.minutes} min · a cada ${formatClock(c.interval_s)}`;
    case "fortime":
      return `O mais rápido possível · limite de ${c.minutes} min`;
    case "run": {
      const zone = c.zone ? ` · ${ZONES[c.zone].label}` : "";
      if (c.run_mode === "continuo") return `Contínua ${c.minutes} min${zone}`;
      const tiro = c.distance_m ? `${c.distance_m} m` : formatClock(c.work_s);
      const parts = [
        c.warmup_min ? `aquece ${c.warmup_min} min` : null,
        `${c.reps} × ${tiro}${zone}`,
        `descanso ${formatClock(c.rest_s)}`,
        c.cooldown_min ? `desaquece ${c.cooldown_min} min` : null,
      ];
      return parts.filter(Boolean).join(" · ");
    }
    default:
      return "";
  }
}

// Uma fase do timer. seconds = null: fase aberta (o aluno avança, ex.: tiro por distância).
export type Phase = {
  label: string;
  type: "work" | "rest" | "warmup" | "cooldown";
  seconds: number | null;
  round?: number;
  rounds?: number;
};

export function buildPhases(kind: ItemKind, config: BlockConfig | null | undefined): Phase[] {
  const c = resolveConfig(kind, config);
  switch (kind) {
    case "tabata": {
      const rounds = c.rounds;
      return Array.from({ length: rounds }, (_, i) => [
        { label: "Trabalho", type: "work" as const, seconds: c.work_s, round: i + 1, rounds },
        ...(i < rounds - 1
          ? [{ label: "Descanso", type: "rest" as const, seconds: c.rest_s, round: i + 1, rounds }]
          : []),
      ]).flat();
    }
    case "emom": {
      const interval = c.interval_s;
      const rounds = Math.max(1, Math.floor(((c.minutes) * 60) / interval));
      return Array.from({ length: rounds }, (_, i) => ({
        label: interval === 60 ? `Minuto ${i + 1}` : `Intervalo ${i + 1}`,
        type: "work" as const,
        seconds: interval,
        round: i + 1,
        rounds,
      }));
    }
    case "amrap":
      return [{ label: "AMRAP", type: "work", seconds: (c.minutes) * 60 }];
    case "fortime":
      return [{ label: "For Time", type: "work", seconds: (c.minutes) * 60 }];
    case "run": {
      const zone = c.zone ? ` (${ZONES[c.zone].label})` : "";
      if (c.run_mode === "continuo") {
        return [{ label: `Corrida contínua${zone}`, type: "work", seconds: (c.minutes) * 60 }];
      }
      const reps = c.reps;
      const phases: Phase[] = [];
      if (c.warmup_min) phases.push({ label: "Aquecimento", type: "warmup", seconds: c.warmup_min * 60 });
      for (let i = 0; i < reps; i++) {
        phases.push({
          label: c.distance_m ? `Tiro de ${c.distance_m} m${zone}` : `Tiro${zone}`,
          type: "work",
          seconds: c.distance_m ? null : c.work_s,
          round: i + 1,
          rounds: reps,
        });
        if (i < reps - 1) {
          phases.push({ label: "Descanso", type: "rest", seconds: c.rest_s, round: i + 1, rounds: reps });
        }
      }
      if (c.cooldown_min) phases.push({ label: "Desaquecimento", type: "cooldown", seconds: c.cooldown_min * 60 });
      return phases;
    }
    default:
      return [];
  }
}

/** For Time conta o tempo para cima (quanto levou); os outros, para baixo. */
export function countsUp(kind: ItemKind) {
  return kind === "fortime";
}

/** Texto do resultado de um bloco, guardado no treino (ex.: "5 rounds", "12:34"). */
export function blockResult(
  kind: ItemKind,
  config: BlockConfig | null | undefined,
  r: { completedNaturally: boolean; workDone: number; workPhases: number; amrapRounds: number; leftMs: number; splitsMs: number[] },
): string {
  const c = resolveConfig(kind, config);
  const elapsedS = (c.minutes * 60 * 1000 - r.leftMs) / 1000;
  switch (kind) {
    case "tabata":
      return `${r.workDone}/${r.workPhases} rounds`;
    case "emom":
      return `${r.workDone}/${r.workPhases} intervalos`;
    case "amrap":
      return `${r.amrapRounds} rounds`;
    case "fortime":
      return r.completedNaturally ? `limite de ${c.minutes} min atingido` : formatClock(elapsedS);
    case "run": {
      if (c.run_mode === "continuo") {
        return r.completedNaturally ? `${c.minutes} min` : `${formatClock(elapsedS)} de ${c.minutes} min`;
      }
      const tiros = r.splitsMs.length ? ` (${r.splitsMs.map((ms) => formatClock(ms / 1000)).join(", ")})` : "";
      return `${r.workDone}/${r.workPhases} tiros${tiros}`;
    }
    default:
      return "";
  }
}
