/** Contador vermelho de itens não lidos. */
export default function CountBadge({ count, className = "" }: { count: number; className?: string }) {
  if (count === 0) return null;
  // red-600 + 11px: red-500/branco mede 3.8:1 (mínimo 4.5:1) e 10px fica abaixo do piso de leitura.
  return (
    <span
      className={`grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
