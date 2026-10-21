import { formatCompactUsd } from "../format";

export function DailyBars({
  values,
  pending,
  height = 56,
}: {
  values: number[];
  pending?: number[];
  height?: number;
}) {
  const width = 720;
  const padL = 56;
  const padR = 16;
  const n = Math.max(values.length, pending?.length ?? 0);
  const totals = Array.from({ length: n }, (_, index) => (values[index] ?? 0) + (pending?.[index] ?? 0));
  const max = Math.max(1, ...totals);
  const innerW = width - padL - padR;
  const barW = Math.max(1.5, innerW / Math.max(n, 1) - (n > 40 ? 0.4 : 1.2));
  const xFor = (index: number) => padL + (n <= 1 ? innerW / 2 : (index / (n - 1)) * innerW);
  const hFor = (cents: number) => (cents / max) * (height - 8);

  if (n === 0) return null;

  return (
    <svg className="chart chart-daily" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="每日支出">
      {totals.map((total, index) => {
        const postedH = hFor(values[index] ?? 0);
        const pendingH = hFor(pending?.[index] ?? 0);
        const x = xFor(index) - barW / 2;
        return (
          <g key={index}>
            {postedH > 0 ? (
              <rect
                className="chart-daily-bar"
                x={x}
                y={height - 4 - postedH}
                width={barW}
                height={Math.max(1.5, postedH)}
              />
            ) : null}
            {pendingH > 0 ? (
              <rect
                className="chart-daily-pending"
                x={x}
                y={height - 4 - postedH - pendingH}
                width={barW}
                height={Math.max(1.5, pendingH)}
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

export function ShareBar({
  parts,
}: {
  parts: Array<{ key: string; label: string; cents: number; color: string }>;
}) {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.cents), 0);
  if (total <= 0) return <p className="empty">没有可拆的金额。</p>;

  return (
    <div className="share-bar" aria-label="构成">
      {parts
        .filter((part) => part.cents > 0)
        .map((part) => (
          <span
            key={part.key}
            title={`${part.label} ${formatCompactUsd(part.cents)}`}
            style={{ width: `${(part.cents / total) * 100}%`, background: part.color }}
          />
        ))}
    </div>
  );
}

export function RunwayMeter({
  months,
  status,
}: {
  months: number | null;
  status: "ready" | "accumulating" | "no_spend";
}) {
  const marks = [0, 3, 6, 12];
  const capped = Math.min(Math.max(months ?? 0, 0), 12);
  const ready = status === "ready" && months != null;

  return (
    <div className="runway">
      <div className="runway-track">
        <span className="runway-fill" style={{ width: ready ? `${(capped / 12) * 100}%` : "0%" }} />
        {marks.map((mark) => (
          <i key={mark} className="runway-mark" style={{ left: `${(mark / 12) * 100}%` }} />
        ))}
      </div>
      <div className="runway-legend">
        <span>0</span>
        <span>3 个月</span>
        <span>6 个月</span>
        <span>12 个月</span>
      </div>
    </div>
  );
}
