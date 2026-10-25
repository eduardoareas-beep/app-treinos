import { Dumbbell } from "@/components/Icons";

// Mapa de cores por grupo muscular (gradiente de fundo da ilustração
// quando não há foto real). Mantém MUSCLE_GROUPS de lib/types.ts como
// referência, mais uma cor neutra default para grupos desconhecidos.
const GROUP_COLORS: Record<string, string> = {
  Peito: "from-rose-500/70 to-rose-900/70",
  Costas: "from-sky-500/70 to-sky-900/70",
  Ombros: "from-amber-500/70 to-amber-900/70",
  "Bíceps": "from-violet-500/70 to-violet-900/70",
  "Tríceps": "from-fuchsia-500/70 to-fuchsia-900/70",
  Pernas: "from-emerald-500/70 to-emerald-900/70",
  "Glúteos": "from-orange-500/70 to-orange-900/70",
  "Abdômen": "from-cyan-500/70 to-cyan-900/70",
  Cardio: "from-red-500/70 to-red-900/70",
  "Corpo inteiro": "from-lime-500/70 to-lime-900/70",
};
const DEFAULT_COLOR = "from-zinc-600/70 to-zinc-900/70";

/**
 * ExerciseThumb — miniatura de exercício.
 *
 * Interface estável (consumida também por app/painel/alunos/[id]/ficha/[workoutId]
 * via components/FichaBuilder, construído por outro agente em paralelo):
 *
 *   imageUrl?: string | null;
 *   muscleGroup?: string | null;
 *   name?: string;
 *   className?: string;   // ex: "h-14 w-14" — tamanho controlado por quem usa
 *   rounded?: string;      // ex: "rounded-xl", default se omitido
 *
 * Se `imageUrl` existir, renderiza a foto real (object-cover). Senão, cai
 * para uma ilustração colorida por grupo muscular com o ícone Dumbbell e o
 * nome do grupo no rodapé.
 */
export default function ExerciseThumb({
  imageUrl,
  muscleGroup,
  name,
  className = "h-14 w-14",
  rounded = "rounded-xl",
}: {
  imageUrl?: string | null;
  muscleGroup?: string | null;
  name?: string;
  className?: string;
  rounded?: string;
}) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumbUrl(imageUrl)}
        alt={name ?? muscleGroup ?? "Exercício"}
        loading="lazy"
        decoding="async"
        className={`${className} ${rounded} shrink-0 border border-ink-700 object-cover`}
      />
    );
  }

  const gradient = (muscleGroup && GROUP_COLORS[muscleGroup]) || DEFAULT_COLOR;

  return (
    <div
      className={`${className} ${rounded} flex shrink-0 flex-col items-center justify-center gap-0.5 border border-ink-700 bg-gradient-to-br ${gradient} px-1 text-center`}
      title={name ?? muscleGroup ?? undefined}
    >
      <Dumbbell width={18} height={18} className="text-white/90" />
      {muscleGroup && (
        <span className="line-clamp-1 text-[9px] font-medium leading-tight text-white/90">
          {muscleGroup}
        </span>
      )}
    </div>
  );
}

// Fotos da biblioteca pública (/exercises/<nome>/<n>.jpg) têm uma miniatura de
// 160 px ao lado (<n>-thumb.jpg, ~6 kB em vez de ~60 kB). Fotos enviadas pelo
// personal (Storage) seguem como estão.
export function thumbUrl(src: string) {
  return src.startsWith("/exercises/") ? src.replace(/\/(\d+)\.jpg$/, "/$1-thumb.jpg") : src;
}
