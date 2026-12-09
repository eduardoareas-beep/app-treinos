import { Bone } from "@/components/Skeleton";

// Esqueleto no formato da tela do aluno (cabeçalho, abas e fichas). Fica no
// grupo (perfil) para não aparecer ao abrir o editor de ficha, que é filho de [id].
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando aluno">
      <Bone className="h-4 w-16" />
      <div className="card mt-4 flex items-center gap-4 p-5">
        <Bone className="h-14 w-14 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1">
          <Bone className="h-6 w-48 max-w-full" />
          <Bone className="mt-2 h-4 w-32" />
        </div>
      </div>
      <div className="mt-6 flex gap-1 rounded-xl border border-ink-700 bg-ink-900 p-1">
        {Array.from({ length: 4 }, (_, i) => (
          <Bone key={i} className="h-9 flex-1" />
        ))}
      </div>
      <div className="mt-4 grid gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Bone key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
