import type { SupabaseClient } from "@supabase/supabase-js";
import { hourNow, startOfDay, todayISO } from "@/lib/dates";
import { fetchAll, must } from "@/lib/supabase/query";
import {
  EVENT_MAX_AGE_HOURS,
  SUMIDO_DEFAULT_DAYS,
  appliesTo,
  bestRecord,
  dedupeKey,
  firstName,
  isQuietHour,
  limitReason,
  recordVars,
  renderMessage,
  repliedRecently,
  sumidoDays,
  sumidoSince,
  type Automation,
  type AutomationTrigger,
} from "@/lib/automations";

// Executa as automações: lê a fila de eventos (vinculou, treinou) e, no cron,
// os gatilhos por tempo (aluno sumido). Idempotente: cada envio tem uma
// dedupe_key única em automation_runs, então rodar de novo não reenvia.
// Chamado pelo cron diário (todos) e por /api/push/dispatch (só os alunos de
// quem chamou, logo depois do evento).

type StudentLite = {
  id: string;
  personal_id: string;
  user_id: string | null;
  full_name: string;
  automations_paused: boolean | null;
};

type EventRow = {
  id: string;
  student_id: string;
  kind: "vinculou" | "treinou";
  ref_id: string | null;
  created_at: string;
};

type Candidate = {
  automation: Automation;
  student: StudentLite;
  key: string;
  vars: Record<string, string>;
  eventId?: string;
};

const ORDER: Record<AutomationTrigger, number> = { vinculou: 0, recorde: 1, sem_treinar: 2 };

export type RunResult = { sent: number; ignored: number; errors: number; deferred: number; events: number };

