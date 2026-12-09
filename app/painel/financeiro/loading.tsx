import { Bone } from "@/components/Skeleton";

// Esqueleto no formato do financeiro: título, seletor de mês, 4 indicadores e a lista.
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando financeiro">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Bone className="h-7 w-36" />
          <Bone className="mt-2 h-4 w-56 max-w-full" />
        </div>
        <Bone className="h-10 w-40" />
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Bone className="h-9 w-10" />
        <Bone className="h-5 w-32" />
        <Bone className="h-9 w-10" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card p-4">
            <Bone className="h-3 w-20" />
            <Bone className="mt-2 h-6 w-24" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Bone key={i} className="h-16 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
