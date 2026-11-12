"use client";

import { useEffect } from "react";
import Link from "next/link";

/** Tela de erro das áreas logadas: tentar de novo sem perder a navegação. */
export default function ErrorScreen({
  error,
  reset,
  homeHref,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref: string;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <p className="text-lg font-bold">Algo deu errado</p>
      <p className="mt-2 text-sm text-zinc-400">
        Não foi possível carregar esta tela. Confira sua internet e tente de novo.
      </p>
      {error.digest && <p className="mt-2 text-xs text-zinc-500">Código: {error.digest}</p>}
      <div className="mt-5 flex justify-center gap-2">
        <button type="button" onClick={reset} className="btn-primary">
          Tentar de novo
        </button>
        <Link href={homeHref} className="btn-ghost">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}
