import { authorizeInternal, openOperationDatabase } from "./apply-operation.mjs";

const SPEND_CATEGORIES = new Set([
  "housing",
  "utilities",
  "groceries",
  "dining",
  "transport",
  "travel",
  "subscriptions",
  "shopping",
  "clothing",
  "home",
  "personal_care",
  "education",
  "entertainment",
  "medical",
  "people",
  "other",
  "unconfirmed",
]);

function withDatabase(databasePath, fn) {
  const db = openOperationDatabase(databasePath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function tableExists(db, name) {
  return Boolean(db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name));
}

export function readReceiptLink(databasePath, receiptId) {
  if (!receiptId) return { status: 400, body: { code: "receipt_required", message: "receipt_id is required." } };
  const link = withDatabase(databasePath, (db) => db.prepare(`SELECT * FROM finance_receipt_links WHERE receipt_id = ?`).get(receiptId));
  if (!link) return { status: 200, body: { link: null } };
  return {
    status: 200,
    body: {
      link: {
        transaction_id: link.transaction_id,
        status: link.status,
        suggested_transaction_id: link.suggested_transaction_id,
        compensation_transaction_id: link.compensation_transaction_id,
      },
    },
  };
}

export function readOpenTransactions(databasePath) {
  const transactions = withDatabase(databasePath, (db) => {
    const legacy = tableExists(db, "receipt_transaction_links")
      ? db
          .prepare(
            `SELECT transaction_id FROM receipt_transaction_links WHERE transaction_id IS NOT NULL AND released_at IS NULL`,
          )
          .all()
          .map((row) => row.transaction_id)
      : [];
    const current = tableExists(db, "finance_receipt_links")
      ? db
          .prepare(`SELECT transaction_id FROM finance_receipt_links WHERE transaction_id IS NOT NULL AND status != 'reversed'`)
          .all()
          .map((row) => row.transaction_id)
      : [];
    const taken = new Set([...legacy, ...current]);
    return db
      .prepare(`SELECT id, date, name, merchantName, amountCents, category, removed, excluded, obligationId FROM "finance_transactions" WHERE removed = 0`)
      .all()
      .filter((row) => !taken.has(row.id));
  });
  return { status: 200, body: { transactions } };
}

export function readTransactionSummary(databasePath, yearMonth) {
  const summary = withDatabase(databasePath, (db) => {
    const rows = db.prepare(`SELECT date, category, amountCents, excluded, obligationId, removed FROM "finance_transactions"`).all();
    const count = rows.length;
    if (!yearMonth) return { count, living_spend_cents: null };
    const living = rows
      .filter((tx) => countsAsLivingSpend(tx, yearMonth))
      .reduce((sum, tx) => sum + tx.amountCents, 0);
    return { count, living_spend_cents: living };
  });
  return { status: 200, body: summary };
}

function countsAsLivingSpend(tx, yearMonth) {
  if (tx.removed || tx.excluded || tx.obligationId) return false;
  if (!SPEND_CATEGORIES.has(tx.category) || tx.amountCents === 0) return false;
  if (tx.amountCents < 0 && tx.category === "unconfirmed") return false;
  return String(tx.date).startsWith(`${yearMonth}-`);
}

export function handleFinanceRead({ method, url, headers, remoteAddress, databasePath }) {
  const denied = authorizeInternal(headers, remoteAddress);
  if (denied) return denied;
  const parsed = new URL(url, "http://127.0.0.1");
  try {
    if (method === "GET" && parsed.pathname === "/internal/receipt-links") {
      return readReceiptLink(databasePath, parsed.searchParams.get("receipt_id"));
    }
    if (method === "GET" && parsed.pathname === "/internal/transactions/open") return readOpenTransactions(databasePath);
    if (method === "GET" && parsed.pathname === "/internal/transactions/summary") {
      return readTransactionSummary(databasePath, parsed.searchParams.get("year_month"));
    }
  } catch (error) {
    return { status: 500, body: { code: "technical_failure", message: error instanceof Error ? error.message : "Finance read failed." } };
  }
  return { status: 404, body: { code: "not_found", message: "Not found" } };
}
