import type { BlockConfig, ItemKind, RunZone, WorkoutItem } from "@/lib/types";

// Blocos com timer na ficha (item 9): Tabata, AMRAP, EMOM, For Time e corrida.

export const KIND_LABEL: Record<ItemKind, string> = {
  strength: "Musculação",
  tabata: "Tabata",
  amrap: "AMRAP",
  emom: "EMOM",
  fortime: "For Time",
  run: "Corrida",
};

export const BLOCK_KINDS: ItemKind[] = ["tabata", "amrap", "emom", "fortime", "run"];

export const DEFAULT_CONFIG: Record<ItemKind, BlockConfig> = {
  strength: {},
  tabata: { work_s: 20, rest_s: 10, rounds: 8 },
  amrap: { minutes: 12 },
  emom: { minutes: 10, interval_s: 60 },
  fortime: { minutes: 20 },
  run: { run_mode: "intervalado", warmup_min: 10, reps: 6, distance_m: 400, rest_s: 90, zone: 4, cooldown_min: 5 },
};

export const ZONES: Record<RunZone, { label: string; desc: string }> = {
  1: { label: "Z1", desc: "muito leve · 50–60% da FC máx" },
  2: { label: "Z2", desc: "leve, dá para conversar · 60–70%" },
  3: { label: "Z3", desc: "moderado · 70–80%" },
  4: { label: "Z4", desc: "forte · 80–90%" },
  5: { label: "Z5", desc: "máximo · 90–100%" },
};

export function isBlock(item: Pick<WorkoutItem, "kind">) {
  return Boolean(item.kind) && item.kind !== "strength";
}

function mmss(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const formatClock = mmss;

// Resumo do que foi prescrito, para a ficha, o PDF e a execução.
export function describeBlock(kind: ItemKind, c: BlockConfig): string {
  switch (kind) {
    case "tabata":
      return `${c.rounds ?? 8} rounds · ${c.work_s ?? 20}s trabalho / ${c.rest_s ?? 10}s descanso`;
    case "amrap":
      return `Máximo de rounds em ${c.minutes ?? 12} min`;
    case "emom":
      return `${c.minutes ?? 10} min · a cada ${mmss(c.interval_s ?? 60)}`;
    case "fortime":
      return `O mais rápido possível · limite de ${c.minutes ?? 20} min`;
    case "run": {
      const zone = c.zone ? ` · ${ZONES[c.zone].label}` : "";
      if (c.run_mode === "continuo") return `Contínua ${c.minutes ?? 30} min${zone}`;
      const tiro = c.distance_m ? `${c.distance_m} m` : mmss(c.work_s ?? 60);
      const parts = [
        c.warmup_min ? `aquece ${c.warmup_min} min` : null,
        `${c.reps ?? 6} × ${tiro}${zone}`,
        `descanso ${mmss(c.rest_s ?? 90)}`,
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

export function buildPhases(kind: ItemKind, c: BlockConfig): Phase[] {
  switch (kind) {
    case "tabata": {
      const rounds = c.rounds ?? 8;
      return Array.from({ length: rounds }, (_, i) => [
        { label: "Trabalho", type: "work" as const, seconds: c.work_s ?? 20, round: i + 1, rounds },
        ...(i < rounds - 1
          ? [{ label: "Descanso", type: "rest" as const, seconds: c.rest_s ?? 10, round: i + 1, rounds }]
          : []),
      ]).flat();
    }
    case "emom": {
      const interval = c.interval_s ?? 60;
      const rounds = Math.max(1, Math.floor(((c.minutes ?? 10) * 60) / interval));
      return Array.from({ length: rounds }, (_, i) => ({
        label: interval === 60 ? `Minuto ${i + 1}` : `Intervalo ${i + 1}`,
        type: "work" as const,
        seconds: interval,
        round: i + 1,
        rounds,
      }));
    }
    case "amrap":
      return [{ label: "AMRAP", type: "work", seconds: (c.minutes ?? 12) * 60 }];
    case "fortime":
      return [{ label: "For Time", type: "work", seconds: (c.minutes ?? 20) * 60 }];
    case "run": {
      const zone = c.zone ? ` (${ZONES[c.zone].label})` : "";
      if (c.run_mode === "continuo") {
        return [{ label: `Corrida contínua${zone}`, type: "work", seconds: (c.minutes ?? 30) * 60 }];
      }
      const reps = c.reps ?? 6;
      const phases: Phase[] = [];
      if (c.warmup_min) phases.push({ label: "Aquecimento", type: "warmup", seconds: c.warmup_min * 60 });
      for (let i = 0; i < reps; i++) {
        phases.push({
          label: c.distance_m ? `Tiro de ${c.distance_m} m${zone}` : `Tiro${zone}`,
          type: "work",
          seconds: c.distance_m ? null : c.work_s ?? 60,
          round: i + 1,
          rounds: reps,
        });
        if (i < reps - 1) {
          phases.push({ label: "Descanso", type: "rest", seconds: c.rest_s ?? 90, round: i + 1, rounds: reps });
        }
      }
      if (c.cooldown_min) phases.push({ label: "Desaquecimento", type: "cooldown", seconds: c.cooldown_min * 60 });
      return phases;
    }
    default:
      return [];
  }
}
