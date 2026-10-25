"use client";

import LineChart from "@/components/LineChart";
import { assessmentCharts } from "@/lib/assessment";
import type { Assessment } from "@/lib/types";

// Gráficos de evolução das avaliações (lista em ordem cronológica).
export default function AssessmentCharts({ assessments }: { assessments: Assessment[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {assessmentCharts(assessments).map((c) => (
        <div key={c.title} className="card p-4">
          <p className="label">{c.title}</p>
          <LineChart data={c.data} unit={c.unit} color={c.color} />
        </div>
      ))}
    </div>
  );
}
