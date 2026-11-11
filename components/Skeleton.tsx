// Blocos cinzas pulsando: aparecem na hora do toque, enquanto o servidor monta a tela.
export function Bone({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-ink-800 ${className}`} />;
}

export function PageSkeleton({ cards = 4, grid = false }: { cards?: number; grid?: boolean }) {
  return (
    <div role="status" aria-label="Carregando">
      <Bone className="h-7 w-44" />
      <Bone className="mt-2 h-4 w-64 max-w-full" />
      <div className={`mt-6 grid gap-3 ${grid ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
        {Array.from({ length: cards }, (_, i) => (
          <Bone key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
