-- owner: finance
-- Additive inbox and receipt link. receipt_id is a plain id, not a foreign key.

CREATE TABLE IF NOT EXISTS finance_inbox (
  operation_id TEXT NOT NULL PRIMARY KEY,
  payload_sha256 TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('applied', 'rejected')),
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS finance_receipt_links (
  id TEXT NOT NULL PRIMARY KEY,
  receipt_id TEXT NOT NULL UNIQUE,
  transaction_id TEXT REFERENCES finance_transactions(id),
  status TEXT NOT NULL CHECK (status IN ('linked', 'pending', 'cash', 'none', 'reversed')),
  suggested_transaction_id TEXT,
  compensation_transaction_id TEXT REFERENCES finance_transactions(id),
  created_at TEXT NOT NULL,
  released_at TEXT,
  release_reason TEXT
);
