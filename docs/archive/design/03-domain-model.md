# 03 — Domain Model

**Status:** Draft  
**Schema version:** `1`

金额在库内一律 `amount_cents: integer`（USD 美分）。下文为可读性写成美元，实现时换算。

字段只增不改名。废弃含义用新字段，不改旧字段类型。

## 1. 名词

| 名词 | 英文 | 定义 |
|---|---|---|
| 现金总额 | `cash_total` | 存款类账户余额之和（checking + savings 等）。不含信用额度。 |
| 流动净资产 | `liquid_net_worth` | `cash_total − short_term_liabilities`（信用卡应付等） |
| 分配 / 任务 | `allocation` | 把现金划给一个 job |
| 存量目标 | `stock_goal` | 账户里要堆到的一笔钱，如应急金。进度 = 对应 allocation |
| 流量目标 | `flow_goal` | 一段时间内要存入的量，如「2026 年存 $20K」。进度 = 期内标记为储蓄的流入合计 |
| 月度总限额 | `total_cap` | **生活支出**上限。不含已声明的义务（房租学费） |
| 分类信封 | `envelope` | 生活支出的分类限额 |
| 本月已支出 | `spent` | **生活**已过账支出。绑定义务的流水不计入 |
| 本月义务 | `committed_this_month` | 从可支配先扣的必花额（应付月全额或 sinking 摊销） |
| 义务已付 | `committed_paid` | 本月已绑定义务的过账支出 |
| 预占 | `reserved` | 未结账清单金额，算将花，不算已花 |
| 预算盈余 | `budget_surplus` | `total_cap − spent`（可负，称亏空） |
| 节奏应花 | `pace_allowed` | `total_cap × elapsed_days / days_in_month` |
| 节奏盈余 | `pace_surplus` | `pace_allowed − spent` |
| 可花（某信封） | `spendable` | `cap − spent − reserved` |

三种「盈亏」禁止混用同一个字段名。API 里必须用上表英文名。

## 2. 分类

v1 固定枚举。交易、信封、闸门共用。

支出类（计入 `spent`）：

`housing` | `groceries` | `dining` | `transport` | `subscriptions` | `shopping` | `education` | `entertainment` | `medical` | `other`

非支出类（默认不计入 `spent`）：

`income` | `transfer` | `credit_card_payment` | `savings_transfer` | `refund`（退款：冲减原分类，见下）

`groceries` 是唯一默认接购物闸门的信封。房租学费不要放进这些信封，见 Obligation。

新增分类属于破坏性产品变更，要改本文、信封默认表和映射表。

## 3. 实体

### UserSettings

单行（v1 一人一库）。

| 字段 | 类型 | 说明 |
|---|---|---|
| timezone | text | 默认 `America/Los_Angeles` |
| currency | text | `USD` |
| expected_monthly_income_cents | int | 用于建议总限额，可空 |
| deals_base_url | text | 可被环境变量覆盖 |

### Account

钱所在的容器。来源可以是手填或之后的 Plaid。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| name | text | |
| institution_name | text | 如 `Bank of America` |
| mask | text | 尾号，可空 |
| type | text | `depository` / `credit` / `other` |
| subtype | text | `checking` / `savings` / `credit card` 等 |
| balance_cents | int | 资产为正；信用卡应付存**正的欠款**，计算净资产时当负债减 |
| include_in_cash | bool | checking/savings 为 true；信用卡为 false |
| source | text | `manual` / `csv` / `plaid` |
| last_synced_at | timestamp | 可空 |
| excluded | bool | true 则不计入现金和流水 |

不变量：`cash_total = sum(balance_cents of include_in_cash && !excluded)`。  
`short_term_liabilities = sum(balance_cents of type==credit && !excluded)`。

### Allocation

现金的任务。与 Account 正交：同一美元不能既只存在支票里、又没有 job。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| job | text | `emergency` / `operating` / `unassigned` / `goal:<uuid>` |
| amount_cents | int | ≥ 0 |
| updated_at | timestamp | |

