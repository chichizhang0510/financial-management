"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { DailyBars, ShareBar } from "../_components/charts/Share";
import { TimeSeries } from "../_components/charts/TimeSeries";
import { categoryInk } from "../_components/charts/palette";
import { SyncButton } from "../_components/SyncButton";
import {
  categoryLabel,
  formatDate,
  formatPct,
  formatSignedUsd,
  formatUsd,
  spendDeltaClass,
} from "../_components/format";

type AnalysisRange = "this_month" | "last_30" | "last_90";

type MonthView = {
  range: AnalysisRange;
  month: string;
  start_date: string;
  end_date: string;
  connected: boolean;
  freshness: { last_synced_at: string | null };
  stats: {
    spent_cents: number;
    prior_spent_cents: number;
    delta_cents: number;
    delta_pct: number | null;
    pending_cents: number;
    floor_cents: number;
    discretionary_cents: number;
    bills_cents: number;
    subscriptions_cents: number;
    fees_cents: number;
    elapsed_days: number;
    days_in_month: number;
  };
  spend_series: {
    dates: string[];
    cumulative_spent_cents: number[];
    pending_cumulative_cents: number[];
    prior_cumulative_spent_cents: number[];
  };
  spend_by_category: Array<{
    category: string;
    spent_cents: number;
    prior_cents: number;
    delta_cents: number;
  }>;
  pending_transactions: Array<{ id: string; date: string; name: string; amount_cents: number }>;
  bills: Array<{ id: string; name: string; amount_cents: number }>;
  subscriptions: Array<{ id: string; name: string; amount_cents: number }>;
  merchants: Array<{ name: string; spent_cents: number }>;
  transfers: Array<{ id: string; date: string; name: string; amount_cents: number }>;
  fees: Array<{ id: string; date: string; name: string; amount_cents: number }>;
  anomalies: Array<{ id: string; message: string; amount_cents: number; date: string }>;
  recent_transactions: Array<{
    id: string;
    date: string;
    name: string;
    merchant_name: string | null;
    amount_cents: number;
    category: string;
    posted: boolean;
  }>;
};

const RANGE_LABELS: Record<AnalysisRange, string> = {
  this_month: "本月",
  last_30: "近 30 天",
  last_90: "近 90 天",
};

function toDaily(cumulative: number[]): number[] {
  return cumulative.map((value, index) => value - (cumulative[index - 1] ?? 0));
}

