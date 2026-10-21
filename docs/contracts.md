# Contracts

Additive JSON. Do not rename published keys.

## Built

| Method | Path | Role |
|---|---|---|
| GET | `/api/overview` | Cash, runway-style totals |
| GET | `/api/month` | Month / range analysis |
| GET | `/api/dashboard` | Panel DTO; envelopes are empty arrays today |
| GET | `/api/accounts` | Connected accounts |
| GET | `/api/transactions` | Posted lines |
| PATCH | `/api/transactions/:id` | Operator category |
| POST | `/api/plaid/*` | Link, exchange, sync, disconnect |
| POST | `/api/transactions/import-csv` | Fallback if Plaid fails |

## Vacant until envelopes exist

Do not fake this from last month's spend.

```json
{
  "month": "2026-08",
  "envelopes": [
    { "category": "groceries", "remaining_cents": 4000 }
  ]
}
```

## Later — gate

Input is a Diet list row that already has `amount_cents` (and optional deal identity). Output is allow / substitute / block + reason. Formula lives here. Diet does not reimplement it.

## Errors

Stable `error` codes. Loopback, no user auth in v1.
