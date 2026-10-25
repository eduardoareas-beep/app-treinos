import Link from "next/link";

// Tela no lugar do treino do dia quando a política de atraso bloqueia a execução.
export default function BillingBlock() {
  return (
    <div className="card space-y-3 p-6 text-center">
      <p className="text-lg font-bold">Treino bloqueado</p>
      <p className="text-sm text-zinc-400">
        Sua mensalidade está em atraso. Assim que o pagamento for confirmado, o treino é liberado.
        Seu histórico e sua evolução continuam disponíveis.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link href="/treino/pagamentos" className="btn-primary">
          Ver e pagar
        </Link>
        <Link href="/treino" className="btn-ghost">
          Voltar
        </Link>
      </div>
    </div>
  );
}
