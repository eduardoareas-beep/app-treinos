"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Check, Plus } from "@/components/Icons";
import { confirmDialog } from "@/lib/confirmDialog";
import { decodeCsvBytes, parseDelimited } from "@/lib/csv";
import { parseXlsx } from "@/lib/xlsx";
import {
  FIELDS,
  MAX_IMPORT_ROWS,
  buildRows,
  classifyRows,
  planImport,
  problemsCsv,
  resultText,
  suggestMapping,
  summarize,
  templateCsv,
  type ClassifiedRow,
  type DuplicateMode,
  type ExistingStudent,
  type FieldKey,
  type Mapping,
  type RowStatus,
} from "@/lib/importAlunos";
import { inviteListText, inviteMessage, inviteUrl, whatsappUrl } from "@/lib/invites";

export type RecentBatch = { id: string; count: number; unlinked: number; createdAt: string };

type Result = {
  batch: string | null;
  imported: number;
  updated: number;
  duplicates: number;
  errors: number;
  rows: ClassifiedRow[]; // para o CSV de problemas
  created: { id: string; full_name: string; phone: string | null }[];
};

type Link = { id: string; name: string; phone: string | null; url: string };

const MAX_BYTES = 5 * 1024 * 1024;
const STATUS_UI: Record<RowStatus, { label: string; cls: string }> = {
  novo: { label: "Novo", cls: "text-brand-300" },
  erro: { label: "Erro", cls: "text-red-300" },
  duplicado_arquivo: { label: "Repetido", cls: "text-amber-200" },
  duplicado_existente: { label: "Já cadastrado", cls: "text-amber-200" },
};

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const colName = (headers: string[], i: number) => headers[i]?.trim() || `Coluna ${i + 1}`;