export async function runAutomations(
  admin: SupabaseClient,
  opts: { studentIds?: string[]; timeBased: boolean; now?: Date },
): Promise<RunResult> {
  const now = opts.now ?? new Date();
  const today = todayISO();
  const result: RunResult = { sent: 0, ignored: 0, errors: 0, deferred: 0, events: 0 };
  if (opts.studentIds && opts.studentIds.length === 0) return result;

  // 1. Fila de eventos pendentes
  let eventsQuery = admin
    .from("automation_events")
    .select("id, student_id, kind, ref_id, created_at")
    .is("processed_at", null)
    .order("created_at")
    .limit(1000);
  if (opts.studentIds) eventsQuery = eventsQuery.in("student_id", opts.studentIds);
  const events = ((await must(eventsQuery)) ?? []) as EventRow[];
  if (!opts.timeBased && events.length === 0) return result;
  result.events = events.length;

  // 2. Regras ligadas (de todos os personais no cron; só dos alunos envolvidos na rota)
  const eventStudents = events.length
    ? ((await must(
        admin
          .from("students")
          .select("id, personal_id, user_id, full_name, automations_paused")
          .in("id", Array.from(new Set(events.map((e) => e.student_id)))),
      )) ?? []) as StudentLite[]
    : [];
  let automationsQuery = admin.from("automations").select("*").eq("active", true);
  if (!opts.timeBased) {
    automationsQuery = automationsQuery.in("personal_id", Array.from(new Set(eventStudents.map((s) => s.personal_id))));
  }
  const automations = (opts.timeBased || eventStudents.length ? ((await must(automationsQuery)) ?? []) : []) as Automation[];
  const byPersonal = new Map<string, Automation[]>();
  automations.forEach((a) => byPersonal.set(a.personal_id, [...(byPersonal.get(a.personal_id) ?? []), a]));
  const rulesFor = (s: StudentLite, trigger: AutomationTrigger) =>
    (byPersonal.get(s.personal_id) ?? []).filter((a) => a.trigger === trigger && appliesTo(a, s.id));

  const candidates: Candidate[] = [];
  const studentById = new Map(eventStudents.map((s) => [s.id, s]));
  const fresh = (e: EventRow) => now.getTime() - new Date(e.created_at).getTime() < EVENT_MAX_AGE_HOURS * 3_600_000;

  // 3. Eventos → candidatos
  for (const e of events) {
    const s = studentById.get(e.student_id);
    if (!s || !fresh(e)) continue;
    if (e.kind === "vinculou") {
      for (const a of rulesFor(s, "vinculou")) {
        candidates.push({ automation: a, student: s, key: dedupeKey(a.id, s.id, "vinculou"), vars: {}, eventId: e.id });
      }
    } else if (e.kind === "treinou" && e.ref_id) {
      const rules = rulesFor(s, "recorde");
      if (rules.length === 0) continue;
      const record = await sessionRecord(admin, s.id, e.ref_id);
      if (!record) continue;
      for (const a of rules) {
        candidates.push({
          automation: a,
          student: s,
          key: dedupeKey(a.id, s.id, `sessao:${e.ref_id}`),
          vars: recordVars(record),
          eventId: e.id,
        });
      }
    }
  }

  // 4. Gatilho por tempo: aluno sumido (só no cron)
  const sumidoRules = automations.filter((a) => a.trigger === "sem_treinar");
  if (opts.timeBased && sumidoRules.length) {
    const personalIds = Array.from(new Set(sumidoRules.map((a) => a.personal_id)));
    const students = await fetchAll<StudentLite>((from, to) =>
      admin
        .from("students")
        .select("id, personal_id, user_id, full_name, automations_paused")
        .in("personal_id", personalIds)
        .not("user_id", "is", null)
        .order("id")
        .range(from, to),
    );
    const maxDays = Math.max(...sumidoRules.map((a) => a.params?.days ?? SUMIDO_DEFAULT_DAYS));
    const since = startOfDay(sumidoSince(today, maxDays));
    const logs: { id: string; student_id: string; completed_at: string }[] = [];
    for (let i = 0; i < students.length; i += 200) {
      const ids = students.slice(i, i + 200).map((s) => s.id);
      logs.push(
        ...(await fetchAll<{ id: string; student_id: string; completed_at: string }>((from, to) =>
          admin
            .from("session_logs")
            .select("id, student_id, completed_at")
            .in("student_id", ids)
            .gte("completed_at", since)
            .order("completed_at", { ascending: false })
            .order("id")
            .range(from, to),
        )),
      );
    }
    const lastLog = new Map<string, { id: string; completed_at: string }>();
    for (const l of logs) if (!lastLog.has(l.student_id)) lastLog.set(l.student_id, l);
    for (const s of students) {
      const last = lastLog.get(s.id);
      if (!last) continue;
      for (const a of sumidoRules.filter((r) => r.personal_id === s.personal_id && appliesTo(r, s.id))) {
        const days = sumidoDays(last.completed_at, today, a.params?.days ?? SUMIDO_DEFAULT_DAYS);
        if (days == null) continue;
        candidates.push({
          automation: a,
          student: s,
          // um aviso por "sumiço": só volta a valer depois de um treino novo
          key: dedupeKey(a.id, s.id, `sumido:${last.id}`),
          vars: { dias: String(days) },
        });
      }
    }
  }

  // 5. Contexto para decidir: o que já rodou, preferências, envios recentes, conversas
  const deferredEvents = new Set<string>();
  if (candidates.length) {
    const done = new Set<string>();
    for (let i = 0; i < candidates.length; i += 200) {
      const keys = candidates.slice(i, i + 200).map((c) => c.key);
      const rows = (await must(admin.from("automation_runs").select("dedupe_key").in("dedupe_key", keys))) ?? [];
      rows.forEach((r) => done.add(r.dedupe_key as string));
    }
    const pending = candidates.filter((c) => !done.has(c.key) && c.student.user_id);
    pending.sort((a, b) => ORDER[a.automation.trigger] - ORDER[b.automation.trigger]);

    const studentIds = Array.from(new Set(pending.map((c) => c.student.id)));
    const userIds = Array.from(new Set(pending.map((c) => c.student.user_id!)));
    const personalIds = Array.from(new Set(pending.map((c) => c.student.personal_id)));
    const [prefs, recent, lastMsgs, personals] = await Promise.all([
      userIds.length
        ? must(admin.from("notification_prefs").select("user_id, automations, quiet_hours").in("user_id", userIds))
        : [],
      studentIds.length
        ? must(
            admin
              .from("automation_runs")
              .select("student_id, created_at")
              .eq("status", "enviado")
              .in("student_id", studentIds)
              .gte("created_at", new Date(now.getTime() - 7 * 86_400_000).toISOString()),
          )
        : [],
      userIds.length
        ? must(
            admin
              .from("messages")
              .select("sender_id, created_at")
              .in("sender_id", userIds)
              .gte("created_at", new Date(now.getTime() - 86_400_000).toISOString()),
          )
        : [],
      personalIds.length ? must(admin.from("profiles").select("id, full_name").in("id", personalIds)) : [],
    ]);
    const prefBy = new Map(
      ((prefs ?? []) as { user_id: string; automations: boolean | null; quiet_hours: boolean | null }[]).map((p) => [p.user_id, p]),
    );
    const sentBy = new Map<string, string[]>();
    ((recent ?? []) as { student_id: string; created_at: string }[]).forEach((r) =>
      sentBy.set(r.student_id, [...(sentBy.get(r.student_id) ?? []), r.created_at]),
    );
    const lastMsgBy = new Map<string, string>();
    ((lastMsgs ?? []) as { sender_id: string; created_at: string }[]).forEach((m) => {
      const prev = lastMsgBy.get(m.sender_id);
      if (!prev || m.created_at > prev) lastMsgBy.set(m.sender_id, m.created_at);
    });
    const personalName = new Map(((personals ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
    const quietNow = isQuietHour(hourNow());

    for (const c of pending) {
      const s = c.student;
      const pref = prefBy.get(s.user_id!);
      const vars = { ...c.vars, nome: firstName(s.full_name), personal: firstName(personalName.get(s.personal_id)) };
      const text = renderMessage(c.automation.message, vars);

      let reason: string | null = null;
      if (s.automations_paused) reason = "automações pausadas para o aluno";
      else if (pref?.automations === false) reason = "aluno desligou as mensagens automáticas";
      else if (c.automation.trigger === "sem_treinar" && repliedRecently(lastMsgBy.get(s.user_id!) ?? null, now)) {
        reason = "aluno falou com você nas últimas 24 h";
      }
      if (!reason && quietNow && (pref?.quiet_hours ?? true)) {
        // Horário de silêncio: o evento continua na fila e o cron das 7h envia
        if (c.eventId) deferredEvents.add(c.eventId);
        result.deferred++;
        continue;
      }
      if (!reason) reason = limitReason(sentBy.get(s.id) ?? [], now);

      const base = {
        automation_id: c.automation.id,
        personal_id: s.personal_id,
        student_id: s.id,
        dedupe_key: c.key,
        message: text,
      };
      if (reason) {
        await admin
          .from("automation_runs")
          .upsert({ ...base, status: "ignorado", reason }, { onConflict: "dedupe_key", ignoreDuplicates: true });
        result.ignored++;
        continue;
      }

      // Reserva o envio pela dedupe_key antes de escrever no chat: duas execuções
      // ao mesmo tempo (cron e rota) não mandam duas vezes.
      const { data: claimed, error: claimError } = await admin
        .from("automation_runs")
        .upsert({ ...base, status: "enviado" }, { onConflict: "dedupe_key", ignoreDuplicates: true })
        .select("id");
      if (claimError || !claimed?.length) continue;
      try {
        await sendChat(admin, s, text, c.automation);
        sentBy.set(s.id, [...(sentBy.get(s.id) ?? []), now.toISOString()]);
        result.sent++;
      } catch (e) {
        await admin
          .from("automation_runs")
          .update({ status: "erro", reason: e instanceof Error ? e.message.slice(0, 200) : "erro ao enviar" })
          .eq("id", claimed[0].id);
        result.errors++;
      }
    }
  }

  // 6. Eventos tratados saem da fila (os adiados pelo silêncio ficam)
  const processed = events.filter((e) => !deferredEvents.has(e.id)).map((e) => e.id);
  for (let i = 0; i < processed.length; i += 200) {
    await must(
      admin
        .from("automation_events")
        .update({ processed_at: now.toISOString() })
        .in("id", processed.slice(i, i + 200)),
    );
  }
  return result;
}

/** Recorde de carga da sessão contra o histórico anterior do aluno, nos mesmos exercícios. */
async function sessionRecord(admin: SupabaseClient, studentId: string, sessionId: string) {
  const sessionSets = ((await must(
    admin
      .from("session_sets")
      .select("exercise_id, exercise_name, reps, load_kg, done, performed_at")
      .eq("session_id", sessionId),
  )) ?? []) as { exercise_id: string | null; exercise_name: string; reps: number | null; load_kg: number | string | null; done: boolean; performed_at: string }[];
  const withLoad = sessionSets.filter((s) => s.load_kg != null && s.done);
  if (withLoad.length === 0) return null;
  const before = withLoad[0].performed_at;
  type Prev = { id: string; exercise_id: string | null; exercise_name: string; reps: number | null; load_kg: number | string | null; done: boolean };
  const prevQuery = (column: "exercise_name" | "exercise_id", values: string[]) =>
    values.length
      ? fetchAll<Prev>((from, to) =>
          admin
            .from("session_sets")
            .select("id, exercise_id, exercise_name, reps, load_kg, done")
            .eq("student_id", studentId)
            .neq("session_id", sessionId)
            .lt("performed_at", before)
            .not("load_kg", "is", null)
            .in(column, values)
            .order("id")
            .range(from, to),
        )
      : Promise.resolve([] as Prev[]);
  // Pelo nome e pelo id da biblioteca (exercício renomeado), sem repetir linhas
  const [byName, byId] = await Promise.all([
    prevQuery("exercise_name", Array.from(new Set(withLoad.map((s) => s.exercise_name)))),
    prevQuery("exercise_id", Array.from(new Set(withLoad.map((s) => s.exercise_id).filter((x): x is string => !!x)))),
  ]);
  const previous = Array.from(new Map([...byName, ...byId].map((r) => [r.id, r])).values());
  return bestRecord(withLoad, previous);
}

/** Mensagem no chat direto personal ↔ aluno, em nome do personal, marcada como automática. */
async function sendChat(admin: SupabaseClient, s: StudentLite, body: string, a: Automation) {
  let { data: thread } = await admin.from("threads").select("id").eq("student_id", s.id).maybeSingle();
  if (!thread) {
    await must(
      admin
        .from("threads")
        .upsert({ personal_id: s.personal_id, kind: "direct", student_id: s.id }, { onConflict: "student_id", ignoreDuplicates: true }),
    );
    ({ data: thread } = await admin.from("threads").select("id").eq("student_id", s.id).maybeSingle());
  }
  if (!thread) throw new Error("conversa não encontrada");
  await must(
    admin.from("thread_members").upsert(
      [
        { thread_id: thread.id, user_id: s.personal_id },
        { thread_id: thread.id, user_id: s.user_id },
      ],
      { onConflict: "thread_id,user_id", ignoreDuplicates: true },
    ),
  );
  await must(
    admin.from("messages").insert({
      thread_id: thread.id,
      sender_id: s.personal_id,
      body,
      meta: { automation: { id: a.id, name: a.name } },
    }),
  );
}

/** Eventos já tratados há mais de 30 dias saem da tabela (chamado pelo cron). */
export async function pruneAutomationEvents(admin: SupabaseClient) {
  await admin
    .from("automation_events")
    .delete()
    .lt("processed_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
}
