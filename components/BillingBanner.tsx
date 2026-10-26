import Link from "next/link";

// Faixa no topo do aluno quando há mensalidade em atraso.
export default function BillingBanner({ status }: { status: "atrasado" | "bloqueado" }) {
  const blocked = status === "bloqueado";
  return (
    <div
      role="status"
      className={`mx-auto mt-3 max-w-2xl px-5`}
    >
      <Link
        href="/treino/pagamentos"
        className={`block rounded-xl border px-4 py-3 text-sm ${
          blocked
            ? "border-red-500/40 bg-red-500/10 text-red-300"
            : "border-amber-400/40 bg-amber-400/10 text-amber-300"
        }`}
      >
        <span className="font-semibold">
          {blocked ? "Treino bloqueado por mensalidade em atraso." : "Você tem uma mensalidade em atraso."}
        </span>{" "}
        Toque para ver e pagar.
      </Link>
    </div>
  );
}
