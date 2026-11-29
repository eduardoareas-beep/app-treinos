import { Dumbbell } from "@/components/Icons";

// Mapa de cores por grupo muscular (tom sólido de fundo da ilustração quando
// não há foto real — um tom por grupo, sem degradê). Mantém MUSCLE_GROUPS de
// lib/types.ts como referência, mais uma cor neutra default para grupos
// desconhecidos.
const GROUP_COLORS: Record<string, string> = {
  Peito: "bg-rose-800/70",
  Costas: "bg-sky-800/70",
  Ombros: "bg-amber-800/70",
  "Bíceps": "bg-violet-800/70",
  "Tríceps": "bg-fuchsia-800/70",
  Pernas: "bg-emerald-800/70",
  "Glúteos": "bg-orange-800/70",
  "Abdômen": "bg-cyan-800/70",
  Cardio: "bg-red-800/70",
  "Corpo inteiro": "bg-lime-800/70",
};
const DEFAULT_COLOR = "bg-zinc-700/70";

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

  const tone = (muscleGroup && GROUP_COLORS[muscleGroup]) || DEFAULT_COLOR;

  return (
    <div
      className={`${className} ${rounded} flex shrink-0 flex-col items-center justify-center gap-0.5 border border-ink-700 ${tone} px-1 text-center`}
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
