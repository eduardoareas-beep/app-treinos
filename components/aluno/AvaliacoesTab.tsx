"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Assessment, Sex, Student } from "@/lib/types";
import { SKINFOLD_FIELDS } from "@/lib/types";
import { pollock7BodyFat, ageFromBirthDate } from "@/lib/bodyfat";
import { uploadProgressPhoto } from "@/lib/supabase/storage";
import LineChart from "@/components/LineChart";
import { Plus, Trash } from "@/components/Icons";

const CIRCUMFERENCE_FIELDS: { key: keyof Assessment; label: string }[] = [
  { key: "neck", label: "Pescoço" },
  { key: "shoulder", label: "Ombro" },
  { key: "chest", label: "Peito" },
  { key: "waist", label: "Cintura" },
  { key: "abdomen", label: "Abdômen" },
  { key: "hip", label: "Quadril" },
  { key: "arm", label: "Braço" },
  { key: "thigh", label: "Coxa" },
  { key: "calf", label: "Panturrilha" },
];

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function formatShortDate(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function toNumberOrNull(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

type FormState = {
  date: string;
  weight: string;
  height: string;
  body_fat: string;
  neck: string;
  shoulder: string;
  chest: string;
  waist: string;
  abdomen: string;
  hip: string;
  arm: string;
  thigh: string;
  calf: string;
  fold_triceps: string;
  fold_subscapular: string;
  fold_suprailiac: string;
  fold_abdominal: string;
  fold_chest: string;
  fold_midaxillary: string;
  fold_thigh: string;
  notes: string;
};

const EMPTY_FORM: FormState = {
  date: todayISO(),
  weight: "",
  height: "",
  body_fat: "",
  neck: "",
  shoulder: "",
  chest: "",
  waist: "",
  abdomen: "",
  hip: "",
  arm: "",
  thigh: "",
  calf: "",
  fold_triceps: "",
  fold_subscapular: "",
  fold_suprailiac: "",
  fold_abdominal: "",
  fold_chest: "",
  fold_midaxillary: "",
  fold_thigh: "",
  notes: "",
};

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
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [sexInput, setSexInput] = useState<Sex>(localStudent.sex ?? "M");
  const [birthDateInput, setBirthDateInput] = useState(localStudent.birth_date ?? "");
  const [savingStudentInfo, setSavingStudentInfo] = useState(false);

  const missingBioData = !localStudent.sex || !localStudent.birth_date;

  const latest = assessments.length > 0 ? assessments[assessments.length - 1] : null;
  const latestBmi =
    latest?.weight && latest?.height
      ? latest.weight / Math.pow(latest.height / 100, 2)
      : null;

  const skinfoldSum = useMemo(() => {
    return SKINFOLD_FIELDS.reduce((sum, f) => {
      const v = toNumberOrNull(form[f.key as keyof FormState] as string);
      return sum + (v ?? 0);
    }, 0);
  }, [form]);

  const allSkinfoldsFilled = SKINFOLD_FIELDS.every(
    (f) => toNumberOrNull(form[f.key as keyof FormState] as string) !== null,
  );

  const estimatedBodyFat = useMemo(() => {
    if (!allSkinfoldsFilled) return null;
    if (!localStudent.sex || !localStudent.birth_date) return null;
    const age = ageFromBirthDate(localStudent.birth_date, form.date);
    return pollock7BodyFat(skinfoldSum, age, localStudent.sex);
  }, [allSkinfoldsFilled, localStudent.sex, localStudent.birth_date, form.date, skinfoldSum]);

  function updateField(key: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function saveStudentInfo() {
    if (!birthDateInput) {
      alert("Informe a data de nascimento.");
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
      alert(error.message);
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
        alert(err instanceof Error ? err.message : "Falha ao enviar foto.");
      }
    }

    setPhotos((prev) => [...prev, ...newUrls]);
    setUploading(false);
    e.target.value = "";
  }

  function useEstimatedBodyFat() {
    if (estimatedBodyFat === null) return;
    updateField("body_fat", String(estimatedBodyFat));
  }

  async function handleSaveAssessment() {
    setSaving(true);
    const supabase = createClient();

    const payload = {
      student_id: studentId,
      personal_id: personalId,
      date: form.date,
      weight: toNumberOrNull(form.weight),
      height: toNumberOrNull(form.height),
      body_fat: toNumberOrNull(form.body_fat),
      neck: toNumberOrNull(form.neck),
      shoulder: toNumberOrNull(form.shoulder),
      chest: toNumberOrNull(form.chest),
      waist: toNumberOrNull(form.waist),
      abdomen: toNumberOrNull(form.abdomen),
      hip: toNumberOrNull(form.hip),
      arm: toNumberOrNull(form.arm),
      thigh: toNumberOrNull(form.thigh),
      calf: toNumberOrNull(form.calf),
      fold_triceps: toNumberOrNull(form.fold_triceps),
      fold_subscapular: toNumberOrNull(form.fold_subscapular),
      fold_suprailiac: toNumberOrNull(form.fold_suprailiac),
      fold_abdominal: toNumberOrNull(form.fold_abdominal),
      fold_chest: toNumberOrNull(form.fold_chest),
      fold_midaxillary: toNumberOrNull(form.fold_midaxillary),
      fold_thigh: toNumberOrNull(form.fold_thigh),
      notes: form.notes.trim() === "" ? null : form.notes,
      photos,
    };

    const { data, error } = await supabase
      .from("assessments")
      .insert(payload)
      .select()
      .single();

    setSaving(false);

    if (error || !data) {
      alert(error?.message ?? "Não foi possível salvar a avaliação.");
      return;
    }

    setAssessments((prev) =>
      [...prev, data as Assessment].sort((a, b) => a.date.localeCompare(b.date)),
    );
    setForm(EMPTY_FORM);
    setPhotos([]);
    setShowForm(false);
  }

  async function handleDeleteAssessment(id: string) {
    if (!confirm("Excluir esta avaliação? Essa ação não pode ser desfeita.")) return;

    const supabase = createClient();
    const { error } = await supabase.from("assessments").delete().eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }

    setAssessments((prev) => prev.filter((a) => a.id !== id));
  }

  const weightChart = assessments
    .filter((a) => a.weight !== null)
    .map((a) => ({ label: formatShortDate(a.date), value: a.weight as number }));
  const bodyFatChart = assessments
    .filter((a) => a.body_fat !== null)
    .map((a) => ({ label: formatShortDate(a.date), value: a.body_fat as number }));
  const waistChart = assessments
    .filter((a) => a.waist !== null)
    .map((a) => ({ label: formatShortDate(a.date), value: a.waist as number }));
  const foldSumChart = assessments
    .map((a) => {
      const vals = [
        a.fold_triceps,
        a.fold_subscapular,
        a.fold_suprailiac,
        a.fold_abdominal,
        a.fold_chest,
        a.fold_midaxillary,
        a.fold_thigh,
      ];
      const anyFilled = vals.some((v) => v !== null);
      if (!anyFilled) return null;
      const sum = vals.reduce((s: number, v) => s + (v ?? 0), 0);
      return { label: formatShortDate(a.date), value: sum };
    })
    .filter((v): v is { label: string; value: number } => v !== null);

  const history = [...assessments].reverse();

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
              <select
                className="input"
                value={sexInput}
                onChange={(e) => setSexInput(e.target.value as Sex)}
              >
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
            <button
              type="button"
              onClick={saveStudentInfo}
              disabled={savingStudentInfo}
              className="btn-primary"
            >
              {savingStudentInfo ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="label">Peso (última avaliação)</p>
          <p className="text-2xl font-bold text-zinc-100">
            {latest?.weight ? `${latest.weight} kg` : "—"}
          </p>
        </div>
        <div className="card p-4">
          <p className="label">% de gordura</p>
          <p className="text-2xl font-bold text-zinc-100">
            {latest?.body_fat ? `${latest.body_fat}%` : "—"}
          </p>
        </div>
        <div className="card p-4">
          <p className="label">IMC</p>
          <p className="text-2xl font-bold text-zinc-100">
            {latestBmi ? latestBmi.toFixed(1) : "—"}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <h2 className="text-lg font-bold tracking-tight">Avaliações físicas</h2>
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
              onChange={(e) => updateField("date", e.target.value)}
            />
          </div>

          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-zinc-300">
            Dados antropométricos
          </h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Peso (kg)</label>
              <input
                className="input"
                inputMode="decimal"
                value={form.weight}
                onChange={(e) => updateField("weight", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Altura (cm)</label>
              <input
                className="input"
                inputMode="decimal"
                value={form.height}
                onChange={(e) => updateField("height", e.target.value)}
              />
            </div>
            <div>
              <label className="label">% gordura (manual)</label>
              <input
                className="input"
                inputMode="decimal"
                value={form.body_fat}
                onChange={(e) => updateField("body_fat", e.target.value)}
              />
            </div>
          </div>

          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-zinc-300">
            Circunferências (cm)
          </h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {CIRCUMFERENCE_FIELDS.map((f) => (
              <div key={f.key as string}>
                <label className="label">{f.label}</label>
                <input
                  className="input"
                  inputMode="decimal"
                  value={form[f.key as keyof FormState] as string}
                  onChange={(e) => updateField(f.key as keyof FormState, e.target.value)}
                />
              </div>
            ))}
          </div>

          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-zinc-300">
            Dobras cutâneas (mm) — protocolo Jackson & Pollock 7 dobras
          </h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {SKINFOLD_FIELDS.map((f) => (
              <div key={f.key as string}>
                <label className="label">{f.label}</label>
                <input
                  className="input"
                  inputMode="decimal"
                  value={form[f.key as keyof FormState] as string}
                  onChange={(e) => updateField(f.key as keyof FormState, e.target.value)}
                />
              </div>
            ))}
          </div>
          <p className="mt-2 text-sm text-zinc-400">
            Soma das dobras: <span className="font-semibold text-zinc-200">{skinfoldSum.toFixed(1)} mm</span>
          </p>
          {estimatedBodyFat !== null && (
            <div className="mt-2 flex items-center gap-3 rounded-xl border border-brand-300/30 bg-brand-300/10 p-3">
              <p className="text-sm text-zinc-200">
                % gordura estimada: <span className="font-bold text-brand-300">{estimatedBodyFat}%</span>
              </p>
              <button type="button" onClick={useEstimatedBodyFat} className="btn-ghost">
                Usar este valor
              </button>
            </div>
          )}

          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-zinc-300">
            Observações
          </h3>
          <textarea
            className="input mt-2 min-h-[80px]"
            value={form.notes}
            onChange={(e) => updateField("notes", e.target.value)}
          />

          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-zinc-300">
            Fotos de progresso
          </h3>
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
                <img
                  key={i}
                  src={url}
                  alt="Foto de progresso"
                  className="h-16 w-16 rounded-lg object-cover"
                />
              ))}
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-ghost">
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveAssessment}
              disabled={saving}
              className="btn-primary"
            >
              {saving ? "Salvando..." : "Salvar avaliação"}
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="card p-4">
          <p className="label">Peso (kg)</p>
          <LineChart data={weightChart} unit="kg" />
        </div>
        <div className="card p-4">
          <p className="label">% de gordura</p>
          <LineChart data={bodyFatChart} unit="%" color="#f59e0b" />
        </div>
        <div className="card p-4">
          <p className="label">Cintura (cm)</p>
          <LineChart data={waistChart} unit="cm" color="#38bdf8" />
        </div>
        <div className="card p-4">
          <p className="label">Soma das dobras (mm)</p>
          <LineChart data={foldSumChart} unit="mm" color="#f472b6" />
        </div>
      </div>

      <h2 className="mt-6 text-lg font-bold tracking-tight">Histórico</h2>
      {history.length === 0 ? (
        <div className="card mt-4 p-10 text-center text-sm text-zinc-400">
          Nenhuma avaliação registrada ainda.
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {history.map((a) => {
            const foldVals = [
              a.fold_triceps,
              a.fold_subscapular,
              a.fold_suprailiac,
              a.fold_abdominal,
              a.fold_chest,
              a.fold_midaxillary,
              a.fold_thigh,
            ];
            const foldSum = foldVals.some((v) => v !== null)
              ? foldVals.reduce((s: number, v) => s + (v ?? 0), 0)
              : null;

            return (
              <div key={a.id} className="card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-zinc-100">
                    {a.date.split("-").reverse().join("/")}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDeleteAssessment(a.id)}
                    className="grid h-8 w-8 place-items-center rounded-lg border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
                    aria-label="Excluir avaliação"
                  >
                    <Trash width={14} height={14} />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {a.weight !== null && <span className="chip">Peso: {a.weight} kg</span>}
                  {a.body_fat !== null && <span className="chip">% gordura: {a.body_fat}%</span>}
                  {a.waist !== null && <span className="chip">Cintura: {a.waist} cm</span>}
                  {foldSum !== null && <span className="chip">Dobras: {foldSum.toFixed(1)} mm</span>}
                </div>
                {a.notes && <p className="mt-2 text-sm text-zinc-400">{a.notes}</p>}
                {a.photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {a.photos.map((url, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={i}
                        src={url}
                        alt="Foto de progresso"
                        className="h-16 w-16 rounded-lg object-cover"
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
