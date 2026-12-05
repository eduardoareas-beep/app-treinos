"use client";

import { useState } from "react";
import { Trash } from "@/components/Icons";
import { BIO_FIELDS, CIRCUMFERENCE_FIELDS, POSTURE_ITEMS, foldSum, protocolLabel } from "@/lib/assessment";
import { formatDateBR, formatDecimal } from "@/lib/format";
import type { Assessment } from "@/lib/types";
import { SKINFOLD_FIELDS } from "@/lib/types";

// Uma avaliação do histórico: resumo em chips e detalhes ao abrir.
export default function AssessmentCard({
  assessment: a,
  onDelete,
}: {
  assessment: Assessment;
  onDelete?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const sum = foldSum(a);
  const circumferences = CIRCUMFERENCE_FIELDS.filter((f) => a[f.key] != null);
  const folds = SKINFOLD_FIELDS.filter((f) => a[f.key] != null);
  const bio = BIO_FIELDS.filter((f) => a[f.key] != null);
  const posture = POSTURE_ITEMS.filter((p) => a.posture?.[p.key]);

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="text-left">
          <p className="font-semibold text-zinc-100">{formatDateBR(a.date)}</p>
          <p className="text-xs text-zinc-500">{open ? "Ocultar detalhes" : "Ver detalhes"}</p>
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(a.id)}
            className="grid h-8 w-8 place-items-center rounded-lg border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
            aria-label="Excluir avaliação"
          >
            <Trash width={14} height={14} />
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {a.weight != null && <span className="chip">Peso: {formatDecimal(a.weight)} kg</span>}
        {a.body_fat != null && <span className="chip">% gordura: {formatDecimal(a.body_fat)}%</span>}
        {a.waist != null && <span className="chip">Cintura: {formatDecimal(a.waist)} cm</span>}
        {a.bio_muscle_kg != null && <span className="chip">Massa muscular: {formatDecimal(a.bio_muscle_kg)} kg</span>}
        {a.vo2max != null && <span className="chip">VO2máx: {formatDecimal(a.vo2max)}</span>}
        {sum != null && <span className="chip">Dobras: {formatDecimal(sum)} mm</span>}
        {posture.length > 0 && <span className="chip">Postura: {posture.length} desvio(s)</span>}
      </div>

      {open && (
        <div className="mt-3 space-y-3 text-sm">
          {circumferences.length > 0 && (
            <Section title="Circunferências (cm)">
              {circumferences.map((f) => (
                <Row key={f.key} label={f.label} value={formatDecimal(a[f.key] as number)} />
              ))}
            </Section>
          )}
          {folds.length > 0 && (
            <Section title={`Dobras cutâneas (mm)${protocolLabel(a) ? ` · ${protocolLabel(a)}` : ""}`}>
              {folds.map((f) => (
                <Row key={f.key} label={f.label} value={formatDecimal(a[f.key] as number)} />
              ))}
            </Section>
          )}
          {bio.length > 0 && (
            <Section title="Bioimpedância">
              {bio.map((f) => (
                <Row key={f.key} label={f.label} value={`${formatDecimal(a[f.key] as number)} ${f.unit}`} />
              ))}
            </Section>
          )}
          {a.vo2max != null && (
            <Section title="Condicionamento">
              <Row
                label="VO2máx"
                value={`${formatDecimal(a.vo2max)} ml/kg/min${
                  a.vo2_method === "cooper" && a.cooper_distance_m
                    ? ` (Cooper: ${formatDecimal(a.cooper_distance_m)} m)`
                    : ""
                }`}
              />
            </Section>
          )}
          {(posture.length > 0 || a.posture_notes) && (
            <Section title="Avaliação postural">
              {posture.map((p) => (
                <Row key={p.key} label={p.label} value={a.posture[p.key] as string} />
              ))}
              {a.posture_notes && <p className="col-span-2 text-zinc-400">{a.posture_notes}</p>}
            </Section>
          )}
        </div>
      )}

      {a.notes && <p className="mt-2 text-sm text-zinc-400">{a.notes}</p>}
      {a.photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {a.photos.map((url, i) => (
            <a key={i} href={url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Foto de progresso" loading="lazy" decoding="async" className="h-16 w-16 rounded-lg object-cover" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-zinc-400">{title}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <span className="text-zinc-400">{label}</span>
      <span className="text-right text-zinc-200">{value}</span>
    </>
  );
}