不变量：

- `sum(allocations) + drift = cash_total`
- `drift = cash_total − sum(allocations)`。非零时 Home 告警，并把 drift 视作未分配展示，**不自动改用户写过的 allocation**
- 每个 `goal:<id>` 最多一行
- `emergency`、`operating`、`unassigned` 各最多一行

存量目标的 `current_cents` **等于**对应 allocation，不另存一份可漂移的进度。

### Goal

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| kind | text | `stock` / `flow` |
| name | text | |
| target_cents | int | > 0 |
| monthly_contribution_cents | int | ≥ 0，计划月存 |
| deadline | date | 可空。flow 目标建议必填或默认年末 |
| priority | int | 越小越先抢钱。应急金建议 0 |
| start_date | date | flow 目标的统计起点，如 `2026-01-01` |
| archived | bool | |

派生（不入库，每次计算）：

| 字段 | 规则 |
|---|---|
| current_cents | stock：对应 allocation。flow：`start_date` 起 `savings_transfer` 净额 |
| expected_cents | 见第 4 节 |
| status | `ahead` / `on_track` / `behind` / `hit` |
| shortfall_cents | `max(0, expected_cents − current_cents)` |
| projected_hit_date | 按 `monthly_contribution` 外推，贡献为 0 则为空 |

`kind=stock` 且 `job` 不是 emergency 时，必须有 `allocation.job = goal:<id>`。创建该类目标时同时建 allocation=0。

v1 允许一个 `flow` 总目标（年度储蓄）加若干 `stock` 子目标。

### Budget（某月）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| year_month | text | `YYYY-MM`，每人每月一行 |
| total_cap_cents | int | > 0 |
| source | text | `manual` / `suggested` |

### Envelope

| 字段 | 类型 | 说明 |
|---|---|---|
| budget_id | uuid | |
| category | text | 支出类枚举之一 |
| cap_cents | int | ≥ 0 |

不变量：`sum(envelope.cap) == budget.total_cap`。保存时校验，否则 400。  
每月每个支出类恰好一行。未列出的类在保存时补 0 并拒绝，或强制客户端提交全表——采用**全表提交**。

建议生活限额（可改）：

```
suggested_total_cap = expected_monthly_income − committed_this_month_total
```

**不要减储蓄月存。** 规则见 [13-obligations.md](13-obligations.md)。若结果 ≤ 0，不自动保存，提示义务已超过收入。

`total_cap` 只覆盖生活支出。信封之和等于 `total_cap`，**不含**房租学费。

### Transaction

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| account_id | uuid | 可空（CSV 未分账户） |
| source | text | `manual` / `csv` / `plaid` / `capture` |
| external_id | text | 去重键，可空；有则 unique(source, external_id) |
| date | date | 记账日（信用卡用消费发生日） |
| posted | bool | false = pending，不计入 spent |
| name | text | |
| merchant_name | text | 可空 |
| amount_cents | int | **支出为正，收入为负**（与 Plaid 支出符号对齐） |
| category | text | 第 2 节枚举 |
| excluded | bool | 用户排除 |
| excluded_reason | text | 可空 |
| note | text | 可空。绑定时从 Capture.reason 抄入 |
| obligation_id | uuid | 可空。非空则本笔不计入生活 spent |
| raw | jsonb | 可空，CSV 行或 Plaid 子集。禁止存 access_token |

### PlannedPurchase

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| title | text | |
| amount_cents | int | > 0，预估成交价 |
| category | text | 默认 `groceries` |
| merchant | text | 可空 |
| deal_identity | text | Deals 的 `identity`，可空 |
| status | text | `reserved` / `bought` / `dropped` |
| gate | text | 最近一次评估：`allow` / `substitute` / `block` |
| gate_reason | text | |
| created_at | timestamp | |

`bought`：金额已体现在 Transaction 里，**不再计入 reserved**。  
`dropped`：不计入 reserved。  
同一 `deal_identity` + `reserved` 允许重复（买两份），不去重删除。

