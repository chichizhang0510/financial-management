"use client";

import { useState } from "react";

export function SyncButton({ onSynced }: { onSynced: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function sync() {
    setBusy(true);
    setError(null);
    setNote(null);
    const res = await fetch("/api/plaid/sync", { method: "POST" });
    const data = (await res.json()) as {
      message?: string;
      items?: Array<{ added: number; modified: number; removed: number }>;
    };
    setBusy(false);
    if (!res.ok) {
      setError(data.message ?? "同步失败。");
      return;
    }
    const added = (data.items ?? []).reduce((sum, item) => sum + item.added, 0);
    setNote(added > 0 ? `新拉到 ${added} 笔` : "没有比上次更多的流水");
    onSynced();
  }

  return (
    <div className="row">
      <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void sync()}>
        {busy ? "向银行拉取中…" : "立即同步"}
      </button>
      {note ? <span className="muted">{note}</span> : null}
      {error ? <span className="error">{error}</span> : null}
    </div>
  );
}
