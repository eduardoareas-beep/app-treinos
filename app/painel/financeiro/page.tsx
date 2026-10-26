import { requirePersonal } from "@/lib/auth";
import type { BillingSettings, Payment, Subscription } from "@/lib/types";
import FinanceiroClient, { type FinStudent } from "@/components/FinanceiroClient";

export default async function FinanceiroPage() {
  const { supabase, user } = await requirePersonal();

  const [{ data: payments }, { data: students }, { data: subs }, { data: settings }, { data: account }] = await Promise.all([
    supabase
      .from("payments")
      .select("*")
      .eq("personal_id", user.id)
      .order("due_date", { ascending: false }),
    supabase
      .from("students")
      .select("id, full_name, phone, billing_waived_until, cpf")
      .eq("personal_id", user.id)
      .order("full_name"),
    supabase.from("subscriptions").select("*").eq("personal_id", user.id).eq("status", "active"),
    supabase.from("billing_settings").select("*").eq("personal_id", user.id).maybeSingle(),
    supabase.from("my_payment_account").select("environment").maybeSingle(),
  ]);

  // O CPF fica no servidor: a tela só precisa saber se já existe
  const finStudents = ((students ?? []) as (FinStudent & { cpf: string | null })[]).map(({ cpf, ...s }) => ({
    ...s,
    has_cpf: !!cpf,
  }));

  return (
    <FinanceiroClient
      personalId={user.id}
      initialPayments={(payments ?? []) as Payment[]}
      students={finStudents}
      asaasConnected={!!account}
      initialSubscriptions={(subs ?? []) as Subscription[]}
      settings={(settings ?? null) as BillingSettings | null}
    />
  );
}
