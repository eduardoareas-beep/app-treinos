import { BILLING_TYPES, CYCLES, LIMITS } from "@/lib/types";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { asaasFetch, AsaasError, onlyDigits, validCpfCnpj } from "@/lib/asaas";
import { loadAsaasAccount, paymentsConfigured, requirePersonalApi } from "@/lib/paymentsServer";
import { mirrorPayment } from "@/lib/asaasSync";
import { nextDueDate, DEFAULT_SUBSCRIPTION_DESCRIPTION } from "@/lib/billing";
import { todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";

const Body = z.object({
  studentId: z.string().uuid(),
  amount: z.number().positive().max(100000),
  dueDay: z.number().int().min(LIMITS.dueDay.min).max(LIMITS.dueDay.max),
  cycle: z.enum(CYCLES).default("MONTHLY"),
  description: z.string().trim().max(120).optional(),
  billingType: z.enum(BILLING_TYPES).default("UNDEFINED"),
  cpf: z.string().optional(),
});

// Cria o cliente no Asaas (se faltar) e a assinatura; grava `subscriptions`.
export async function POST(request: NextRequest) {
  const ctx = await requirePersonalApi();
  if ("error" in ctx) return ctx.error;
  if (!paymentsConfigured()) return NextResponse.json({ error: "Cobrança não configurada no servidor." }, { status: 503 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const b = parsed.data;

  const { data: student } = await ctx.admin
    .from("students")
    .select("id, personal_id, full_name, email, phone, cpf, asaas_customer_id")
    .eq("id", b.studentId)
    .maybeSingle();
  if (!student || student.personal_id !== ctx.user.id) {
    return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });
  }

  const account = await loadAsaasAccount(ctx.admin, ctx.user.id);
  if (!account) return NextResponse.json({ error: "Conecte sua conta do Asaas primeiro." }, { status: 409 });

  // CPF obrigatório só para cobrança (o Asaas exige cpfCnpj para criar o cliente).
  let cpf = student.cpf as string | null;
  if (!cpf && b.cpf) {
    if (!validCpfCnpj(b.cpf)) return NextResponse.json({ error: "CPF/CNPJ inválido.", code: "cpf_invalid" }, { status: 400 });
    cpf = onlyDigits(b.cpf);
    await ctx.admin.from("students").update({ cpf }).eq("id", student.id);
  }
  if (!cpf) return NextResponse.json({ error: "Informe o CPF do aluno para gerar a cobrança.", code: "cpf_required" }, { status: 422 });

  // 1) registra a assinatura no app (o id vira externalReference)
  const description = b.description || DEFAULT_SUBSCRIPTION_DESCRIPTION;
  const { data: sub, error: subError } = await ctx.admin
    .from("subscriptions")
    .insert({
      personal_id: ctx.user.id,
      student_id: student.id,
      description,
      amount: b.amount,
      due_day: b.dueDay,
      cycle: b.cycle,
      billing_type: b.billingType,
      provider: "asaas",
      start_date: todayISO(),
    })
    .select()
    .single();
  if (subError || !sub) return NextResponse.json({ error: "Não foi possível criar a mensalidade." }, { status: 500 });

  try {
    // 2) cliente no Asaas
    let customerId = student.asaas_customer_id as string | null;
    if (!customerId) {
      const customer = await asaasFetch<{ id: string }>(account.env, account.apiKey, "/customers", {
        method: "POST",
        body: {
          name: student.full_name,
          cpfCnpj: cpf,
          ...(student.email ? { email: student.email } : {}),
          ...(student.phone ? { mobilePhone: onlyDigits(student.phone as string) } : {}),
          externalReference: student.id,
          notificationDisabled: false,
        },
      });
      customerId = customer.id;
      await ctx.admin.from("students").update({ asaas_customer_id: customerId }).eq("id", student.id);
    }
    // 3) assinatura
    const created = await asaasFetch<{ id: string }>(account.env, account.apiKey, "/subscriptions", {
      method: "POST",
      body: {
        customer: customerId,
        billingType: b.billingType,
        value: b.amount,
        nextDueDate: nextDueDate(b.dueDay, todayISO()),
        cycle: b.cycle,
        description,
        externalReference: sub.id,
      },
    });
    await ctx.admin.from("subscriptions").update({ provider_subscription_id: created.id }).eq("id", sub.id);

    // 4) espelha a primeira cobrança já (o webhook PAYMENT_CREATED também cobre isso)
    try {
      const list = await asaasFetch<{ data?: Parameters<typeof mirrorPayment>[1][] }>(
        account.env,
        account.apiKey,
        `/subscriptions/${created.id}/payments?limit=5`,
      );
      for (const p of list.data ?? []) await mirrorPayment(ctx.admin, p, "PAYMENT_CREATED", { personalId: ctx.user.id, subscriptionRowId: sub.id, studentId: student.id, description });
    } catch {
      // sem problema: o webhook traz a cobrança
    }
    return NextResponse.json({ id: sub.id, providerSubscriptionId: created.id });
  } catch (e) {
    await ctx.admin.from("subscriptions").delete().eq("id", sub.id);
    const status = e instanceof AsaasError ? (e.status === 401 ? 400 : 502) : 500;
    return NextResponse.json({ error: e instanceof AsaasError ? e.message : "Falha ao criar a assinatura." }, { status });
  }
}
