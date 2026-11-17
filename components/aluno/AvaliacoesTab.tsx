"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Assessment, PostureGrade, PostureKey, Sex, SkinfoldProtocol, Student } from "@/lib/types";
import { SKINFOLD_FIELDS } from "@/lib/types";
import { PROTOCOLS, PROTOCOL_KEYS, ageFromBirthDate, cooperVo2, estimateBodyFat } from "@/lib/bodyfat";
import { BIO_FIELDS, CIRCUMFERENCE_FIELDS, POSTURE_GRADES, POSTURE_ITEMS, bmi, fmtNum } from "@/lib/assessment";
import { uploadProgressPhoto } from "@/lib/supabase/storage";
import AssessmentCharts from "@/components/avaliacoes/AssessmentCharts";
import AssessmentCard from "@/components/avaliacoes/AssessmentCard";
import { Plus } from "@/components/Icons";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { omitId } from "@/lib/omit";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function toNumberOrNull(v: string | undefined): number | null {
  if (!v || v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

// Campos numéricos do formulário, guardados como texto enquanto o personal digita.
const NUMERIC_KEYS = [
  "weight",
  "height",
  "body_fat",
  ...CIRCUMFERENCE_FIELDS.map((f) => f.key),
  ...SKINFOLD_FIELDS.map((f) => f.key),
  ...BIO_FIELDS.map((f) => f.key),
  "vo2max",
  "cooper_distance_m",
] as (keyof Assessment)[];

type FormState = {
  date: string;
  values: Partial<Record<keyof Assessment, string>>;
  protocol: SkinfoldProtocol;
  vo2Method: "cooper" | "manual";
  posture: Partial<Record<PostureKey, PostureGrade>>;
  postureNotes: string;
  notes: string;
};

function emptyForm(protocol: SkinfoldProtocol): FormState {
  return {
    date: todayISO(),
    values: {},
    protocol,
    vo2Method: "cooper",
    posture: {},
    postureNotes: "",
    notes: "",
  };
}

export default function AvaliacoesTab({
  studentId,
  personalId,
  student,
  initialAssessments,
}: {
  studentId: string;
  personalId: string;
  student: Student;
  initialAssessments: Assessment[];
}) {
  const [localStudent, setLocalStudent] = useState<Student>(student);
  const [assessments, setAssessments] = useState<Assessment[]>(
    [...initialAssessments].sort((a, b) => a.date.localeCompare(b.date)),
  );
  // Novo formulário começa no último protocolo usado com este aluno
  const lastProtocol =
    [...assessments].reverse().find((a) => a.protocol)?.protocol ?? "pollock7";
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(lastProtocol));
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [sexInput, setSexInput] = useState<Sex>(localStudent.sex ?? "M");
  const [birthDateInput, setBirthDateInput] = useState(localStudent.birth_date ?? "");
  const [savingStudentInfo, setSavingStudentInfo] = useState(false);

  const missingBioData = !localStudent.sex || !localStudent.birth_date;
  const latest = assessments.length > 0 ? assessments[assessments.length - 1] : null;
  const latestBmi = bmi(latest);

  const num = (key: keyof Assessment) => toNumberOrNull(form.values[key]);

  // Dobras do protocolo escolhido; sem sexo cadastrado, mostra as dos dois sexos.
  const protocolFolds = useMemo(() => {
    const p = PROTOCOLS[form.protocol];
    const keys = localStudent.sex ? p.folds[localStudent.sex] : Array.from(new Set([...p.folds.M, ...p.folds.F]));
    return SKINFOLD_FIELDS.filter((f) => keys.includes(f.key as never));
  }, [form.protocol, localStudent.sex]);

  const skinfoldSum = protocolFolds.reduce((sum, f) => sum + (num(f.key) ?? 0), 0);

  const estimatedBodyFat = useMemo(() => {
    if (!localStudent.sex || !localStudent.birth_date) return null;
    const folds = Object.fromEntries(SKINFOLD_FIELDS.map((f) => [f.key, toNumberOrNull(form.values[f.key])]));
    const age = ageFromBirthDate(localStudent.birth_date, form.date);
    return estimateBodyFat(form.protocol, folds, localStudent.sex, age);
  }, [form.values, form.protocol, form.date, localStudent.sex, localStudent.birth_date]);

  const cooperDistance = num("cooper_distance_m");
  const cooperResult = cooperDistance && cooperDistance > 505 ? cooperVo2(cooperDistance) : null;

  function setValue(key: keyof Assessment, value: string) {
    setForm((prev) => ({ ...prev, values: { ...prev.values, [key]: value } }));
  }

  function setPosture(key: PostureKey, grade: PostureGrade | "") {
    setForm((prev) => {
      const posture = { ...prev.posture };
      if (grade) posture[key] = grade;
      else delete posture[key];
      return { ...prev, posture };
    });
  }

  async function saveStudentInfo() {
    if (!birthDateInput) {
      toast.error("Informe a data de nascimento.");
      return;
    }
    setSavingStudentInfo(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("students")
      .update({ sex: sexInput, birth_date: birthDateInput })
      .eq("id", studentId);
    setSavingStudentInfo(false);

    if (error) {
      toast.error(friendlyError(error));
      return;
    }

    setLocalStudent((prev) => ({ ...prev, sex: sexInput, birth_date: birthDateInput }));
  }

  async function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    const supabase = createClient();
    const newUrls: string[] = [];

    for (const file of Array.from(files)) {
      try {
        const url = await uploadProgressPhoto(supabase, personalId, studentId, file);
        newUrls.push(url);
      } catch (err) {
        toast.error(err instanceof Error ? friendlyError(err) : "Falha ao enviar foto.");
      }
    }

    setPhotos((prev) => [...prev, ...newUrls]);
    setUploading(false);
    e.target.value = "";
  }

  async function handleSaveAssessment() {
    setSaving(true);
    const supabase = createClient();

    const numeric = Object.fromEntries(NUMERIC_KEYS.map((k) => [k, num(k)]));
    const hasFolds = protocolFolds.some((f) => num(f.key) != null);
    const vo2max = form.vo2Method === "cooper" ? cooperResult : num("vo2max");

    const payload = {
      ...numeric,
      student_id: studentId,
      personal_id: personalId,
      date: form.date,
      protocol: hasFolds ? form.protocol : null,
      vo2max,
      vo2_method: vo2max == null ? null : form.vo2Method,
      cooper_distance_m: form.vo2Method === "cooper" && vo2max != null ? cooperDistance : null,
      bio_bmr: num("bio_bmr") == null ? null : Math.round(num("bio_bmr")!),
      bio_metabolic_age: num("bio_metabolic_age") == null ? null : Math.round(num("bio_metabolic_age")!),
      posture: form.posture,
      posture_notes: form.postureNotes.trim() || null,
      notes: form.notes.trim() === "" ? null : form.notes,
      photos,
    };

    const { data, error } = await supabase.from("assessments").insert(payload).select().single();

    setSaving(false);

    if (error || !data) {
      toast.error(error ? friendlyError(error) : "Não foi possível salvar a avaliação.");
      return;
    }

    setAssessments((prev) => [...prev, data as Assessment].sort((a, b) => a.date.localeCompare(b.date)));
    setForm(emptyForm(form.protocol));
    setPhotos([]);
    setShowForm(false);
  }

  async function handleDeleteAssessment(id: string) {
    const assessment = assessments.find((a) => a.id === id);
    const ok = await confirmDialog({ title: "Excluir esta avaliação?", confirmLabel: "Excluir", danger: true });
    if (!ok) return;

    const supabase = createClient();
    const { error } = await supabase.from("assessments").delete().eq("id", id);

    if (error) {
      toast.error(friendlyError(error));
      return;
    }

    setAssessments((prev) => prev.filter((a) => a.id !== id));
    if (assessment) {
      toast.undo("Avaliação excluída.", async () => {
        const rest = omitId(assessment);
        const { data } = await supabase.from("assessments").insert(rest).select().single();
        if (data) setAssessments((prev) => [...prev, data as Assessment].sort((a, b) => a.date.localeCompare(b.date)));
      });
    }
  }

  const history = [...assessments].reverse();

  const numberInput = (key: keyof Assessment, label: string, inputMode: "decimal" | "numeric" = "decimal") => (
    <div key={key}>
      <label className="label">{label}</label>
      <input
        className="input"
        inputMode={inputMode}
        value={form.values[key] ?? ""}
        onChange={(e) => setValue(key, e.target.value)}
      />
    </div>
  );

  return (
    <div>
      {missingBioData && (
        <div className="card mb-4 border-amber-900/40 bg-amber-950/10 p-4">
          <p className="font-medium text-amber-200">
            Informe sexo e data de nascimento para calcular automaticamente o %
            de gordura pelas dobras cutâneas
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label className="label">Sexo</label>
              <select className="input" value={sexInput} onChange={(e) => setSexInput(e.target.value as Sex)}>
                <option value="M">Masculino</option>
                <option value="F">Feminino</option>
              </select>
            </div>
            <div>
              <label className="label">Data de nascimento</label>
              <input
                type="date"
                className="input"
                value={birthDateInput}
                onChange={(e) => setBirthDateInput(e.target.value)}
              />
            </div>
            <button type="button" onClick={saveStudentInfo} disabled={savingStudentInfo} className="btn-primary">
              {savingStudentInfo ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="label">Peso (última avaliação)</p>
          <p className="text-2xl font-bold text-zinc-100">{latest?.weight ? `${fmtNum(latest.weight)} kg` : "—"}</p>
        </div>
        <div className="card p-4">
          <p className="label">% de gordura</p>
          <p className="text-2xl font-bold text-zinc-100">{latest?.body_fat ? `${fmtNum(latest.body_fat)}%` : "—"}</p>
        </div>
        <div className="card p-4">
          <p className="label">IMC</p>
          <p className="text-2xl font-bold text-zinc-100">{latestBmi ? fmtNum(latestBmi) : "—"}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Avaliações físicas</h2>
          <p className="text-xs text-zinc-500">O aluno vê as avaliações em “Minhas avaliações”.</p>
        </div>
        <button type="button" onClick={() => setShowForm((s) => !s)} className="btn-primary">
          <Plus width={18} height={18} />
          Nova avaliação
        </button>
      </div>

      {showForm && (
        <div className="card mt-4 p-5">
          <div>
            <label className="label">Data</label>
            <input
              type="date"
              className="input max-w-xs"
              value={form.date}
              onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
            />
          </div>

          <SectionTitle>Dados antropométricos</SectionTitle>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {numberInput("weight", "Peso (kg)")}
            {numberInput("height", "Altura (cm)")}
            {numberInput("body_fat", "% gordura")}
          </div>

          <SectionTitle>Circunferências (cm)</SectionTitle>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {CIRCUMFERENCE_FIELDS.map((f) => numberInput(f.key, f.label))}
          </div>

          <SectionTitle>Dobras cutâneas (mm)</SectionTitle>
          <div className="mt-2 max-w-md">
            <label className="label">Protocolo</label>
            <select
              className="input"
              value={form.protocol}
              onChange={(e) => setForm((prev) => ({ ...prev, protocol: e.target.value as SkinfoldProtocol }))}
            >
              {PROTOCOL_KEYS.map((k) => (
                <option key={k} value={k}>
                  {PROTOCOLS[k].label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-zinc-500">{PROTOCOLS[form.protocol].hint}</p>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {protocolFolds.map((f) => numberInput(f.key, f.label))}
          </div>
          <p className="mt-2 text-sm text-zinc-400">
            Soma das dobras: <span className="font-semibold text-zinc-200">{fmtNum(skinfoldSum)} mm</span>
          </p>
          {estimatedBodyFat !== null && (
            <UseValue
              text={
                <>
                  % gordura estimada: <span className="font-bold text-brand-300">{fmtNum(estimatedBodyFat)}%</span>
                </>
              }
              onUse={() => setValue("body_fat", String(estimatedBodyFat))}
            />
          )}

          <details className="mt-5 rounded-xl border border-ink-700 p-3">
            <summary className="cursor-pointer text-sm font-bold uppercase tracking-wide text-zinc-300">
              Bioimpedância
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {BIO_FIELDS.map((f) =>
                numberInput(f.key, `${f.label} (${f.unit})`, f.integer ? "numeric" : "decimal"),
              )}
            </div>
            {num("bio_fat_pct") != null && (
              <UseValue
                text={<>Usar o % de gordura da balança como % da avaliação</>}
                onUse={() => setValue("body_fat", form.values.bio_fat_pct ?? "")}
              />
            )}
          </details>

          <details className="mt-3 rounded-xl border border-ink-700 p-3">
            <summary className="cursor-pointer text-sm font-bold uppercase tracking-wide text-zinc-300">
              VO2máx
            </summary>
            <div className="mt-3 flex gap-2">
              {(["cooper", "manual"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, vo2Method: m }))}
                  className={form.vo2Method === m ? "btn-primary px-3 py-1.5 text-xs" : "btn-ghost px-3 py-1.5 text-xs"}
                >
                  {m === "cooper" ? "Teste de Cooper (12 min)" : "Informar valor"}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {form.vo2Method === "cooper"
                ? numberInput("cooper_distance_m", "Distância em 12 min (m)", "numeric")
                : numberInput("vo2max", "VO2máx (ml/kg/min)")}
            </div>
            {form.vo2Method === "cooper" && cooperResult != null && (
              <p className="mt-2 text-sm text-zinc-300">
                VO2máx estimado: <span className="font-bold text-brand-300">{fmtNum(cooperResult)} ml/kg/min</span>
              </p>
            )}
          </details>

          <details className="mt-3 rounded-xl border border-ink-700 p-3">
            <summary className="cursor-pointer text-sm font-bold uppercase tracking-wide text-zinc-300">
              Avaliação postural
            </summary>
            <div className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {POSTURE_ITEMS.map((p) => (
                <div key={p.key} className="flex items-center justify-between gap-2">
                  <span className="text-sm text-zinc-300">{p.label}</span>
                  <select
                    className="input w-36 py-1.5 text-sm"
                    aria-label={p.label}
                    value={form.posture[p.key] ?? ""}
                    onChange={(e) => setPosture(p.key, e.target.value as PostureGrade | "")}
                  >
                    <option value="">—</option>
                    {POSTURE_GRADES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <label className="label mt-3">Observações posturais</label>
            <textarea
              className="input min-h-[60px]"
              value={form.postureNotes}
              onChange={(e) => setForm((prev) => ({ ...prev, postureNotes: e.target.value }))}
            />
          </details>

          <SectionTitle>Observações</SectionTitle>
          <textarea
            className="input mt-2 min-h-[80px]"
            value={form.notes}
            onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
          />

          <SectionTitle>Fotos de progresso</SectionTitle>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotoChange}
            disabled={uploading}
            className="mt-2 text-sm text-zinc-300"
          />
          {uploading && <p className="mt-1 text-sm text-zinc-500">Enviando fotos...</p>}
          {photos.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {photos.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={url} alt="Foto de progresso" className="h-16 w-16 rounded-lg object-cover" />
              ))}
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-ghost">
              Cancelar
            </button>
            <button type="button" onClick={handleSaveAssessment} disabled={saving} className="btn-primary">
              {saving ? "Salvando..." : "Salvar avaliação"}
            </button>
          </div>
        </div>
      )}

      <div className="mt-6">
        <AssessmentCharts assessments={assessments} />
      </div>

      <h2 className="mt-6 text-lg font-bold tracking-tight">Histórico</h2>
      {history.length === 0 ? (
        <div className="card mt-4 p-10 text-center text-sm text-zinc-400">Nenhuma avaliação registrada ainda.</div>
      ) : (
        <div className="mt-4 space-y-3">
          {history.map((a) => (
            <AssessmentCard key={a.id} assessment={a} onDelete={handleDeleteAssessment} />
          ))}
        </div>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-zinc-300">{children}</h3>;
}

function UseValue({ text, onUse }: { text: React.ReactNode; onUse: () => void }) {
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl border border-brand-300/30 bg-brand-300/10 p-3">
      <p className="text-sm text-zinc-200">{text}</p>
      <button type="button" onClick={onUse} className="btn-ghost">
        Usar este valor
      </button>
    </div>
  );
}
