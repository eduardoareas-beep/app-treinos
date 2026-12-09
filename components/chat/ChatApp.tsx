"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";
import { ChevronLeft, Close, ImageIcon, Plus, Send, Trash, Users } from "@/components/Icons";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { LIMITS, type Message, type Role, type ThreadSummary } from "@/lib/types";
import { BUCKETS, storagePath, uploadAndSign } from "@/lib/supabase/storage";
import { formatDateBR, formatTime } from "@/lib/format";
import { localDateOf, todayISO } from "@/lib/dates";
import { CHAT_READ_EVENT } from "@/components/UnreadBadge";

export type LinkedStudent = { id: string; full_name: string; user_id: string | null };

const MAX_IMAGE = 5 * 1024 * 1024;

function timeLabel(iso: string) {
  return localDateOf(iso) === todayISO() ? formatTime(iso) : formatDateBR(iso).slice(0, 5);
}

/** Chat personal ↔ aluno + grupos. Mesma tela nas duas áreas. */
export default function ChatApp({
  me,
  initialThreads,
  initialThreadId,
  students = [],
  heightClass = "h-[calc(100dvh-11.5rem)] md:h-[calc(100dvh-4rem)]",
}: {
  heightClass?: string;
  me: { id: string; role: Role };
  initialThreads: ThreadSummary[];
  initialThreadId: string | null;
  students?: LinkedStudent[];
}) {
  const [supabase] = useState(() => createClient());
  const [threads, setThreads] = useState<ThreadSummary[]>(initialThreads);
  const [activeId, setActiveId] = useState<string | null>(initialThreadId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groupModal, setGroupModal] = useState<{ id: string | null } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef(activeId);
  activeRef.current = activeId;

  // Estável entre renders: o modal de grupo recarrega os membros quando a lista muda
  const linked = useMemo(() => students.filter((s) => s.user_id), [students]);
  const isPersonal = me.role === "personal";
  const active = threads.find((t) => t.id === activeId) ?? null;
  const canPost = active ? !active.announce_only || isPersonal : false;

  const refreshThreads = useCallback(async () => {
    const { data } = await supabase.rpc("my_threads");
    if (data) setThreads(data as ThreadSummary[]);
  }, [supabase]);

  const markRead = useCallback(
    async (threadId: string) => {
      await supabase.rpc("mark_thread_read", { p_thread_id: threadId });
      setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, unread: 0 } : t)));
      window.dispatchEvent(new Event(CHAT_READ_EVENT));
    },
    [supabase],
  );

  // Carrega mensagens da conversa aberta
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    setLoading(true);
    supabase
      .from("messages")
      .select("*")
      .eq("thread_id", activeId)
      .order("created_at", { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (cancelled) return;
        setMessages(((data ?? []) as Message[]).reverse());
        setLoading(false);
        markRead(activeId);
      });
    const url = new URL(window.location.href);
    url.searchParams.set("t", activeId);
    url.searchParams.delete("aluno");
    window.history.replaceState(null, "", url);
    return () => {
      cancelled = true;
    };
  }, [activeId, supabase, markRead]);

  // Tempo real: a RLS garante que só chegam mensagens das minhas conversas.
  useEffect(() => {
    const channel = supabase
      .channel(`chat-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        (payload) => {
          const msg = payload.new as Message;
          if (!msg?.thread_id) return;
          if (msg.thread_id === activeRef.current) {
            setMessages((prev) => {
              const i = prev.findIndex((m) => m.id === msg.id);
              if (i >= 0) {
                const next = [...prev];
                next[i] = msg;
                return next;
              }
              return [...prev, msg];
            });
            if (payload.eventType === "INSERT" && msg.sender_id !== me.id) markRead(msg.thread_id);
          }
          refreshThreads();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, me.id, markRead, refreshThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, activeId]);

  async function send(body: string | null, attachmentUrl: string | null) {
    if (!activeId) return;
    setSending(true);
    setError(null);
    const { data, error: insertError } = await supabase
      .from("messages")
      .insert({ thread_id: activeId, sender_id: me.id, body, attachment_url: attachmentUrl })
      .select()
      .single();
    setSending(false);
    if (insertError || !data) {
      setError(friendlyError(insertError, "Não foi possível enviar."));
      return false;
    }
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data as Message]));
    dispatchPush();
    refreshThreads();
    return true;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (await send(body, null)) setText("");
  }

  async function handleFile(file: File) {
    if (!activeId) return;
    if (!file.type.startsWith("image/")) {
      setError("Envie apenas imagens.");
      return;
    }
    if (file.size > MAX_IMAGE) {
      setError("Imagem acima de 5 MB.");
      return;
    }
    setSending(true);
    let url: string;
    try {
      url = await uploadAndSign(supabase, BUCKETS.chat, storagePath.chatImage(activeId, file), file);
    } catch (e) {
      setSending(false);
      setError(friendlyError(e));
      return;
    }
    if (await send(text.trim() || null, url)) setText("");
  }

  async function handleDelete(id: string) {
    const ok = await confirmDialog({ title: "Apagar esta mensagem?", confirmLabel: "Apagar", danger: true });
    if (!ok) return;
    const { error: delError } = await supabase.rpc("delete_message", { p_message_id: id });
    if (delError) {
      toast.error(friendlyError(delError));
      return;
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, deleted_at: new Date().toISOString(), body: null, attachment_url: null } : m,
      ),
    );
  }

  async function openDirect(studentId: string) {
    const { data, error: rpcError } = await supabase.rpc("get_or_create_direct_thread", {
      p_student_id: studentId,
    });
    if (rpcError || !data) {
      toast.error(rpcError ? friendlyError(rpcError) : "Não foi possível abrir a conversa.");
      return;
    }
    await refreshThreads();
    setActiveId(data as string);
  }

  const withoutThread = linked.filter(
    (s) => !threads.some((t) => t.kind === "direct" && t.student_id === s.id),
  );

  return (
    <div className={`card flex overflow-hidden ${heightClass}`}>
      {/* Lista de conversas */}
      <aside
        className={`w-full shrink-0 flex-col border-r border-ink-700 md:flex md:w-72 ${
          activeId ? "hidden" : "flex"
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-ink-700 p-3">
          <p className="font-semibold">Mensagens</p>
          {isPersonal && (
            <button
              type="button"
              onClick={() => setGroupModal({ id: null })}
              className="btn-ghost px-2.5 py-1.5 text-xs"
            >
              <Plus width={14} height={14} />
              Grupo
            </button>
          )}
        </div>
        {isPersonal && withoutThread.length > 0 && (
          <div className="border-b border-ink-700 p-3">
            <select
              aria-label="Nova conversa"
              className="input py-2 text-xs"
              value=""
              onChange={(e) => e.target.value && openDirect(e.target.value)}
            >
              <option value="">+ Nova conversa com aluno…</option>
              {withoutThread.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
          </div>
        )}
        <ul className="flex-1 overflow-y-auto overscroll-contain">
          {threads.length === 0 && (
            <li className="p-4 text-sm text-zinc-400">
              {isPersonal
                ? "Nenhuma conversa ainda. Só alunos que já vincularam a conta podem conversar."
                : "Nenhuma conversa ainda."}
            </li>
          )}
          {threads.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setActiveId(t.id)}
                className={`flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-ink-850 ${
                  t.id === activeId ? "bg-ink-850" : ""
                }`}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-300/15 text-sm font-bold text-brand-300">
                  {t.kind === "group" ? <Users width={18} height={18} /> : t.title.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-semibold">{t.title}</p>
                    <span className="shrink-0 text-[11px] text-zinc-500">{timeLabel(t.last_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-zinc-400">
                      {t.last_body ?? (t.kind === "group" ? `${t.member_count} membros` : "Diga oi 👋")}
                    </p>
                    {t.unread > 0 && (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-300 px-1.5 text-[11px] font-bold text-on-brand">
                        {t.unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Conversa */}
      <section className={`min-w-0 flex-1 flex-col ${activeId ? "flex" : "hidden md:flex"}`}>
        {!active ? (
          <div className="grid flex-1 place-items-center p-6 text-sm text-zinc-500">
            Escolha uma conversa.
          </div>
        ) : (
          <>
            <header className="flex items-center gap-2 border-b border-ink-700 p-3">
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-zinc-400 hover:bg-ink-800 md:hidden"
                aria-label="Voltar"
              >
                <ChevronLeft width={18} height={18} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{active.title}</p>
                {active.kind === "group" && (
                  <p className="text-xs text-zinc-500">
                    {active.member_count} membros{active.announce_only ? " · só avisos" : ""}
                  </p>
                )}
              </div>
              {isPersonal && active.kind === "group" && (
                <button
                  type="button"
                  onClick={() => setGroupModal({ id: active.id })}
                  className="btn-ghost px-2.5 py-1.5 text-xs"
                >
                  Editar
                </button>
              )}
            </header>

            <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-4">
              {loading && <p className="text-center text-xs text-zinc-500">Carregando…</p>}
              {!loading && messages.length === 0 && (
                <p className="text-center text-sm text-zinc-500">Nenhuma mensagem ainda.</p>
              )}
              {messages.map((m, i) => {
                const mine = m.sender_id === me.id;
                const showName =
                  active.kind === "group" && !mine && messages[i - 1]?.sender_id !== m.sender_id;
                const canDelete = !m.deleted_at && (mine || isPersonal);
                return (
                  <div key={m.id} className={`group flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className="max-w-[80%]">
                      {showName && <p className="mb-0.5 px-1 text-[11px] text-zinc-500">{m.sender_name}</p>}
                      <div
                        className={`rounded-2xl px-3.5 py-2 text-sm ${
                          mine ? "bg-brand-300 text-on-brand" : "bg-ink-800 text-zinc-100"
                        }`}
                      >
                        {m.deleted_at ? (
                          <span className="italic opacity-60">mensagem apagada</span>
                        ) : (
                          <>
                            {m.meta?.session && (
                              <div
                                className={`mb-1.5 rounded-xl px-3 py-2 text-xs ${
                                  mine ? "bg-ink-950/10" : "bg-ink-900"
                                }`}
                              >
                                <p className="font-bold">
                                  ✓ {m.meta.session.title}
                                </p>
                                <p className="opacity-75">
                                  {m.meta.session.sets_done}/{m.meta.session.sets_total} séries
                                  {m.meta.session.duration_min ? ` · ${m.meta.session.duration_min} min` : ""}
                                </p>
                              </div>
                            )}
                            {m.attachment_url && (
                              <a href={m.attachment_url} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={m.attachment_url}
                                  alt="Imagem enviada"
                                  loading="lazy"
                                  decoding="async"
                                  className="mb-1 max-h-64 rounded-xl object-cover"
                                />
                              </a>
                            )}
                            {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                            {m.meta?.automation && (
                              <p className="mt-1 text-[10px] uppercase tracking-wide opacity-60">mensagem automática</p>
                            )}
                          </>
                        )}
                      </div>
                      <div className={`mt-0.5 flex items-center gap-2 px-1 ${mine ? "justify-end" : ""}`}>
                        <span className="text-[10px] text-zinc-500">{timeLabel(m.created_at)}</span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(m.id)}
                            className="text-zinc-600 opacity-0 hover:text-red-400 group-hover:opacity-100"
                            aria-label="Apagar mensagem"
                          >
                            <Trash width={12} height={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {canPost ? (
              <form onSubmit={handleSubmit} className="flex items-end gap-2 border-t border-ink-700 p-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={sending}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800"
                  aria-label="Enviar imagem"
                >
                  <ImageIcon width={18} height={18} />
                </button>
                <textarea
                  rows={1}
                  maxLength={LIMITS.messageMaxChars}
                  className="input max-h-32 min-h-10 resize-none"
                  placeholder="Escreva uma mensagem"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit(e);
                    }
                  }}
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="btn-primary h-10 w-10 shrink-0 p-0"
                  aria-label="Enviar"
                >
                  <Send width={16} height={16} />
                </button>
              </form>
            ) : (
              <p className="border-t border-ink-700 p-3 text-center text-xs text-zinc-500">
                Só o personal publica neste grupo.
              </p>
            )}
            {error && <p className="px-3 pb-2 text-xs text-red-400">{error}</p>}
          </>
        )}
      </section>

      {groupModal && (
        <GroupModal
          threadId={groupModal.id}
          thread={threads.find((t) => t.id === groupModal.id) ?? null}
          students={linked}
          onClose={() => setGroupModal(null)}
          onSaved={async (id) => {
            setGroupModal(null);
            await refreshThreads();
            setActiveId(id);
          }}
          onDeleted={async () => {
            setGroupModal(null);
            setActiveId(null);
            await refreshThreads();
          }}
        />
      )}
    </div>
  );
}

function GroupModal({
  threadId,
  thread,
  students,
  onClose,
  onSaved,
  onDeleted,
}: {
  threadId: string | null;
  thread: ThreadSummary | null;
  students: LinkedStudent[];
  onClose: () => void;
  onSaved: (id: string) => void;
  onDeleted: () => void;
}) {
  const [supabase] = useState(() => createClient());
  const [name, setName] = useState(thread?.title ?? "");
  const [announceOnly, setAnnounceOnly] = useState(thread?.announce_only ?? false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!threadId) return;
    supabase
      .from("thread_members")
      .select("user_id")
      .eq("thread_id", threadId)
      .then(({ data }) => {
        const userIds = new Set((data ?? []).map((m) => m.user_id as string));
        setSelected(new Set(students.filter((s) => s.user_id && userIds.has(s.user_id)).map((s) => s.id)));
      });
  }, [threadId, supabase, students]);

  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    const { data, error } = await supabase.rpc("save_group", {
      p_thread_id: threadId,
      p_name: name.trim(),
      p_announce_only: announceOnly,
      p_student_ids: Array.from(selected),
    });
    setSaving(false);
    if (error || !data) {
      toast.error(error ? friendlyError(error) : "Não foi possível salvar o grupo.");
      return;
    }
    onSaved(data as string);
  }

  async function remove() {
    if (!threadId) return;
    const ok = await confirmDialog({
      title: "Excluir o grupo e todas as mensagens?",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;
    const { error } = await supabase.rpc("delete_group", { p_thread_id: threadId });
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    onDeleted();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-semibold">{threadId ? "Editar grupo" : "Novo grupo"}</p>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-zinc-400">
            <Close width={18} height={18} />
          </button>
        </div>
        <label className="label mt-4" htmlFor="group-name">
          Nome
        </label>
        <input
          id="group-name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Turma manhã"
        />
        <label className="mt-3 flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={announceOnly} onChange={(e) => setAnnounceOnly(e.target.checked)} />
          Só avisos (apenas você publica)
        </label>
        <p className="label mt-4">Alunos</p>
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {students.length === 0 && (
            <p className="text-sm text-zinc-400">Nenhum aluno vinculou a conta ainda.</p>
          )}
          {students.map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ink-850">
              <input
                type="checkbox"
                checked={selected.has(s.id)}
                onChange={(e) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(s.id);
                    else next.delete(s.id);
                    return next;
                  })
                }
              />
              {s.full_name}
            </label>
          ))}
        </div>
        <div className="mt-5 flex items-center gap-2">
          <button type="button" onClick={save} disabled={saving || !name.trim()} className="btn-primary">
            {saving ? "Salvando..." : "Salvar"}
          </button>
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancelar
          </button>
          {threadId && (
            <button type="button" onClick={remove} className="ml-auto text-sm text-red-400 hover:underline">
              Excluir grupo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
