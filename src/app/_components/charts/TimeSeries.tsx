import { formatCompactUsd } from "../format";

type Series = {
  values: number[];
  dashed?: boolean;
};

function yTicks(min: number, max: number): number[] {
  const span = max - min || 1;
  return [0, 0.25, 0.5, 0.75, 1].map((part) => min + span * part);
}

export function TimeSeries({
  labels,
  primary,
  compare,
  pending,
  fill = true,
  height = 220,
}: {
  labels: string[];
  primary: Series;
  compare?: Series;
  pending?: Series;
  fill?: boolean;
  height?: number;
}) {
  const width = 720;
  const padL = 56;
  const padR = 16;
  const padT = 12;
  const padB = 28;
  const all = [...primary.values, ...(compare?.values ?? []), ...(pending?.values ?? [])];
  if (labels.length === 0 || primary.values.length === 0) {
    return <p className="empty">还没有可画的点。</p>;
  }

  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const pad = Math.max((rawMax - rawMin) * 0.08, Math.abs(rawMax) * 0.01, 100);
  const min = rawMin - pad;
  const max = rawMax + pad;
  const span = max - min || 1;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const n = Math.max(primary.values.length, compare?.values.length ?? 0, pending?.values.length ?? 0, 1);
  const xFor = (index: number) => padL + (n <= 1 ? innerW / 2 : (index / (n - 1)) * innerW);
  const yFor = (value: number) => padT + innerH - ((value - min) / span) * innerH;

  function linePath(values: number[]) {
    return values
      .map((value, index) => `${index === 0 ? "M" : "L"}${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`)
      .join(" ");
  }

  function areaPath(values: number[]) {
    if (values.length === 0) return "";
    const base = yFor(min);
    const last = values.length - 1;
    const start = `M${xFor(0).toFixed(1)},${base.toFixed(1)}`;
    const mid = values.map((value, index) => `L${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`).join(" ");
    const end = `L${xFor(last).toFixed(1)},${base.toFixed(1)} Z`;
    return `${start} ${mid} ${end}`;
  }

  function dayLabel(index: number): string {
    return labels[index]?.slice(5) ?? String(index + 1).padStart(2, "0");
  }

  function endDot(values: number[] | undefined, className: string) {
    if (!values?.length) return null;
    const last = values.length - 1;
    return <circle className={className} cx={xFor(last)} cy={yFor(values[last] ?? 0)} r="3.5" />;
  }

  const ticks = yTicks(min, max);
  const xLabels = [
    { i: 0, text: dayLabel(0) },
    { i: Math.floor((n - 1) / 2), text: dayLabel(Math.floor((n - 1) / 2)) },
    { i: n - 1, text: dayLabel(n - 1) },
  ].filter((label, index, rows) => rows.findIndex((row) => row.i === label.i) === index);

  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="时间序列图">
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="chart-grid" x1={padL} x2={width - padR} y1={yFor(tick)} y2={yFor(tick)} />
          <text className="chart-label" x={padL - 8} y={yFor(tick) + 4} textAnchor="end">
            {formatCompactUsd(Math.round(tick))}
          </text>
        </g>
      ))}
      {fill ? <path className="chart-fill" d={areaPath(primary.values)} /> : null}
      {compare ? <path className="chart-line chart-line-compare" d={linePath(compare.values)} fill="none" /> : null}
      {pending ? <path className="chart-line chart-line-secondary" d={linePath(pending.values)} fill="none" /> : null}
      <path className="chart-line" d={linePath(primary.values)} fill="none" />
      {endDot(compare?.values, "chart-dot chart-dot-compare")}
      {endDot(primary.values, "chart-dot")}
      {xLabels.map((label) => (
        <text key={`${label.i}-${label.text}`} className="chart-label" x={xFor(label.i)} y={height - 8} textAnchor="middle">
          {label.text}
        </text>
      ))}
    </svg>
  );
}
