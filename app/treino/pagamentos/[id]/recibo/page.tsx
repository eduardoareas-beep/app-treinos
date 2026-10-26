import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import PrintButton from "@/components/PrintButton";
import { ChevronLeft } from "@/components/Icons";
import { formatBRL, formatDateBR } from "@/lib/billing";
import type { Payment, Student } from "@/lib/types";

// Recibo simples, imprimível/PDF. Não é nota fiscal.
export default async function ReciboPage({ params }: { params: { id: string } }) {
  const { supabase, user } = await requireAluno();
  const [{ data: payment }, { data: student }, { data: info }] = await Promise.all([
    supabase.from("payments").select("*").eq("id", params.id).maybeSingle(),
    supabase.from("students").select("id, full_name").eq("user_id", user.id).limit(1).maybeSingle(),
    supabase.rpc("my_billing_info"),
  ]);
  const p = payment as Payment | null;
  // O RLS já filtra pelo aluno; a conferência reforça e só emite recibo de cobrança paga.
  if (!p || !p.paid || !student || p.student_id !== (student as Pick<Student, "id">).id) notFound();
  const personal = (info as { personal_name?: string } | null)?.personal_name ?? "Personal";
  const forma = p.provider === "asaas" ? "Pix ou cartão (Asaas)" : "Registrado pelo personal";

  return (
    <div className="space-y-4">
      <div className="no-print flex items-center justify-between">
        <Link href="/treino/pagamentos" className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200">
          <ChevronLeft width={16} height={16} />
          Pagamentos
        </Link>
        <PrintButton />
      </div>
      <article className="rounded-2xl bg-white p-6 text-black">
        <h1 className="text-xl font-bold">Recibo de pagamento</h1>
        <p className="mt-1 text-xs text-neutral-500">Nº {p.id.slice(0, 8).toUpperCase()}</p>
        <dl className="mt-5 space-y-3 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wide text-neutral-500">Recebido por</dt>
            <dd className="font-semibold">{personal}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-neutral-500">Pago por</dt>
            <dd className="font-semibold">{(student as Pick<Student, "full_name">).full_name}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-neutral-500">Referente a</dt>
            <dd>{p.description} · vencimento {formatDateBR(p.due_date)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-neutral-500">Valor</dt>
            <dd className="text-2xl font-bold">{formatBRL(Number(p.amount))}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-neutral-500">Data do pagamento</dt>
            <dd>{p.paid_date ? formatDateBR(p.paid_date.slice(0, 10)) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-neutral-500">Forma</dt>
            <dd>{forma}</dd>
          </div>
        </dl>
        <p className="mt-6 text-xs text-neutral-500">Este documento é um recibo simples e não substitui nota fiscal.</p>
      </article>
    </div>
  );
}
