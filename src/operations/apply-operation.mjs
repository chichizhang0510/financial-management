import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const SECRET_HEADER = "x-lifeos-internal-secret";
const CASH_ACCOUNT_ID = "acct_lifeos_manual_cash";
const CASH_EXTERNAL_ACCOUNT = "lifeos-manual-cash";
const SPEND_CATEGORIES = [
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
];

class OperationError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function payloadHash(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function nowIso() {
  return new Date().toISOString();
}

function run(db, sql, params = []) {
  return db.prepare(sql).run(...params);
}

function get(db, sql, params = []) {
  return db.prepare(sql).get(...params);
}

function withTransaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function openOperationDatabase(databasePath) {
  const db = new DatabaseSync(databasePath, { timeout: 5000 });
  db.exec("PRAGMA busy_timeout = 5000");
  return db;
}

export function databasePathFromEnv(env = process.env) {
  const override = env.LIFEOS_DATABASE_PATH?.trim();
  if (override) return override;
  const url = env.DATABASE_URL ?? "";
  if (url.startsWith("file:")) return decodeURIComponent(url.slice(5).replace(/\?.*$/, ""));
  throw new OperationError("not_configured", "Finance operations have no database path.", 503);
}

function financeEffectForMode(mode) {
  if (mode === "link") return { effect: "linked", link_status: "linked" };
  if (mode === "cash") return { effect: "manual_cash", link_status: "cash" };
  if (mode === "pending") return { effect: "confirmed_pending_link", link_status: "pending" };
  if (mode === "none") return { effect: "non_spend", link_status: "none" };
  throw new OperationError("invalid_finance_mode", "finance.mode must be link, pending, cash, or none", 400);
}

function ensureCashAccount(db) {
  const existing = get(db, `SELECT id FROM "finance_accounts" WHERE plaidAccountId = ?`, [CASH_EXTERNAL_ACCOUNT]);
  if (existing) return existing.id;
  run(
    db,
    `INSERT INTO "finance_accounts" (
      id, plaidItemId, plaidAccountId, name, officialName, mask, type, subtype, source, institutionName,
      balanceCents, includeInCash, excluded, lastSyncedAt
    ) VALUES (?, NULL, ?, 'Cash', NULL, NULL, 'depository', 'cash', 'manual', 'Cash', 0, 0, 0, NULL)`,
    [CASH_ACCOUNT_ID, CASH_EXTERNAL_ACCOUNT],
  );
  return CASH_ACCOUNT_ID;
}

export function insertTransaction(db, row) {
  run(
    db,
    `INSERT INTO "finance_transactions" (
      id, accountId, source, externalId, date, posted, name, merchantName, amountCents, category,
      excluded, removed, categorySource, categoryConfirmed
    ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 0, 0, ?, 1)`,
    [row.id, row.accountId, row.source, row.externalId, row.date, row.name, row.merchantName, row.amountCents, row.category, row.categorySource],
  );
  return row.id;
}

function createManualCashTransaction(db, { confirmationId, merchant, purchasedOn, totalCents, category }) {
  if (!SPEND_CATEGORIES.includes(category)) throw new OperationError("invalid_category", "Cash requires a Finance spend category.", 400);
  const id = randomUUID();
  insertTransaction(db, {
    id,
    accountId: ensureCashAccount(db),
    source: "manual_cash",
    externalId: `lifeos-manual-cash:${confirmationId}`,
    date: purchasedOn,
    name: merchant,
    merchantName: merchant,
    amountCents: totalCents,
    category,
    categorySource: "human",
  });
  return id;
}

function createCashReversal(db, { receiptId, transactionId }) {
  const original = get(db, `SELECT * FROM "finance_transactions" WHERE id = ?`, [transactionId]);
  if (!original) throw new OperationError("transaction_not_found", "Cash transaction is missing.", 404);
  const id = randomUUID();
  insertTransaction(db, {
    id,
    accountId: original.accountId,
    source: "manual_cash_reversal",
    externalId: `lifeos-manual-cash-reversal:${receiptId}`,
    date: original.date,
    name: `Reversal: ${original.name}`,
    merchantName: original.merchantName,
    amountCents: -original.amountCents,
    category: original.category,
    categorySource: "human",
  });
  return id;
}

function getTransaction(db, id) {
  const row = get(db, `SELECT * FROM "finance_transactions" WHERE id = ?`, [id]);
  if (!row || row.removed) throw new OperationError("transaction_not_found", "Transaction not found.", 404);
  return row;
}

function assertTransactionAvailable(db, transactionId) {
  const legacyTable = get(db, `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'receipt_transaction_links'`);
  const legacy = legacyTable
    ? get(db, `SELECT id FROM receipt_transaction_links WHERE transaction_id = ? AND released_at IS NULL`, [transactionId])
    : null;
  const current = get(
    db,
    `SELECT id FROM finance_receipt_links WHERE transaction_id = ? AND status != 'reversed'`,
    [transactionId],
  );
  if (legacy || current) throw new OperationError("transaction_already_linked", "That transaction is already linked to a receipt.", 409);
}

function recordReceiptSpend(db, input) {
  if (!input.receiptId) throw new OperationError("internal_error", "Receipt spend requires the receipt id.", 500);
  const planned = financeEffectForMode(input.mode);
  let transactionId = null;
  if (input.mode === "link") {
    if (!input.transactionId) throw new OperationError("transaction_required", "Linking a receipt requires the transaction you confirmed.", 400);
    const tx = getTransaction(db, input.transactionId);
    if (tx.amountCents !== input.totalCents) throw new OperationError("amount_mismatch", "The transaction amount does not match the receipt total.", 409);
    assertTransactionAvailable(db, tx.id);
    transactionId = tx.id;
  } else if (input.mode === "cash") {
    transactionId = createManualCashTransaction(db, {
      confirmationId: input.confirmationId,
      merchant: input.merchant,
      purchasedOn: input.purchasedOn,
      totalCents: input.totalCents,
      category: input.category,
    });
  }
  run(
    db,
    `INSERT INTO finance_receipt_links (
      id, receipt_id, transaction_id, status, suggested_transaction_id, compensation_transaction_id, created_at, released_at, release_reason
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, NULL)`,
    [randomUUID(), input.receiptId, transactionId, planned.link_status, input.suggestedTransactionId ?? null, nowIso()],
  );
  return { ...planned, transaction_id: transactionId };
}

function reverseReceiptSpend(db, { receiptId, reason }) {
  const link = get(db, `SELECT * FROM finance_receipt_links WHERE receipt_id = ?`, [receiptId]);
  let compensationId = null;
  if (link?.status === "cash" && link.transaction_id) compensationId = createCashReversal(db, { receiptId, transactionId: link.transaction_id });
  if (link) {
    run(
      db,
      `UPDATE finance_receipt_links SET status = 'reversed', released_at = ?, release_reason = ?, compensation_transaction_id = ? WHERE id = ?`,
      [nowIso(), reason, compensationId, link.id],
    );
  }
  return { compensation_transaction_id: compensationId };
}

function linkReceiptTransaction(db, { receiptId, transactionId, totalCents }) {
  const link = get(db, `SELECT * FROM finance_receipt_links WHERE receipt_id = ?`, [receiptId]);
  if (!link || link.status !== "pending" || link.released_at) {
    throw new OperationError("link_not_pending", "Only a pending receipt can be linked, and linking never creates a transaction.", 409);
  }
  const before = get(db, `SELECT COUNT(*) AS n FROM "finance_transactions"`).n;
  const tx = getTransaction(db, transactionId);
  if (tx.amountCents !== totalCents) throw new OperationError("amount_mismatch", "The transaction amount does not match the receipt total.", 409);
  assertTransactionAvailable(db, tx.id);
  run(db, `UPDATE finance_receipt_links SET transaction_id = ?, status = 'linked' WHERE id = ?`, [tx.id, link.id]);
  if (get(db, `SELECT COUNT(*) AS n FROM "finance_transactions"`).n !== before) {
    throw new OperationError("internal_error", "Link created a transaction.", 500);
  }
  return { transaction_id: tx.id };
}

export function applyFinanceOperation(db, operation) {
  return withTransaction(db, () => applyInside(db, operation));
}

function applyInside(db, operation) {
  const payload = JSON.parse(operation.payload_json);
  const existing = get(db, `SELECT * FROM finance_inbox WHERE operation_id = ?`, [operation.id]);
  if (existing) {
    if (existing.payload_sha256 !== operation.payload_sha256) {
      return { outcome: "rejected", code: "operation_conflict", message: "This operation id was already used for different content." };
    }
    return stored(existing);
  }
  if (superseded(db, operation.id)) return reject(db, operation, "superseded_by_reversal", "A reversal for this operation was already recorded.");
  db.exec("SAVEPOINT domain_apply");
  try {
    const result = perform(db, operation, payload);
    db.exec("RELEASE domain_apply");
    remember(db, operation, "applied", result);
    return { outcome: "applied", result };
  } catch (error) {
    db.exec("ROLLBACK TO domain_apply");
    db.exec("RELEASE domain_apply");
    if (error instanceof OperationError && error.status < 500) return reject(db, operation, error.code, error.message, error.details);
    throw error;
  }
}

function perform(db, operation, payload) {
  if (operation.kind === "record_spend") {
    const recorded = recordReceiptSpend(db, {
      receiptId: payload.receipt_id,
      mode: payload.mode,
      transactionId: payload.transaction_id,
      category: payload.category,
      confirmationId: payload.confirmation_id,
      merchant: payload.merchant_name,
      purchasedOn: payload.purchased_on,
      totalCents: payload.total_cents,
      suggestedTransactionId: payload.suggested_transaction_id,
    });
    return { effect: recorded.effect, transaction_id: recorded.transaction_id, link_status: recorded.link_status };
  }
  if (operation.kind === "link") {
    const linked = linkReceiptTransaction(db, {
      receiptId: payload.receipt_id,
      transactionId: payload.transaction_id,
      totalCents: payload.total_cents,
    });
    return { transaction_id: linked.transaction_id, link_status: "linked" };
  }
  if (operation.kind === "reverse") {
    if (!get(db, `SELECT operation_id FROM finance_inbox WHERE operation_id = ? AND outcome = 'applied'`, [payload.reverses_operation_id])) {
      return { effect: "precedence_recorded", reverses_operation_id: payload.reverses_operation_id };
    }
    const reversed = reverseReceiptSpend(db, { receiptId: payload.receipt_id, reason: payload.reason });
    return { effect: "compensated", compensation_transaction_id: reversed.compensation_transaction_id, reverses_operation_id: payload.reverses_operation_id };
  }
  throw new OperationError("unknown_operation", "Finance cannot apply this operation.", 400);
}

function superseded(db, operationId) {
  return db
    .prepare(`SELECT result_json FROM finance_inbox WHERE outcome = 'applied'`)
    .all()
    .map((row) => JSON.parse(row.result_json))
    .some((body) => body.effect === "precedence_recorded" && body.reverses_operation_id === operationId);
}

function reject(db, operation, code, message, details) {
  const result = { code, message, details: details ?? null };
  remember(db, operation, "rejected", result);
  return { outcome: "rejected", code, message, result };
}

function remember(db, operation, outcome, result) {
  run(
    db,
    `INSERT INTO finance_inbox (operation_id, payload_sha256, outcome, result_json, created_at) VALUES (?, ?, ?, ?, ?)`,
    [operation.id, operation.payload_sha256, outcome, JSON.stringify(result), nowIso()],
  );
}

function stored(existing) {
  const result = JSON.parse(existing.result_json);
  if (existing.outcome === "rejected") return { outcome: "rejected", code: result.code, message: result.message, result };
  return { outcome: "applied", result };
}

export function authorizeInternal(headers, remoteAddress) {
  const forwarded = headers["x-forwarded-for"] || headers["x-forwarded-host"] || headers.forwarded;
  if (forwarded) return { status: 403, body: { code: "not_local", message: "Forwarded internal requests are refused." } };
  const host = String(headers.host ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const remote = remoteAddress ?? "";
  const loopbackHost = host === "127.0.0.1" || host === "localhost" || host === "::1";
  const loopbackRemote = remote === "127.0.0.1" || remote === "::1";
  if (!loopbackHost || !loopbackRemote) return { status: 403, body: { code: "not_local", message: "Internal operations are localhost-only." } };
  const secret = process.env.LIFEOS_INTERNAL_SECRET ?? "";
  if (!secret) return { status: 503, body: { code: "not_configured", message: "Internal operations are not configured." } };
  const provided = headers[SECRET_HEADER] ?? "";
  if (provided !== secret) return { status: 401, body: { code: "unauthorized", message: "Unauthorized." } };
  return null;
}

export function handleOperationRequest({ headers, remoteAddress, rawBody, databasePath }) {
  const denied = authorizeInternal(headers, remoteAddress);
  if (denied) return denied;
  let body;
  try {
    body = JSON.parse(rawBody || "");
  } catch {
    return { status: 400, body: { code: "malformed_payload", message: "Request body is not JSON." } };
  }
  if (body?.schema_version !== 1 || typeof body.operation_id !== "string" || typeof body.kind !== "string" || typeof body.payload_sha256 !== "string") {
    return { status: 400, body: { code: "malformed_payload", message: "The operation envelope is incomplete." } };
  }
  if (payloadHash(body.payload) !== body.payload_sha256) {
    return { status: 400, body: { code: "malformed_payload", message: "payload_sha256 does not match the canonical payload." } };
  }
  const db = openOperationDatabase(databasePath);
  try {
    const answer = applyFinanceOperation(db, {
      id: body.operation_id,
      kind: body.kind,
      payload_json: JSON.stringify(body.payload),
      payload_sha256: body.payload_sha256,
      reverses_operation_id: body.reverses_operation_id ?? null,
    });
    return { status: 200, body: answer };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Finance operation failed.";
    return { status: 500, body: { code: "technical_failure", message } };
  } finally {
    db.close();
  }
}
