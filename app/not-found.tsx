import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-ink-950 px-5 text-center">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-300">Erro 404</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Página não encontrada</h1>
        <p className="mt-2 text-sm text-zinc-400">O link pode estar errado ou o item foi removido.</p>
        <Link href="/" className="btn-primary mt-6">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}
