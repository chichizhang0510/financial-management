"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ALL_CATEGORIES } from "@/domain/category";
import { CategorySelect } from "../_components/CategorySelect";
import { categoryLabel, formatDate, formatUsd } from "../_components/format";
import { SyncButton } from "../_components/SyncButton";

type TxPayload = {
  month: string;
  transactions: Array<{
    id: string;
    date: string;
    name: string;
    merchant_name: string | null;
    amount_cents: number;
    category: string;
    posted: boolean;
    excluded: boolean;
    source: string;
    tag_source: "agent" | "user" | null;
    category_source: "rule" | "model" | "human" | "undetermined";
    category_confidence: number | null;
    review_flag: "low_confidence" | "invalid_model_output" | "undetermined" | null;
  }>;
};

function TransactionsClient() {
  const searchParams = useSearchParams();
  const initialMonth = searchParams.get("month") ?? "";
  const [month, setMonth] = useState(initialMonth);
  const [from, setFrom] = useState(searchParams.get("from") ?? "");
  const [to, setTo] = useState(searchParams.get("to") ?? "");
  const [category, setCategory] = useState(searchParams.get("category") ?? "");
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [data, setData] = useState<TxPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function retag(id: string, category: string) {
    const res = await fetch(`/api/transactions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category }),
    });
    const json = (await res.json()) as { message?: string };
    if (!res.ok) {
      setError(json.message ?? "无法改分类。");
      return;
    }
    await load();
  }

  async function load(next = { month, from, to, category, q, pendingOnly }) {
    const params = new URLSearchParams();
    if (next.from && next.to) {
      params.set("from", next.from);
      params.set("to", next.to);
    } else if (next.month) {
      params.set("month", next.month);
    }
    if (next.category) params.set("category", next.category);
    if (next.q) params.set("q", next.q);
    if (next.pendingOnly) params.set("pending", "1");
    const res = await fetch(`/api/transactions?${params.toString()}`);
    const json = (await res.json()) as TxPayload & { message?: string };
    if (!res.ok) {
      setError(json.message ?? "无法加载流水。");
      return;
    }
    setData(json);
    if (!next.month) setMonth(json.month);
  }

  useEffect(() => {
    void load();
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="empty">加载中…</p>;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>流水</h1>
          <p className="lede">同步或导入时自动分类。只有拿不准的会标出来，改过的不会被盖掉。</p>
        </div>
        <SyncButton onSynced={() => void load()} />
      </div>

      <form
        className="card row"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label className="field">
          月份
          <input
            type="month"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              setFrom("");
              setTo("");
            }}
          />
        </label>
        <label className="field">
          分类
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">全部</option>
            {ALL_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {categoryLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          搜索
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="商户或名称" />
        </label>
        <label className="field">
          <span>待入账</span>
          <input
            type="checkbox"
            checked={pendingOnly}
            onChange={(event) => setPendingOnly(event.target.checked)}
          />
        </label>
        <button className="btn" type="submit">
          筛选
        </button>
      </form>

      {data.transactions.some((tx) => tx.review_flag) ? (
        <p className="muted">
          {data.transactions.filter((tx) => tx.review_flag).length} 笔未能确定，可以之后再改。
        </p>
      ) : null}

      <section className="card" style={{ marginTop: 12 }}>
        {data.transactions.length === 0 ? (
          <p className="empty">这个筛选条件下没有流水。</p>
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
              {data.transactions.map((tx) => (
                <tr key={tx.id}>
                  <td>{formatDate(tx.date)}</td>
                  <td>
                    {tx.merchant_name ?? tx.name}
                    {!tx.posted ? <span className="pending">pending</span> : null}
                  </td>
                  <td>
                    <CategorySelect
                      value={tx.category}
                      ariaLabel={`${tx.merchant_name ?? tx.name} 的分类`}
                      onChange={(category) => void retag(tx.id, category)}
                    />
                    {classificationHint(tx) ? (
                      <div className={tx.review_flag ? "review-flag" : "muted source-hint"}>{classificationHint(tx)}</div>
                    ) : null}
                    {tx.tag_source ? (
                      <div className="muted">{tx.tag_source === "user" ? "你标的" : "助手标的"}</div>
                    ) : null}
                  </td>
                  <td className="num">{formatUsd(tx.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function classificationHint(tx: TxPayload["transactions"][number]): string | null {
  if (tx.review_flag === "low_confidence") {
    const pct = tx.category_confidence == null ? "" : ` · ${Math.round(tx.category_confidence * 100)}%`;
    return `低置信度${pct}`;
  }
  if (tx.review_flag === "invalid_model_output") return "模型结果无效";
  if (tx.review_flag === "undetermined") return "未能确定";
  if (tx.category_source === "model" && tx.category_confidence != null) {
    return `自动 ${Math.round(tx.category_confidence * 100)}%`;
  }
  return null;
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<p className="empty">加载中…</p>}>
      <TransactionsClient />
    </Suspense>
  );
}