### Capture / CaptureLine

支出采集：拍照与手记同一实体。字段、两种入口、配对见 [12-spend-capture.md](12-spend-capture.md)。

不变量：

- `Capture.transaction_id` 可空；非空则全局唯一
- 一条 Capture 最多绑一笔流水
- `spent` **永不**从 Capture.amount 累加；只有 Transaction 走 `counts_as_spend`
- `source=capture` 的 Transaction 是现金/非卡路径，由「记为现金」创建
- 人手记一笔支出走 Capture，不走裸的 Transaction POST

### Obligation

房租、学费等必花。先扣可支配，不进生活信封。字段与 `committed_this_month` 见 [13-obligations.md](13-obligations.md)。

可选 allocation `job=obligation:<id>` 只表示现金标签，瀑布公式不再扣第二次。

### RecurringCharge（生活向循环扣款）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| name | text | |
| amount_cents | int | |
| next_date | date | |
| category | text | 常为 `subscriptions` 或 `housing` |
| active | bool | |

Home「未来 14 天」读这个表。v1 可手填；自动识别放 v1.1。

## 4. 公式（规范）

以下函数属于 `domain/`，输入输出用整数美分和日期。

### 4.1 一笔交易是否计入某月 spent

```
counts_as_spend(tx, month) =
  tx.posted
  && !tx.excluded
  && tx.date in month
  && tx.category in 支出类
  && tx.amount_cents > 0
```

退款：`category=refund` 不走支出类。若实现「冲减原分类」，v1 采用简化：用户把退款做成 **负的支出类金额**（`amount_cents < 0` 且 category 为支出类）。计入：

```
spend_amount(tx) = tx.amount_cents   # 已花合计时直接加，退款为负
```

`spent(month, category?)` 对信封和 Dashboard 一律用 `counts_as_living_spend`（可再按 category 过滤）。  
允许某类 spent 为负（集中退款），信封剩余可以大于 cap。

Pending 不计入 spent；Home 可另显示 `pending_cents`。

生活预算只用：

```
counts_as_living_spend(tx, month) =
  counts_as_spend(tx, month) && tx.obligation_id is null

spent(month) = sum(spend_amount) over counts_as_living_spend
```

绑定义务的流水走 `committed_paid`，不进信封、节奏、闸门。

### 4.2 预算与节奏

```
budget_surplus = total_cap − spent_all
elapsed_days = clamp(today.day, 1, days_in_month)   # 历史月：elapsed = days_in_month
pace_allowed = floor(total_cap * elapsed_days / days_in_month)
pace_surplus = pace_allowed − spent_all
```

除法向零取整到美分（`floor` 对正数）。

信封：

```
envelope.spent = spent(month, category)
envelope.reserved = sum(planned.amount where status=reserved && category)
envelope.remaining = cap − spent          # 可负
envelope.spendable = cap − spent − reserved
envelope.status =
  remaining < 0        -> over
  spent >= 0.8 * cap   -> near     # cap=0 且 spent=0 -> ok；cap=0 且 spent>0 -> over
  else                 -> ok
```

### 4.3 目标

**expected_cents（stock，有 deadline）：**

从「本月贡献开始起算」的线性期望：设 `start` 为该目标创建日或 `start_date`，`end` 为 deadline。

```
t = (today − start) / (end − start)     # 夹在 0..1
expected = floor(target * t)
```

无 deadline：`expected = monthly_contribution * 已过完整月数`（从 start_date 所在月算，不含未来月）。

**expected_cents（flow）：**

按**已闭合月**累加「当时还能存多少」，而不是按日历把 monthly_contribution 线性摊进去。当前月不计入 expected（避免月初就说没存）。

```
month_income    = 该月实际收入（无流水则用 expected_monthly_income）
month_committed = committed_this_month_total
month_living    = living spent 该月（当前月未闭合则跳过）
room            = max(0, month_income − month_committed − month_living)
month_expected  = min(monthly_contribution, room)

expected = sum(month_expected for each 已闭合月 in [start_date, yesterday])
```

