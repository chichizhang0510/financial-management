# 05 — Goals, Allocations, Budgets

**Status:** Draft

操作页 `/goals`、`/budgets`、`/obligations` 写数据。Home 只读。不变量见 [03-domain-model.md](03-domain-model.md)。房租学费见 [13-obligations.md](13-obligations.md)。

## 给钱派任务（Allocation）

先有现金（手填账户余额或之后同步），再派任务。

标准 jobs：

| job | 含义 | 建议 |
|---|---|---|
| `emergency` | 应急金存量 | 对应唯一 stock 目标「Emergency」 |
| `goal:<uuid>` | 某个储蓄存量 | 旅行、买房等 |
| `operating` | 生活周转，留支票 | 约一个月生活限额，不是房租（房租是义务） |
| `unassigned` | 还没派任务 | 应趋向小 |

操作：

- 调整某个 allocation 时，差额从 `unassigned` 出或进。`unassigned` 不够则拒绝，返回 400 `insufficient_unassigned`。
- 不允许直接把 emergency 调到超过 `cash_total`。
- 不自动根据目标月存去扣支票——v1 **不移动银行里的钱**，只改本系统的标签。操作者自己在 BoA 转账后，应把流水标成 `savings_transfer`，flow 目标才会涨；stock 目标靠手动改 allocation（或之后做「确认已转入」把一笔 savings_transfer 同时增加 allocation）。

v1 确认规则（简单、可测）：

1. 用户把一笔交易标为 `savings_transfer`
2. 可选：将该金额加到某个 stock allocation，同时从 unassigned 扣（若 unassigned 不足，只记账不改 allocation，并提示先加储蓄账户余额）

账户余额仍以 Account.balance 为准。allocation 是标签，不是第二本银行账。漂移告警就是为了抓「标签之和 ≠ 银行现金」。

## 目标

### 建目标

**Stock**

- 必填：name、target、priority
- 可选：deadline、monthly_contribution
- 创建时插入 `allocation(job=goal:id, 0)`；emergency 则用 job=`emergency`，全库只能有一个 emergency 目标

**Flow**

- 必填：name、target、start_date
- deadline 默认 start_date 的 12-31
- 不创建 allocation
- current 来自期间内 `savings_transfer` 净额（支出符号：储蓄转入记 **正** 的 `savings_transfer` 表示钱从支出能力里拿走——见流水文档）

### 优先级

目标互相抢「每月能存多少」时，只分析**结余**（收入 − 义务 − 生活），不要把已付房租算进「没完成目标」。v1 不自动重分配月存。

### `/goals` 页

- 列表 + 创建/归档
- 每个目标：当前、期望、status、若 behind：按当前月存外推的新日期
- 分配编辑器：emergency / operating / 各 stock / unassigned 的数字，保存时走「只动 unassigned」规则
- 显示 `cash_total`、`sum(allocations)`、`drift`

## 月度预算（只含生活）

### 建议 cap

```
suggested = expected_monthly_income − committed_this_month_total
```

不要减储蓄月存。`total_cap` 是生活限额。义务不进信封。用户可把 cap 主动调低以便存钱；那是自愿，不是系统再扣一笔。

改月存或义务后不自动改已经保存的该月 cap，下月新建时再建议。

### 新月

进入新月、尚无 Budget 行：Home 提示复制上月信封或用建议 cap。不静默复制，避免错限额过一整月。

API：`POST /api/budgets/copy-previous`。

### 信封

全量提交 10 个支出类。默认建议比例（可改，仅用于空月初始化）：

| category | 占 total_cap |
|---|---|
| housing | 8%（水电杂项；房租是义务） |
| groceries | 18% |
| dining | 8% |
| transport | 7% |
| subscriptions | 4% |
| shopping | 8% |
| education | 3% |
| entertainment | 2% |
| medical | 3% |
| other | 39% |

四舍五入到美分后，差额塞进 `other`，保证之和等于 total_cap。

### `/budgets` 页

- 选择月份
- 编辑 total_cap
- 编辑各信封（实时显示合计与差额，合计不等不能保存）
- 表上只读列：spent、reserved、spendable（生活支出；已绑义务的流水不在此）
- 链到 `/obligations`：必花项不要填进 housing 信封

cap 是生活计划，living spent 是实际。义务另算。

## 相关文档

- 公式：[03-domain-model.md](03-domain-model.md)
- 义务：[13-obligations.md](13-obligations.md)
- 流水如何增加 flow 目标：[07-transactions.md](07-transactions.md)