function MonthClient() {
  const searchParams = useSearchParams();
  const month = searchParams.get("month") ?? "";
  const range = (searchParams.get("range") as AnalysisRange | null) ?? "this_month";
  const [data, setData] = useState<MonthView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [annual, setAnnual] = useState(false);

  async function load() {
    const params = new URLSearchParams();
    params.set("range", range);
    if (month) params.set("month", month);
    const res = await fetch(`/api/month?${params.toString()}`);
    const json = (await res.json()) as MonthView & { message?: string };
    if (!res.ok) {
      setError(json.message ?? "无法加载每月分析。");
      return;
    }
    setData(json);
  }

  useEffect(() => {
    void load();
  }, [month, range]);

  const dailyPending = useMemo(
    () => (data ? toDaily(data.spend_series.pending_cumulative_cents) : []),
    [data],
  );
  const dailyPosted = useMemo(() => {
    if (!data) return [];
    const total = toDaily(data.spend_series.cumulative_spent_cents);
    return total.map((value, index) => Math.max(0, value - (dailyPending[index] ?? 0)));
  }, [data, dailyPending]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="empty">加载中…</p>;

  const scale = annual ? 12 : 1;
  const maxCategory = Math.max(
    1,
    ...data.spend_by_category.flatMap((row) => [row.spent_cents, row.prior_cents]),
  );
  const maxMerchant = Math.max(1, ...data.merchants.map((row) => row.spent_cents));
  const comparePct = formatPct(data.stats.delta_pct);
  const txHref = (category?: string) => {
    const params = new URLSearchParams();
    if (data.range === "this_month") params.set("month", data.month);
    else {
      params.set("from", data.start_date);
      params.set("to", data.end_date);
    }
    if (category) params.set("category", category);
    return `/transactions?${params.toString()}`;
  };
  const categoryParts = data.spend_by_category.map((row) => ({
    key: row.category,
    label: categoryLabel(row.category),
    cents: row.spent_cents,
    color: categoryInk(row.category),
  }));

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>每月分析</h1>
          <p className="lede">
            {formatDate(data.start_date)} – {formatDate(data.end_date)}
            {data.range === "this_month" ? ` · 第 ${data.stats.elapsed_days} / ${data.stats.days_in_month} 天` : ""}
            {data.freshness.last_synced_at
              ? ` · 上次同步 ${new Date(data.freshness.last_synced_at).toLocaleString()}`
              : ""}
          </p>
        </div>
        <div className="row">
          {data.range === "this_month" ? (
            <label className="field">
              月份
              <input
                type="month"
                defaultValue={data.month}
                onChange={(event) => {
                  window.location.href = `/month?range=this_month&month=${event.target.value}`;
                }}
              />
            </label>
          ) : null}
          {data.connected ? <SyncButton onSynced={() => void load()} /> : null}
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="分析区间">
        {(
          [
            ["this_month", "本月"],
            ["last_30", "近 30 天"],
            ["last_90", "近 90 天"],
          ] as const
        ).map(([value, label]) => (
          <a key={value} className="tab" data-active={data.range === value} href={rangeHref(value, month)}>
            {label}
          </a>
        ))}
      </div>

      {!data.connected ? (
        <div className="alert">
          先在 <Link href="/accounts">账户</Link> 用 Plaid 连银行，才有月度分析。
        </div>
      ) : null}

      <section className="card">
        <div className="compare-head">
          <div>
            <div className="stat-label">{RANGE_LABELS[data.range]}</div>
            <div className="stat-value">{formatUsd(data.stats.spent_cents)}</div>
            <p className={`stat-sub ${spendDeltaClass(data.stats.delta_cents)}`}>
              较上期 {formatSignedUsd(data.stats.delta_cents)}
              {comparePct ? ` · ${comparePct}` : data.stats.prior_spent_cents === 0 ? " · 上期为 0" : ""}
            </p>
          </div>
          <div>
            <div className="stat-label">待入账</div>
            <div className="stat-value stat-value-pending">{formatUsd(data.stats.pending_cents)}</div>
            <p className="stat-sub">已计入上面。琥珀柱/虚线是还没定稿的部分。</p>
          </div>
          <div>
            <div className="stat-label">上期已入账</div>
            <div className="stat-value stat-value-muted">{formatUsd(data.stats.prior_spent_cents)}</div>
            <p className="stat-sub">同一天序叠画，不是整月对整月。</p>
          </div>
        </div>
        <TimeSeries
          labels={data.spend_series.dates}
          primary={{ values: data.spend_series.cumulative_spent_cents }}
          compare={{ values: data.spend_series.prior_cumulative_spent_cents }}
          pending={{ values: data.spend_series.pending_cumulative_cents, dashed: true }}
        />
        <div className="legend-row">
          <span>
            <i className="swatch" style={{ background: "var(--ink)" }} /> 本期累计
          </span>
          <span>
            <i className="swatch" style={{ background: "#b9b1a4" }} /> 上期累计
          </span>
          <span className="legend-dash">待入账累计</span>
        </div>
        <p className="muted">上图累计含待入账。下图墨柱已入账，琥珀柱待入账。</p>
        <DailyBars values={dailyPosted} pending={dailyPending} />
        {data.pending_transactions.length > 0 ? (
          <table>
            <tbody>
              {data.pending_transactions.map((row) => (
                <tr key={row.id}>
                  <td>
                    {formatDate(row.date)} · {row.name}
                    <span className="pending">pending</span>
                  </td>
                  <td className="num">{formatUsd(row.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>

      <section className="grid-2" style={{ marginTop: 12 }}>
        <article className="card">
          <div className="viz-head">
            <div>
              <div className="stat-label">支出结构</div>
              <div className="stat-value">{formatUsd((data.stats.floor_cents + data.stats.discretionary_cents) * scale)}</div>
            </div>
            <div className="tabs">
              <button type="button" className="tab" data-active={!annual} onClick={() => setAnnual(false)}>
                按月
              </button>
              <button type="button" className="tab" data-active={annual} onClick={() => setAnnual(true)}>
                按年
              </button>
            </div>
          </div>
          <ShareBar
            parts={[
              { key: "bills", label: "账单", cents: data.stats.bills_cents * scale, color: "#6b5344" },
              { key: "subs", label: "订阅", cents: data.stats.subscriptions_cents * scale, color: "#5c4a7a" },
              { key: "cut", label: "可砍", cents: Math.max(0, data.stats.discretionary_cents) * scale, color: "#1f4d3a" },
            ]}
          />
          <div className="legend-row">
            <span>
              <i className="swatch" style={{ background: "#6b5344" }} /> 账单 {formatUsd(data.stats.bills_cents * scale)}
            </span>
            <span>
              <i className="swatch" style={{ background: "#5c4a7a" }} /> 订阅 {formatUsd(data.stats.subscriptions_cents * scale)}
            </span>
            <span>
              <i className="swatch" style={{ background: "#1f4d3a" }} /> 可砍 {formatUsd(data.stats.discretionary_cents * scale)}
            </span>
          </div>
          <p className="stat-sub">{annual ? "年视图只是 ×12，不是识别出的年费。" : "可砍 = 生活支出 − 账单 − 订阅。"}</p>
          {data.bills.length + data.subscriptions.length > 0 ? (
            <table>
              <tbody>
                {data.bills.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.name}
                      <div className="muted">账单 · 住房</div>
                    </td>
                    <td className="num">{formatUsd(row.amount_cents * scale)}</td>
                  </tr>
                ))}
                {data.subscriptions.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.name}
                      <div className="muted">订阅</div>
                    </td>
                    <td className="num">{formatUsd(row.amount_cents * scale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty">这段时间没有账单或订阅。</p>
          )}
        </article>
        <article className="card">
          <div className="stat-label">银行手续费 / 利息</div>
          <div className="stat-value">{formatUsd(data.stats.fees_cents)}</div>
          {data.fees.length === 0 ? (
            <p className="stat-sub">年费、透支、ATM、滞纳金、利息支出。水电和订阅不算。</p>
          ) : (
            <table>
              <tbody>
                {data.fees.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td className="num">{formatUsd(row.amount_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <div className="viz-head">
          <h2>分类支出</h2>
          <div className="stat-value">{formatUsd(data.stats.spent_cents)}</div>
        </div>
        {data.spend_by_category.length === 0 ? (
          <p className="empty">这段时间还没有计入生活支出的流水。</p>
        ) : (
          <>
            <ShareBar parts={categoryParts} />
            {data.spend_by_category.map((row) => (
              <Link className="cat-row cat-link" key={row.category} href={txHref(row.category)}>
                <span>
                  <i className="swatch" style={{ background: categoryInk(row.category) }} />
                  {categoryLabel(row.category)}
                </span>
                <div className="compare-bars">
                  <div className="bar">
                    <span
                      style={{
                        width: `${Math.round((row.spent_cents / maxCategory) * 100)}%`,
                        background: categoryInk(row.category),
                      }}
                    />
                  </div>
                  <div className="bar bar-ghost">
                    <span style={{ width: `${Math.round((row.prior_cents / maxCategory) * 100)}%` }} />
                  </div>
                </div>
                <span className="num">
                  {formatUsd(row.spent_cents)}
                  <div className={`muted ${spendDeltaClass(row.delta_cents)}`}>{formatSignedUsd(row.delta_cents)}</div>
                </span>
              </Link>
            ))}
            <p className="muted">色条含待入账，浅条是上期。点分类可看流水。</p>
          </>
        )}
      </section>

      {data.merchants.length > 0 ? (
        <section className="card" style={{ marginTop: 12 }}>
          <h2>支出最多的商户</h2>
          {data.merchants.map((row) => (
            <div className="cat-row" key={row.name}>
              <span>{row.name}</span>
              <div className="bar">
                <span style={{ width: `${Math.round((row.spent_cents / maxMerchant) * 100)}%` }} />
              </div>
              <span className="num">{formatUsd(row.spent_cents)}</span>
            </div>
          ))}
        </section>
      ) : null}

      {data.transfers.length > 0 ? (
        <section className="card" style={{ marginTop: 12 }}>
          <h2>Zelle / 转账</h2>
          <table>
            <tbody>
              {data.transfers.map((row) => (
                <tr key={row.id}>
                  <td>
                    {formatDate(row.date)} · {row.name}
                  </td>
                  <td className="num">{formatUsd(row.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {data.anomalies.length > 0 ? (
        <section className="card" style={{ marginTop: 12 }}>
          <h2>异常</h2>
          <table>
            <tbody>
              {data.anomalies.map((row) => (
                <tr key={row.id}>
                  <td>
                    {formatDate(row.date)} · {row.message}
                  </td>
                  <td className="num">{formatUsd(row.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="card" style={{ marginTop: 12 }}>
        <h2>流水摘录</h2>
        {data.recent_transactions.length === 0 ? (
          <p className="empty">同步之后会按区间显示。</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>商户</th>
                <th>分类</th>
                <th className="num">金额</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_transactions.map((tx) => (
                <tr key={tx.id}>
                  <td>{formatDate(tx.date)}</td>
                  <td>
                    {tx.merchant_name ?? tx.name}
                    {!tx.posted ? <span className="pending">pending</span> : null}
                  </td>
                  <td>{categoryLabel(tx.category)}</td>
                  <td className="num">{formatUsd(tx.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted" style={{ marginTop: 12 }}>
          <Link href={txHref()}>查看该区间全部流水</Link>
        </p>
      </section>
    </main>
  );
}

function rangeHref(range: AnalysisRange, month: string) {
  const params = new URLSearchParams({ range });
  if (range === "this_month" && month) params.set("month", month);
  return `/month?${params.toString()}`;
}

export default function MonthPage() {
  return (
    <Suspense fallback={<p className="empty">加载中…</p>}>
      <MonthClient />
    </Suspense>
  );
}
