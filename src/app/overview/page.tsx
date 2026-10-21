"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RunwayMeter, ShareBar } from "../_components/charts/Share";
import { TimeSeries } from "../_components/charts/TimeSeries";
import { SyncButton } from "../_components/SyncButton";
import { deltaClass, formatPct, formatSignedUsd, formatUsd } from "../_components/format";

type SeriesRange = "1w" | "1m" | "max";

type Overview = {
  connected: boolean;
  freshness: { last_synced_at: string | null };
  alerts: Array<{ id: string; message: string; href: string }>;
  stats: {
    cash_total_cents: number;
    liquid_net_worth_cents: number;
    credit_debt_cents: number;
    net_worth_delta_cents: number | null;
    net_worth_delta_pct: number | null;
    delta_window: "7d" | "since_first" | null;
  };
  runway: {
    status: "ready" | "accumulating" | "no_spend";
    months: number | null;
    avg_living_spend_cents: number | null;
  };
  net_worth_series: Array<{ date: string; liquid_net_worth_cents: number }>;
  accounts: {
    cash: Array<{
      id: string;
      name: string;
      institution_name: string | null;
      mask: string | null;
      balance_cents: number;
    }>;
    credit: Array<{
      id: string;
      name: string;
      mask: string | null;
      balance_cents: number;
    }>;
    other: Array<{
      id: string;
      name: string;
      balance_cents: number;
    }>;
  };
};

