"use client";

export type Point = { label: string; value: number };

export default function LineChart({
  data,
  unit = "",
  color = "var(--chart-brand)",
  height = 160,
}: {
  data: Point[];
  unit?: string;
  color?: string;
  height?: number;
}) {
  if (data.length === 0)
    return (
      <div className="grid h-32 place-items-center text-sm text-zinc-500">
        Sem dados suficientes.
      </div>
    );

  const w = 320;
  const h = height;
  const padX = 34;
  const padY = 18;
  const values = data.map((d) => d.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const range = max - min;
  const stepX = data.length > 1 ? (w - padX * 2) / (data.length - 1) : 0;
  const x = (i: number) => padX + i * stepX;
  const y = (v: number) => padY + (1 - (v - min) / range) * (h - padY * 2);

  const line = data.map((d, i) => `${x(i)},${y(d.value)}`).join(" ");
  const area = `${padX},${h - padY} ${line} ${x(data.length - 1)},${h - padY}`;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ minWidth: 280 }}>
        {[0, 0.5, 1].map((t) => {
          const gy = padY + t * (h - padY * 2);
          const val = max - t * range;
          return (
            <g key={t}>
              <line x1={padX} y1={gy} x2={w - padX} y2={gy} className="stroke-ink-700" strokeWidth={1} />
              <text x={4} y={gy + 3} className="fill-zinc-500" fontSize={9}>
                {val.toFixed(range < 10 ? 1 : 0)}
              </text>
            </g>
          );
        })}
        {data.length > 1 && <polygon points={area} style={{ fill: color }} opacity={0.12} />}
        {data.length > 1 && (
          <polyline points={line} fill="none" style={{ stroke: color }} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {data.map((d, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(d.value)} r={3.5} style={{ fill: color }} />
            <text x={x(i)} y={h - 4} className="fill-zinc-500" fontSize={8} textAnchor="middle">
              {d.label}
            </text>
          </g>
        ))}
      </svg>
      {unit && <p className="mt-1 text-center text-xs text-zinc-500">em {unit}</p>}
    </div>
  );
}
