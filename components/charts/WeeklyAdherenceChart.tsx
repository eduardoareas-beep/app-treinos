"use client";

import { useState } from "react";
import { formatShort } from "@/lib/dates";
import { PORTFOLIO_STATUSES, type PortfolioStatus, type PortfolioWeek } from "@/lib/charts";
import { STATUS_INFO } from "@/lib/adherence";

// Mesmas cores do STATUS_INFO, em hex para o SVG.
const FILL: Record<PortfolioStatus, string> = {
  em_dia: "var(--chart-brand)",
  atencao: "#fcd34d",
  em_risco: "#fb923c",
  sumido: "#ef4444",
};

const W = 340;
const H = 190;
const PAD_L = 22;
const PAD_R = 30;
const PAD_T = 12;
const PAD_B = 22;

// Barras empilhadas por status (nº de alunos) + linha do % em dia (eixo da direita).
export default function WeeklyAdherenceChart({ weeks }: { weeks: PortfolioWeek[] }) {
  const [selected, setSelected] = useState(weeks.length - 1);
  const maxTotal = Math.max(1, ...weeks.map((w) => w.total));
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const slot = plotW / weeks.length;
  const barW = Math.min(18, slot * 0.6);
  const xMid = (i: number) => PAD_L + slot * i + slot / 2;
  const yCount = (n: number) => PAD_T + plotH - (n / maxTotal) * plotH;
  const yPct = (p: number) => PAD_T + plotH - (p / 100) * plotH;

  const linePts = weeks
    .map((w, i) => (w.pctEmDia == null ? null : `${xMid(i)},${yPct(w.pctEmDia)}`))
    .filter(Boolean)
    .join(" ");

  const last = weeks[weeks.length - 1];
  const base = weeks[weeks.length - 5];
  const delta = last?.pctEmDia != null && base?.pctEmDia != null ? last.pctEmDia - base.pctEmDia : null;
  const sel = weeks[selected];

  return (
    <div>
      <p className="text-sm text-zinc-300">
        % em dia: <span className="font-bold text-brand-300">{last?.pctEmDia ?? "—"}%</span>
        {delta != null && (
          <span className="text-zinc-400">
            {" "}
            ({delta > 0 ? "↑" : delta < 0 ? "↓" : "="} {Math.abs(delta)} ponto{Math.abs(delta) === 1 ? "" : "s"} em 4
            semanas)
          </span>
        )}
      </p>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Adesão da carteira por semana">
        {[0, 0.5, 1].map((t) => {
          const gy = PAD_T + t * plotH;
          return (
            <g key={t}>
              <line x1={PAD_L} y1={gy} x2={W - PAD_R} y2={gy} className="stroke-ink-700" strokeWidth={1} />
              <text x={PAD_L - 4} y={gy + 3} className="fill-zinc-500" fontSize={8} textAnchor="end">
                {Math.round(maxTotal * (1 - t))}
              </text>
              <text x={W - PAD_R + 4} y={gy + 3} className="fill-zinc-500" fontSize={8}>
                {Math.round(100 * (1 - t))}%
              </text>
            </g>
          );
        })}

        {weeks.map((w, i) => {
          let acc = 0;
          return (
            <g key={w.weekStart} onClick={() => setSelected(i)} onMouseEnter={() => setSelected(i)} className="cursor-pointer">
              {/* área de toque da semana inteira */}
              <rect x={PAD_L + slot * i} y={PAD_T} width={slot} height={plotH} fill="transparent" />
              {i === selected && (
                <rect x={PAD_L + slot * i + 1} y={PAD_T} width={slot - 2} height={plotH} className="fill-zinc-100" opacity={0.06} rx={3} />
              )}
              {PORTFOLIO_STATUSES.map((st) => {
                const n = w.counts[st];
                if (!n) return null;
                const y0 = yCount(acc);
                acc += n;
                const y1 = yCount(acc);
                return (
                  <rect
                    key={st}
                    x={xMid(i) - barW / 2}
                    y={y1}
                    width={barW}
                    height={Math.max(0, y0 - y1 - 1)}
                    style={{ fill: FILL[st] }}
                    opacity={w.partial ? 0.55 : 0.85}
                    rx={2}
                  />
                );
              })}
              {(i % 2 === weeks.length % 2 || i === weeks.length - 1) && (
                <text x={xMid(i)} y={H - 6} className="fill-zinc-500" fontSize={7.5} textAnchor="middle">
                  {w.partial ? "agora" : formatShort(w.weekStart)}
                </text>
              )}
            </g>
          );
        })}

        {linePts.includes(" ") && (
          <polyline points={linePts} fill="none" className="stroke-zinc-200" strokeWidth={1.8} strokeLinejoin="round" pointerEvents="none" />
        )}
        {weeks.map((w, i) =>
          w.pctEmDia == null ? null : (
            <circle key={w.weekStart} cx={xMid(i)} cy={yPct(w.pctEmDia)} r={2.5} className="fill-zinc-200" pointerEvents="none" />
          ),
        )}
      </svg>

      {sel && (
        <p className="mt-1 text-xs text-zinc-400">
          {sel.partial ? "Esta semana (até hoje)" : `Semana de ${formatShort(sel.weekStart)}`} ·{" "}
          {sel.total === 0
            ? "nenhum aluno com ficha ativa"
            : `${sel.total} aluno${sel.total === 1 ? "" : "s"} · ` +
              PORTFOLIO_STATUSES.filter((st) => sel.counts[st])
                .map((st) =>
                  st === "em_dia"
                    ? `${sel.counts[st]} em dia (${sel.pctEmDia}%)`
                    : `${sel.counts[st]} ${STATUS_INFO[st].label.toLowerCase()}`,
                )
                .join(", ")}
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-400">
        {PORTFOLIO_STATUSES.map((st) => (
          <span key={st} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: FILL[st] }} />
            {STATUS_INFO[st].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3 bg-zinc-200" />% em dia
        </span>
      </div>
    </div>
  );
}
