# 09 — API Contract

**Status:** Draft  
**Schema version:** `1`

JSON only。金额字段全部 `*_cents` 整数。日期 `YYYY-MM-DD`。月份 `YYYY-MM`。

错误：

```json
{ "error": "insufficient_unassigned", "message": "Need $50 more unassigned." }
```

`error` 是稳定机器码。未登录体系：v1 全部本机，不鉴权。若以后暴露到局域网，必须先加 [10-security.md](10-security.md) 里的本地口令。

## Dashboard

```
GET /api/dashboard?month=2026-08
```

省略 `month` 则为当前月（洛杉矶时区）。

响应（字段可加，不可改名）：

```json
{
  "schema_version": 1,
  "month": "2026-08",
  "as_of": "2026-08-16",
  "freshness": { "last_synced_at": null, "deals_ok": true },
  "alerts": [
    {
      "id": "envelope_dining_over",
      "level": "warning",
      "message": "Dining over by $60.",
      "href": "/budgets"
    }
  ],
  "stats": {
    "cash_total_cents": 6440000,
    "liquid_net_worth_cents": 6156000,
    "budget_surplus_cents": 221400,
    "spent_cents": 218600,
    "total_cap_cents": 440000,
    "committed_this_month_cents": 200000,
    "committed_paid_cents": 200000,
    "suggested_living_cap_cents": 440000,
    "pace_allowed_cents": 227100,
    "pace_surplus_cents": 8500,
    "elapsed_days": 16,
    "days_in_month": 31,
    "goals_on_track": 2,
    "goals_total": 3,
    "pending_cents": 0
  },
  "assignments": [
    { "job": "emergency", "label": "Emergency fund", "amount_cents": 3000000 }
  ],
  "assignment_drift_cents": 0,
  "accounts": [
    {
      "id": "…",
      "name": "Checking",
      "institution_name": "Bank of America",
      "mask": "1234",
      "type": "depository",
      "balance_cents": 1428000,
      "include_in_cash": true
    }
  ],
  "spend_series": {
    "dates": ["2026-08-01", "2026-08-16"],
    "cumulative_spent_cents": [42000, 218600],
    "pace_cents": [14200, 227100]
  },
  "envelopes": [
    {
      "category": "groceries",
      "cap_cents": 55000,
      "spent_cents": 28700,
      "reserved_cents": 8400,
      "remaining_cents": 26300,
      "spendable_cents": 17900,
      "status": "ok"
    }
  ],
  "goals": [
    {
      "id": "…",
      "kind": "stock",
      "name": "Emergency fund",
      "current_cents": 3000000,
      "target_cents": 3600000,
      "expected_cents": 2900000,
      "monthly_contribution_cents": 50000,
      "status": "ahead",
      "shortfall_cents": 0
    }
  ],
  "gate": {
    "decision": "allow",
    "reason": "Allow: cart $84, grocery spendable $179.",
    "cart_cents": 8400,
    "spendable_cents": 17900,
    "deals_ok": true,
    "substitutes": []
  },
  "captures_inbox": { "needs_review": 0, "unmatched": 1, "failed": 0 },
  "waterfall": {
    "income_cents": 680000,
    "committed_cents": 200000,
    "living_cap_cents": 480000,
    "living_if_save_cents": 300000
  },
  "obligations": [
    {
      "id": "…",
      "name": "Rent",
      "due_this_month_cents": 200000,
      "paid_cents": 200000
    }
  ],
  "upcoming": [],
  "anomalies": []
}
```

无当月 budget 时：`total_cap_cents` 为 `null`，`envelopes` 为 `[]`，`alerts` 含 `missing_budget`。不要用 0 cap 假装设过限额。

## Goals

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/goals` | 未归档 |
| POST | `/api/goals` | body: kind, name, target_cents, … |
| PATCH | `/api/goals/:id` | |
| POST | `/api/goals/:id/archive` | |

## Allocations

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/allocations` | 含 cash_total、drift |
| PUT | `/api/allocations` | 全量 jobs 金额；校验 unassigned 规则 |

## Budgets

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/budgets/:month` | 含 envelopes 与 spent 派生 |
| PUT | `/api/budgets/:month` | `{ total_cap_cents, envelopes: [{category, cap_cents}] }` 全表 |
| POST | `/api/budgets/:month/copy-previous` | |

`sum(envelopes.cap) != total_cap` → 400 `envelope_sum_mismatch`。

## Shopping

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/shopping/deals` | 代理 Deals `GET /api/deals`，附加本系统不改字段 |
| GET | `/api/shopping/search?q=` | 代理 search |
| GET | `/api/shopping/list` | reserved 清单 + 当前 gate |
| POST | `/api/shopping/list` | 加入；可带 deal_identity |
| PATCH | `/api/shopping/list/:id` | 金额、status |
| POST | `/api/shopping/evaluate` | 不写库，预览闸门 |

代理失败：502 `{ "error": "deals_unavailable" }`。清单 GET 仍 200，`deals_ok: false`。

## Transactions

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/transactions` | query: month, category, q, pending |
| POST | `/api/transactions` | 仅修正/导入补充，**不是**「我花了一笔」的主入口 |
| PATCH | `/api/transactions/:id` | category, excluded, obligation_id |
| POST | `/api/transactions/import-csv` | multipart 文件 |

导入响应：

```json
{ "imported": 40, "skipped_duplicate": 2, "failed": [{ "line": 12, "error": "bad_date" }] }
```

## Captures

拍照与手记同一资源。人记支出走这里。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/captures` | query: status, month |
| POST | `/api/captures` | **二选一**：multipart 图片，或 JSON `{ spent_at, amount_cents, reason, merchant_name?, category? }` |
| GET | `/api/captures/:id` | 含可选图 URL、行项目、candidates、reason |
| PATCH | `/api/captures/:id` | 改时间/金额/原因/商户后重新匹配；可后补图 |
| POST | `/api/captures/:id/confirm` | body: `{ "transaction_id" }` |
| POST | `/api/captures/:id/reject` | 否决候选 |
| POST | `/api/captures/:id/cash` | 生成 `source=capture` 流水并绑定 |
| POST | `/api/captures/:id/reextract` | 仅有图时再抽；不得覆盖已手填的金额/时间/原因 |
| DELETE | `/api/captures/:id` | 删图、解绑 |

`GET /api/captures/:id/image` 只从回环提供本地文件。手记无图则 404。

JSON 手记缺 `spent_at` / `amount_cents` / `reason` → 400 `capture_incomplete`。

确认响应可含 `reserved_same_merchant`。

## Obligations

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/obligations` | 含本月扣额、已付 |
| POST | `/api/obligations` | |
| PATCH | `/api/obligations/:id` | |
| POST | `/api/obligations/:id/archive` | active=false |

## Accounts

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/accounts` | |
| POST | `/api/accounts` | 手填 |
| PATCH | `/api/accounts/:id` | 余额、excluded、名称 |

Plaid 路由 v1.1 再加，前缀 `/api/plaid/*`。

## Settings

```
GET /api/settings
PATCH /api/settings
```

`expected_monthly_income_cents`、时区（v1 不开放改时区也可写死）。

## 兼容

- 只增加可选字段
- 破坏性变更：`schema_version` +1，并改本文