/** Aba "Alunos" de /painel/importar: arquivo ou texto colado → mapeamento → prévia → gravação. */
export default function ImportAlunos({
  personalId,
  personalName,
  existing,
  recent,
}: {
  personalId: string;
  personalName: string | null;
  existing: ExistingStudent[];
  recent: RecentBatch[];
}) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const fileRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<"arquivo" | "colar">("arquivo");
  const [pasted, setPasted] = useState("");
  const [table, setTable] = useState<string[][] | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [dupMode, setDupMode] = useState<DuplicateMode>("pular");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [links, setLinks] = useState<Link[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const headers = useMemo(() => (table ? (hasHeader ? table[0] : table[0].map((_, i) => `Coluna ${i + 1}`)) : []), [table, hasHeader]);

  const built = useMemo(() => (table && mapping ? buildRows(table, mapping, hasHeader) : null), [table, mapping, hasHeader]);
  const classified = useMemo(
    () => (built?.ok ? classifyRows(built.rows, existing) : []),
    [built, existing],
  );
  const stats = useMemo(() => summarize(classified), [classified]);
  const plan = useMemo(() => planImport(classified, dupMode), [classified, dupMode]);

  function load(t: string[][], name: string) {
    setError(null);
    setResult(null);
    setLinks(null);
    if (t.length === 0) {
      setError("Não encontramos dados nesse arquivo.");
      return;
    }
    setTable(t);
    setSourceName(name);
    setHasHeader(true);
    setMapping(suggestMapping(t[0]));
  }

  async function handleFile(file: File) {
    setError(null);
    if (file.size > MAX_BYTES) return setError("Arquivo acima de 5 MB.");
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith(".xls")) return setError("Formato .xls antigo. Salve a planilha como .xlsx ou .csv e envie de novo.");
      const buf = await file.arrayBuffer();
      const t = lower.endsWith(".xlsx") ? await parseXlsx(buf) : parseDelimited(decodeCsvBytes(new Uint8Array(buf)));
      load(t, file.name);
    } catch {
      setError("Não foi possível ler o arquivo. Confira se é um .csv ou .xlsx válido.");
    }
  }

  function toggleHeader(v: boolean) {
    setHasHeader(v);
    if (!table) return;
    // sem cabeçalho, assume a ordem do modelo: nome, e-mail, telefone, objetivo, observações
    setMapping(
      v
        ? suggestMapping(table[0])
        : { full_name: 0, email: table[0].length > 1 ? 1 : null, phone: table[0].length > 2 ? 2 : null, goal: table[0].length > 3 ? 3 : null, notes: table[0].length > 4 ? 4 : null },
    );
  }

  function reset() {
    setTable(null);
    setMapping(null);
    setPasted("");
    setError(null);
    setResult(null);
    setLinks(null);
    setNotice(null);
  }

  async function runImport() {
    if (!built?.ok) return;
    setBusy(true);
    setError(null);
    const batch = crypto.randomUUID();
    try {
      const created: Result["created"] = [];
      const rows = plan.inserts;
      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100).map((r) => ({
          personal_id: personalId,
          full_name: r.full_name,
          email: r.email,
          phone: r.phone,
          goal: r.goal,
          notes: r.notes,
          import_batch: batch,
        }));
        const { data, error: insErr } = await supabase.from("students").insert(chunk).select("id, full_name, phone");
        if (insErr) throw insErr;
        created.push(...(data ?? []));
      }
      for (let i = 0; i < plan.updates.length; i += 10) {
        await Promise.all(
          plan.updates.slice(i, i + 10).map(async (u) => {
            const { error: upErr } = await supabase.from("students").update(u.patch).eq("id", u.id);
            if (upErr) throw upErr;
          }),
        );
      }
      setResult({
        batch: created.length ? batch : null,
        imported: created.length,
        updated: plan.updates.length,
        duplicates: plan.skipped.length,
        errors: plan.errors.length,
        rows: classified,
        created,
      });
      router.refresh();
    } catch (e) {
      // lote parcial: o que já entrou pode ser desfeito pelo mesmo lote
      await supabase.rpc("undo_import_batch", { p_batch: batch });
      setError(`A importação falhou e foi desfeita: ${(e as { message?: string }).message ?? "erro desconhecido"}.`);
    } finally {
      setBusy(false);
    }
  }

  async function undo(batch: string) {
    const ok = await confirmDialog({
      title: "Remover os alunos desta importação?",
      description: "Só os que ainda não criaram conta são removidos.",
      confirmLabel: "Remover",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const { data, error: rpcErr } = await supabase.rpc("undo_import_batch", { p_batch: batch });
    setBusy(false);
    if (rpcErr) return setNotice("Não foi possível desfazer.");
    setNotice(`${data ?? 0} aluno(s) removido(s).`);
    setResult(null);
    setLinks(null);
    router.refresh();
  }

  async function makeLinks(ids: { id: string; full_name: string; phone: string | null }[]) {
    setBusy(true);
    const { data, error: rpcErr } = await supabase.rpc("create_student_invites", { p_student_ids: ids.map((s) => s.id) });
    setBusy(false);
    if (rpcErr || !data) return setNotice("Não foi possível gerar os links.");
    const byId = new Map(ids.map((s) => [s.id, s]));
    setLinks(
      (data as { student_id: string; token: string }[]).map((r) => ({
        id: r.student_id,
        name: byId.get(r.student_id)?.full_name ?? "",
        phone: byId.get(r.student_id)?.phone ?? null,
        url: inviteUrl(window.location.origin, r.token),
      })),
    );
  }

  async function copy(text: string, msg: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(msg);
    } catch {
      setNotice("Não foi possível copiar automaticamente.");
    }
  }

  const nameMissing = mapping?.full_name == null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Importar alunos</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Traga seus alunos de uma planilha (CSV ou Excel) ou cole direto do Excel e do Google Planilhas. Até {MAX_IMPORT_ROWS} linhas por vez.
        </p>
      </div>

      {notice && <p className="rounded-xl border border-ink-700 bg-ink-850 p-3 text-sm text-zinc-200">{notice}</p>}

      {!table && !result && (
        <div className="card space-y-4 p-5">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-ink-700 bg-ink-850 p-1">
            {(["arquivo", "colar"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-lg py-2 text-sm font-semibold ${mode === m ? "bg-brand-300 text-on-brand" : "text-zinc-400 hover:text-zinc-100"}`}
              >
                {m === "arquivo" ? "Enviar arquivo" : "Colar da planilha"}
              </button>
            ))}
          </div>

          {mode === "arquivo" ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-ink-600 p-6 text-center">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.xlsx,.txt,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = "";
                }}
              />
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-primary">
                <Plus width={16} height={16} />
                Escolher arquivo
              </button>
              <p className="text-xs text-zinc-500">.csv ou .xlsx · até 5 MB · acentos e separador ; funcionam</p>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={7}
                className="input font-mono text-base"
                placeholder={"Copie as células (com o cabeçalho) e cole aqui:\nnome\te-mail\ttelefone\nMaria Souza\tmaria@exemplo.com\t(11) 99999-0001"}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
              <button type="button" disabled={!pasted.trim()} onClick={() => load(parseDelimited(pasted), "texto colado")} className="btn-primary">
                Continuar
              </button>
            </div>
          )}

          <button type="button" onClick={() => download("modelo-alunos.csv", templateCsv())} className="text-sm font-medium text-brand-300 hover:underline">
            Baixar modelo da planilha
          </button>
          <p className="text-xs text-zinc-500">
            Colunas: nome (obrigatório), e-mail, telefone, objetivo e observações. Vindo de outro app? Exporte para planilha, se ele permitir, e use o mapeamento
            na próxima etapa. Se você tem as fichas em foto ou PDF, use a aba Fichas.
          </p>
          {error && <p className="text-sm text-red-400">{error}</p>}
        </div>
      )}

      {table && mapping && !result && (
        <>
          <div className="card space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{sourceName}</p>
                <p className="text-xs text-zinc-500">{table.length - (hasHeader ? 1 : 0)} linhas lidas</p>
              </div>
              <button type="button" onClick={reset} className="btn-ghost shrink-0">
                Trocar arquivo
              </button>
            </div>

            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={hasHeader} onChange={(e) => toggleHeader(e.target.checked)} />
              A primeira linha é o cabeçalho
            </label>

            <div>
              <p className="label">Colunas da planilha</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {FIELDS.map((f) => (
                  <label key={f.key} className="block text-sm">
                    <span className="mb-1 block text-zinc-300">
                      {f.label}
                      {f.required ? "*" : ""}
                    </span>
                    <select
                      className="input"
                      value={mapping[f.key] ?? ""}
                      onChange={(e) => setMapping({ ...mapping, [f.key as FieldKey]: e.target.value === "" ? null : Number(e.target.value) })}
                    >
                      <option value="">{f.required ? "Escolha…" : "Não importar"}</option>
                      {headers.map((_, i) => (
                        <option key={i} value={i}>
                          {colName(headers, i)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {nameMissing && <p className="mt-2 text-sm text-red-400">Escolha a coluna do nome.</p>}
            </div>
          </div>

          {built && !built.ok && <p className="card border-red-900/60 p-4 text-sm text-red-300">{built.error}</p>}

          {built?.ok && (
            <div className="card space-y-4 p-5">
              <div className="flex flex-wrap gap-2 text-sm">
                <span className="chip text-brand-300">{stats.novos} novos</span>
                <span className="chip text-amber-200">{stats.duplicados} duplicados</span>
                <span className="chip text-red-300">{stats.erros} com erro</span>
              </div>

              {stats.duplicadosExistentes > 0 && (
                <div className="rounded-xl border border-ink-700 bg-ink-850 p-3 text-sm">
                  <p className="mb-2 text-zinc-300">{stats.duplicadosExistentes} já estão cadastrados. O que fazer com eles?</p>
                  <div className="flex flex-wrap gap-4">
                    {(
                      [
                        ["pular", "Pular (não mexer)"],
                        ["atualizar", "Atualizar com os dados da planilha"],
                      ] as [DuplicateMode, string][]
                    ).map(([v, label]) => (
                      <label key={v} className="flex items-center gap-2 text-zinc-300">
                        <input type="radio" name="dup" checked={dupMode === v} onChange={() => setDupMode(v)} />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="max-h-96 overflow-auto rounded-xl border border-ink-700">
                <table className="w-full min-w-[480px] text-left text-xs">
                  <thead className="sticky top-0 bg-ink-850 text-zinc-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">Linha</th>
                      <th className="px-3 py-2 font-medium">Nome</th>
                      <th className="px-3 py-2 font-medium">Contato</th>
                      <th className="px-3 py-2 font-medium">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-700">
                    {classified.map((r) => (
                      <tr key={r.line}>
                        <td className="px-3 py-2 text-zinc-500">{r.line}</td>
                        <td className="px-3 py-2 text-zinc-100">{r.full_name || "—"}</td>
                        <td className="px-3 py-2 text-zinc-400">{[r.email, r.phone].filter(Boolean).join(" · ") || "—"}</td>
                        <td className={`px-3 py-2 ${STATUS_UI[r.status].cls}`}>
                          {STATUS_UI[r.status].label}
                          {r.status === "erro" && <span className="block text-zinc-400">{r.errors.join("; ")}</span>}
                          {r.status === "duplicado_arquivo" && <span className="block text-zinc-400">igual à linha {r.firstLine}</span>}
                          {r.status === "duplicado_existente" && r.matchedBy && <span className="block text-zinc-400">mesmo {r.matchedBy}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {error && <p className="text-sm text-red-400">{error}</p>}
              <button
                type="button"
                onClick={runImport}
                disabled={busy || (plan.inserts.length === 0 && plan.updates.length === 0)}
                className="btn-primary w-full sm:w-auto"
              >
                {busy
                  ? "Importando…"
                  : `Importar ${plan.inserts.length} ${plan.inserts.length === 1 ? "aluno" : "alunos"}${plan.updates.length ? ` e atualizar ${plan.updates.length}` : ""}`}
              </button>
            </div>
          )}
        </>
      )}

      {result && (
        <div className="card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-300/15 text-brand-300">
              <Check width={16} height={16} />
            </span>
            <p className="font-semibold">{resultText(result)}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {result.created.length > 0 && !links && (
              <button type="button" disabled={busy} onClick={() => makeLinks(result.created)} className="btn-primary">
                Gerar links de convite
              </button>
            )}
            {result.errors + result.duplicates > 0 && (
              <button type="button" onClick={() => download("alunos-nao-importados.csv", problemsCsv(result.rows))} className="btn-ghost">
                Baixar erros e duplicados
              </button>
            )}
            {result.batch && (
              <button type="button" disabled={busy} onClick={() => undo(result.batch!)} className="btn-ghost">
                Desfazer importação
              </button>
            )}
            <button type="button" onClick={reset} className="btn-ghost">
              Importar outra planilha
            </button>
          </div>
          {result.batch && <p className="text-xs text-zinc-500">Dá para desfazer por 24 horas. Alunos que já criaram conta são mantidos.</p>}

          {links && (
            <div className="space-y-3 border-t border-ink-700 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">{links.length} links gerados (valem 14 dias)</p>
                <button
                  type="button"
                  onClick={() => copy(inviteListText(links.map((l) => ({ name: l.name, url: l.url }))), "Lista copiada.")}
                  className="btn-ghost"
                >
                  Copiar lista (nome + link)
                </button>
              </div>
              <ul className="divide-y divide-ink-700">
                {links.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 py-2.5">
                    <p className="min-w-0 flex-1 truncate text-sm">{l.name}</p>
                    <a
                      href={whatsappUrl(l.phone, inviteMessage(personalName, l.name, l.url))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-ghost shrink-0 px-3 py-1.5 text-xs"
                    >
                      WhatsApp
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {recent.length > 0 && !result && (
        <div className="card p-5">
          <p className="font-semibold">Importações das últimas 24 horas</p>
          <ul className="mt-2 divide-y divide-ink-700">
            {recent.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 text-zinc-300">
                  {b.count} {b.count === 1 ? "aluno" : "alunos"} · {new Date(b.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                  {b.unlinked < b.count && <span className="block text-xs text-zinc-500">{b.count - b.unlinked} já com conta (não serão removidos)</span>}
                </span>
                <button type="button" disabled={busy || b.unlinked === 0} onClick={() => undo(b.id)} className="btn-ghost shrink-0 px-3 py-1.5 text-xs">
                  Desfazer
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