某月房租+生活把收入用完 → `room=0` → 该月 expected 不加 → 即使没做 savings_transfer 也不是 behind。

某月结余 $2,000 却一分没存、月存计划 $1,800 → 该月 expected += 1800，才可能 behind。

deadline 空则统计到 `start_date` 的年末。

**status（实现与测试按此锁死）：**

flow 与 stock 共用比较式，但 **flow 的 expected 用上一节**；stock 仍用日期线性 expected。

```
hit:      current >= target
ahead:    current < target && current > expected
on_track: current < target && current <= expected
          && current >= expected − monthly_contribution
behind:   current < expected − monthly_contribution
```

当 `monthly_contribution == 0`：

```
ahead:    current < target && current > expected
on_track: current < target && current == expected
behind:   current < expected
```

**Home 告警额外闸门（flow 与 stock 都适用）：**

```
month_plan_ok =
  生活未 over
  && 无逾期未付义务（应付日已过且 committed_paid < due）
```

`month_plan_ok` 为真时，**禁止**因目标 behind 往 Home 告警条写「没完成目标」。`/goals` 仍显示累计进度，若 behind 须写清：不是因为本月房租或生活费，而是过去结余没存，或按剩余月份可能赶不上截止日期。

四指标仍用累计 status（年底要看见差多少）。告警条遵守 `month_plan_ok`。

### 4.4 闸门

见 [06-shopping-gate.md](06-shopping-gate.md)。领域函数签名：

```
evaluateGate(input) -> { decision, reason, spendable_cents, cart_cents, substitutes? }
```

决策只依赖信封与总限额，不依赖 Deals 是否在线。Deals 只用于填清单候选和 substitute 建议。

## 5. 派生的 Dashboard DTO

`GetDashboard` 输出的字段名稳定，见 [09-api.md](09-api.md)。这里规定语义：

- `alerts[]`：最多 2 条，优先级：同步失败 > 生活限额 over > 义务应付未付 > 存量/流量 behind > 单信封 over > 分配漂移 > 信用卡负债相对现金过高（负债 > 现金 30% 为建议级）
- `stats.liquid_net_worth_cents`
- `stats.budget_surplus_cents`（生活口径）
- `waterfall`：收入、义务、生活限额；`living_if_save` 仅参考
- `obligations[]`：本月扣额与已付
- `stats.pace_label`：如 `"50% / 52%"` = 生活预算已用百分比 / 月份已过百分比
- `stats.goals_on_track` / `stats.goals_total`
- `assignments[]`：allocation 行 + 若 drift≠0 则多一行 Unassigned drift
- `accounts[]`
- `spend.total_cap` / `spent` / `pace_allowed` / 日累计序列
- `envelopes[]`
- `goals[]`
- `gate`：见购物文档
- `captures_inbox`：`needs_review` 条数；0 则告警里不提采集
- `upcoming[]`：未来 14 天 recurring
- `anomalies[]`：最多 5
- `freshness.last_synced_at` 可空

## 6. 异常（v1 规则，非 ML）

对已过账、计入 spent 的交易：

1. 金额 ≥ 该类过去 90 天（不含当日）中位数的 3 倍，且 ≥ $50
2. `merchant_name` 在过去 180 天未出现
3. 同一商户、同一金额、相差 ≤ 2 天、两条都 posted（重复嫌疑）

没有足够历史时跳过 1。结果进 `anomalies`，不自动 excluded。

## 相关文档

- 目标与限额操作：[05-goals-budgets.md](05-goals-budgets.md)
- 闸门：[06-shopping-gate.md](06-shopping-gate.md)
- 流水：[07-transactions.md](07-transactions.md)
- 支出采集：[12-spend-capture.md](12-spend-capture.md)
- 义务：[13-obligations.md](13-obligations.md)