function addDays(iso: string, delta: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, (day ?? 1) + delta));
  return date.toISOString().slice(0, 10);
}

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seriesRange, setSeriesRange] = useState<SeriesRange>("1m");

  async function load() {
    const res = await fetch("/api/overview");
    const json = (await res.json()) as Overview & { message?: string };
    if (!res.ok) {
      setError(json.message ?? "无法加载总理财。若刚改过数据库结构，重启一次 npm run dev。");
      return;
    }
    setData(json);
  }

  useEffect(() => {
    void load();
  }, []);

  const chartPoints = useMemo(() => {
    if (!data) return [];
    if (seriesRange === "max" || data.net_worth_series.length === 0) return data.net_worth_series;
    const latest = data.net_worth_series.at(-1)?.date;
    if (!latest) return data.net_worth_series;
    const start = addDays(latest, seriesRange === "1w" ? -6 : -29);
    return data.net_worth_series.filter((point) => point.date >= start);
  }, [data, seriesRange]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="empty">加载中…</p>;

  const maxCash = Math.max(1, ...data.accounts.cash.map((account) => account.balance_cents));
  const pairMax = Math.max(1, data.stats.cash_total_cents, data.stats.credit_debt_cents);
  const deltaCents = data.stats.net_worth_delta_cents;
  const deltaPct = formatPct(data.stats.net_worth_delta_pct);
  const deltaLabel =
    data.stats.delta_window === "7d" ? "近 7 天" : data.stats.delta_window === "since_first" ? "自首次快照" : null;
  const cashParts = data.accounts.cash.map((account, index) => ({
    key: account.id,
    label: account.name,
    cents: account.balance_cents,
    color: ["#1f4d3a", "#3d5a6c", "#6b5344", "#5c4a7a"][index % 4] ?? "#1f4d3a",
  }));

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>总理财</h1>
          <p className="lede">
            存量：钱在哪、能撑多久。不管这个月花了多少。
            {data.freshness.last_synced_at
              ? ` · 上次同步 ${new Date(data.freshness.last_synced_at).toLocaleString()}`
              : " · 尚未同步"}
          </p>
        </div>
        {data.connected ? <SyncButton onSynced={() => void load()} /> : null}
      </div>

      {data.alerts
        .filter((alert) => alert.id === "no_bank" || alert.id === "never_synced" || alert.id === "stale_sync")
        .map((alert) => (
          <div className="alert" key={alert.id}>
            {alert.message} <Link href={alert.href}>去处理</Link>
          </div>
        ))}

      <section className="card">
        <div className="viz-head">
          <div>
            <div className="stat-label">流动净资产</div>
            <div className="stat-value">{formatUsd(data.stats.liquid_net_worth_cents)}</div>
            {deltaCents != null && deltaLabel ? (
              <p className={`stat-sub ${deltaClass(deltaCents)}`}>
                {deltaLabel} {formatSignedUsd(deltaCents)}
                {deltaPct ? ` · ${deltaPct}` : ""}
              </p>
            ) : (
              <p className="stat-sub">同步几次之后才会有涨跌。</p>
            )}
          </div>
          <div className="tabs" role="tablist" aria-label="净资产区间">
            {(
              [
                ["1w", "1W"],
                ["1m", "1M"],
                ["max", "MAX"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="tab"
                data-active={seriesRange === value}
                onClick={() => setSeriesRange(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <TimeSeries
          labels={chartPoints.map((point) => point.date)}
          primary={{ values: chartPoints.map((point) => point.liquid_net_worth_cents) }}
        />
        <p className="muted">纵轴贴着实际区间，不从 $0 起。只画同步记下的点。</p>
      </section>

      <section className="grid-2" style={{ marginTop: 12 }}>
        <article className="card">
          <div className="stat-label">现金跑道</div>
          <div className="stat-value">
            {data.runway.status === "ready" && data.runway.months != null
              ? `${data.runway.months.toFixed(1)} 个月`
              : "还在积累"}
          </div>
          <RunwayMeter months={data.runway.months} status={data.runway.status} />
          <p className="stat-sub">
            {data.runway.status === "ready" && data.runway.avg_living_spend_cents != null
              ? `按近 3 个完整月平均生活支出 ${formatUsd(data.runway.avg_living_spend_cents)} · 刻度到 12 个月`
              : data.runway.status === "no_spend"
                ? "近 3 个完整月没有生活支出"
                : "需要 3 个完整月的流水才估算"}
          </p>
        </article>
        <article className="card">
          <div className="stat-label">现金对欠款</div>
          <div className="stat-value">{formatUsd(data.stats.cash_total_cents)}</div>
          <div className="pair-bars">
            <div className="pair-row">
              <span>现金</span>
              <div className="bar">
                <span style={{ width: `${Math.round((data.stats.cash_total_cents / pairMax) * 100)}%` }} />
              </div>
              <span className="num">{formatUsd(data.stats.cash_total_cents)}</span>
            </div>
            <div className="pair-row">
              <span>信用卡</span>
              <div className="bar bar-debt">
                <span style={{ width: `${Math.round((data.stats.credit_debt_cents / pairMax) * 100)}%` }} />
              </div>
              <span className="num">{formatUsd(data.stats.credit_debt_cents)}</span>
            </div>
          </div>
          <p className="stat-sub">两条尺同一刻度。欠款不混进现金堆。净额 = 现金 − 信用卡。</p>
        </article>
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>钱在哪</h2>
        <p className="lede">存款账户的构成。条越长，占现金堆的份额越大。</p>
        {data.accounts.cash.length === 0 ? (
          <p className="empty">
            还没有连接银行。去 <Link href="/accounts">账户</Link> 用 Plaid 授权 BoA。
          </p>
        ) : (
          <>
            <ShareBar parts={cashParts} />
            {data.accounts.cash.map((account) => (
              <div className="cat-row" key={account.id}>
                <span>
                  {account.name}
                  {account.mask ? ` · ${account.mask}` : ""}
                  <div className="muted">{account.institution_name ?? "Plaid"}</div>
                </span>
                <div className="bar">
                  <span style={{ width: `${Math.round((account.balance_cents / maxCash) * 100)}%` }} />
                </div>
                <span className="num">{formatUsd(account.balance_cents)}</span>
              </div>
            ))}
          </>
        )}
      </section>

      {data.accounts.credit.length > 0 ? (
        <section className="card" style={{ marginTop: 12 }}>
          <h2>短期负债</h2>
          <table>
            <thead>
              <tr>
                <th>账户</th>
                <th className="num">欠款</th>
              </tr>
            </thead>
            <tbody>
              {data.accounts.credit.map((account) => (
                <tr key={account.id}>
                  <td>
                    {account.name}
                    {account.mask ? ` · ${account.mask}` : ""}
                  </td>
                  <td className="num">{formatUsd(account.balance_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {data.accounts.other.length > 0 ? (
        <section className="card" style={{ marginTop: 12 }}>
          <h2>其他账户</h2>
          <table>
            <tbody>
              {data.accounts.other.map((account) => (
                <tr key={account.id}>
                  <td>{account.name}</td>
                  <td className="num">{formatUsd(account.balance_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <p className="muted" style={{ marginTop: 16 }}>
        这个月花得对不对，去 <Link href="/month">每月分析</Link>。
      </p>
    </main>
  );
}
