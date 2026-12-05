import Link from "next/link";
import { requireAluno } from "@/lib/auth";
import CopyText from "@/components/CopyText";
import { ChevronLeft } from "@/components/Icons";
import { todayISO } from "@/lib/dates";
import { daysLate, isActive, isPaid } from "@/lib/billing";
import { formatBRL, formatDateBR } from "@/lib/format";
import type { Payment } from "@/lib/types";

export default async function PagamentosPage() {
  const { supabase } = await requireAluno();
  const today = todayISO();
  // O RLS só devolve as cobranças deste aluno.
  const [{ data }, { data: info }] = await Promise.all([
    supabase.from("payments").select("*").order("due_date", { ascending: false }).limit(200),
    supabase.rpc("my_billing_info"),
  ]);
  const payments = ((data ?? []) as Payment[]).filter(isActive);
  const open = payments.filter((p) => !isPaid(p)).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const paid = payments.filter(isPaid);
  const pix = (info as { pix_key_manual?: string | null } | null)?.pix_key_manual ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/treino" className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200">
          <ChevronLeft width={16} height={16} />
          Voltar
        </Link>
        <h1 className="mt-2 text-xl font-bold">Pagamentos</h1>
      </div>

      <section className="space-y-3" aria-label="Em aberto">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Em aberto</h2>
        {open.length === 0 && <p className="card p-5 text-sm text-zinc-400">Nada em aberto. Tudo certo por aqui.</p>}
        {open.map((p) => {
          const late = daysLate(p.due_date, today);
          return (
            <div key={p.id} className="card space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.description}</p>
                  <p className={`text-xs ${late > 0 ? "text-red-400" : "text-zinc-400"}`}>
                    {late > 0
                      ? `Venceu em ${formatDateBR(p.due_date)} · ${late} dia${late === 1 ? "" : "s"} de atraso`
                      : late === 0
                        ? "Vence hoje"
                        : `Vence em ${formatDateBR(p.due_date)}`}
                  </p>
                </div>
                <p className="shrink-0 font-bold">{formatBRL(Number(p.amount))}</p>
              </div>
              {p.invoice_url ? (
                <a href={p.invoice_url} target="_blank" rel="noopener noreferrer" className="btn-primary w-full">
                  Pagar (Pix ou cartão)
                </a>
              ) : pix ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-zinc-400">Pix:</span>
                  <span className="break-all font-medium">{pix}</span>
                  <CopyText text={pix} label="Copiar chave" />
                </div>
              ) : (
                <p className="text-xs text-zinc-500">Combine o pagamento com o seu personal.</p>
              )}
            </div>
          );
        })}
      </section>

      <section className="space-y-3" aria-label="Histórico">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Histórico</h2>
        {paid.length === 0 && <p className="text-sm text-zinc-500">Nenhum pagamento registrado ainda.</p>}
        {paid.map((p) => (
          <div key={p.id} className="card flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{p.description}</p>
              <p className="text-xs text-zinc-400">
                Venc. {formatDateBR(p.due_date)}
                {p.paid_date ? ` · pago em ${formatDateBR(p.paid_date)}` : ""}
              </p>
            </div>
            <p className="shrink-0 text-sm font-bold">{formatBRL(Number(p.amount))}</p>
            <Link href={`/treino/pagamentos/${p.id}/recibo`} className="btn-ghost shrink-0 px-3 py-2 text-xs">
              Recibo
            </Link>
          </div>
        ))}
      </section>
    </div>
  );
}
