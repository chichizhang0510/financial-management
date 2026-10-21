"use client";

import { useCallback, useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";

export function ConnectBank({
  configured,
  onLinked,
}: {
  configured: boolean;
  onLinked: () => void;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadToken = useCallback(async () => {
    if (!configured) return;
    const res = await fetch("/api/plaid/link-token", { method: "POST" });
    const data = (await res.json()) as { link_token?: string; message?: string };
    if (!res.ok || !data.link_token) {
      setError(data.message ?? "无法创建 Plaid Link token。");
      return;
    }
    setToken(data.link_token);
  }, [configured]);

  useEffect(() => {
    void loadToken();
  }, [loadToken]);

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: async (publicToken) => {
      setBusy(true);
      setError(null);
      const res = await fetch("/api/plaid/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ public_token: publicToken }),
      });
      const data = (await res.json()) as { message?: string };
      setBusy(false);
      if (!res.ok) {
        setError(data.message ?? "连接失败。");
        return;
      }
      onLinked();
    },
  });

  if (!configured) {
    return (
      <p className="empty">
        在仓库根目录的 <code>.env</code> 填入 <code>PLAID_CLIENT_ID</code> 和 Dashboard 里{" "}
        <strong>Production</strong> 那一栏的 <code>PLAID_SECRET</code>，并设置{" "}
        <code>PLAID_ENV=production</code>，然后重启 <code>npm run dev</code>。
      </p>
    );
  }

  return (
    <div className="stack">
      <button className="btn" type="button" disabled={!ready || busy} onClick={() => open()}>
        {busy ? "正在同步…" : "连接银行"}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
