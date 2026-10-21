"use client";

import { useEffect, useState } from "react";
import { ConnectBank } from "../_components/ConnectBank";
import { SyncButton } from "../_components/SyncButton";
import { formatUsd } from "../_components/format";

type AccountsPayload = {
  configured: boolean;
  plaid_env: string;
  items: Array<{
    id: string;
    institution_name: string | null;
    status: string;
    last_synced_at: string | null;
  }>;
  accounts: Array<{
    id: string;
    item_id: string | null;
    name: string;
    institution_name: string | null;
    mask: string | null;
    type: string;
    subtype: string | null;
    source: string;
    balance_cents: number;
    include_in_cash: boolean;
    excluded: boolean;
  }>;
};

export default function AccountsPage() {
  const [data, setData] = useState<AccountsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/accounts");
    const json = (await res.json()) as AccountsPayload & { message?: string };
    if (!res.ok) {
      setError(json.message ?? "无法加载账户。");
      return;
    }
    setData(json);
  }

  useEffect(() => {
    void load();
  }, []);

  async function disconnect(itemId: string) {
    const res = await fetch("/api/plaid/disconnect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ item_id: itemId }),
    });
    if (res.ok) void load();
  }

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="empty">加载中…</p>;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>账户</h1>
          <p className="lede">Plaid {data.plaid_env} · 余额来自 Plaid 同步或 CSV 导入。</p>
        </div>
        {data.items.length > 0 ? <SyncButton onSynced={() => void load()} /> : null}
      </div>

      <section className="card stack">
        <h2>连接银行</h2>
        {data.plaid_env === "sandbox" ? (
          <p className="lede">
            现在是 Sandbox，不要填自己的手机号或 BoA 账密。手机号用{" "}
            <code>415-555-0010</code>，验证码 <code>123456</code>
            ；银行任选一家测试机构，账密 <code>user_good</code> / <code>pass_good</code>
            。手机号那一步也可以 Skip。
          </p>
        ) : (
          <p className="lede">
            现在是 {data.plaid_env}（Trial 也走这一栏）。选 Bank of America，用你自己的网银登录授权。不要填{" "}
            <code>user_good</code>。连上后会同步余额和流水到本机。
          </p>
        )}
        <ConnectBank configured={data.configured} onLinked={() => void load()} />
      </section>

      {data.items.map((item) => (
        <section className="card" key={item.id} style={{ marginTop: 12 }}>
          <div className="page-head">
            <div>
              <h2>{item.institution_name ?? "已连接机构"}</h2>
              <p className="lede">
                {item.status}
                {item.last_synced_at
                  ? ` · ${new Date(item.last_synced_at).toLocaleString()}`
                  : " · 尚未同步"}
              </p>
            </div>
            <button className="btn btn-danger" type="button" onClick={() => void disconnect(item.id)}>
              断开
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>账户</th>
                <th>类型</th>
                <th>计入现金</th>
                <th className="num">余额</th>
              </tr>
            </thead>
            <tbody>
              {data.accounts
                .filter((account) => account.item_id === item.id)
                .map((account) => (
                  <tr key={account.id}>
                    <td>
                      {account.name}
                      {account.mask ? ` · ${account.mask}` : ""}
                    </td>
                    <td>
                      {account.type}
                      {account.subtype ? ` / ${account.subtype}` : ""}
                    </td>
                    <td>{account.include_in_cash ? "是" : "否"}</td>
                    <td className="num">{formatUsd(account.balance_cents)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ))}

      {data.accounts.some((account) => !account.item_id) ? (
        <section className="card" style={{ marginTop: 12 }}>
          <h2>CSV 导入的账户</h2>
          <table>
            <thead>
              <tr>
                <th>账户</th>
                <th>类型</th>
                <th>计入现金</th>
                <th className="num">余额</th>
              </tr>
            </thead>
            <tbody>
              {data.accounts
                .filter((account) => !account.item_id)
                .map((account) => (
                  <tr key={account.id}>
                    <td>
                      {account.name}
                      {account.mask ? ` · ${account.mask}` : ""}
                    </td>
                    <td>
                      {account.type}
                      {account.subtype ? ` / ${account.subtype}` : ""}
                    </td>
                    <td>{account.include_in_cash ? "是" : "否"}</td>
                    <td className="num">{formatUsd(account.balance_cents)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
