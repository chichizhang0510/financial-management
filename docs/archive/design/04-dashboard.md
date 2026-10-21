# 04 — Home Dashboard

**Status:** Draft

Home 的**最终形态**见下文。实现顺序见 [11-milestones.md](11-milestones.md)：**Phase 1 只做数据面板**（Plaid 余额、分类支出、流水），目标和闸门后上。

样例视觉以本文和领域公式为准，数字是假的、仅作示意。

## 十秒内要回答的五件事

1. 现在有多少钱，每笔钱承担什么任务？
2. 这个月**生活**花得对不对，还剩多少可以花？（房租学费已先扣）
3. 储蓄和总目标在不在轨道上？
4. 相对计划是盈余还是亏空？（三种口径分开写）
5. 下一步做什么——尤其是日用品还能不能买？

## 页面结构（顺序固定）

第一屏必须能扫完告警、四指标、分配、本月支出条。其余可以再往下滚。

```text
[月份 year_month]  [freshness]
alerts（0～2 条；0 条则不渲染）
四指标
钱的任务（分配条 + 表）+ 账户位置（辅）
本月瀑布：收入 − 义务 = 给生活（储蓄不插在中间扣）
本月生活已花 vs 限额 + 按日累计 vs 节奏线
分类信封表（超支/接近默认展开，其余可折）
目标表
购物闸门
未来 14 天循环扣款
异常（最多 5）
账户与同步
```

历史月：节奏线用整月；闸门仍可看，但文案标明「历史月不用于本周采购决策」；预占只属于当前月。

## 模块

### 月份与新鲜度

- 默认当前月，可切已有 Budget 的月份。
- `last_synced_at` 为空：显示「流水尚未导入」，不是错误。
- 有账户且超过 48h 未同步：告警级 freshness。

### 告警

只放现在要处理的事。文案必须带数字和去哪一页。例如：

- `Dining over by $60. Groceries still have $263. Review /budgets.`
- `Travel behind by $900.` 仅当不是「本月房租+生活已按计划」造成的；见 month_plan_ok
- `Assignment drift $420 vs cash. Rebalance /goals allocations.`
- `BoA item needs re-auth.`（v1.1）

无告警不渲染该条。支出采集：仅当 `needs_review > 0`，或本月至少 3 笔支出类流水没有绑定 Capture 时，才加一条链到 `/captures`。

### 四指标

| 指标 | 字段 | 点击 |
|---|---|---|
| 流动净资产 | `liquid_net_worth_cents` | `/accounts` |
| 本月预算盈余 | `budget_surplus_cents`（生活限额 − 生活已花） | `/budgets` |
| 支出节奏 | 已用% / 已过% ；副文案写 `pace_surplus` | 页内趋势图 |
| 目标健康 | `N of M on track` | `/goals` |

禁止用「本月总支出」替代预算盈余。

### 总金额分布

两层，禁止合成一张饼图冒充「分布」。

1. **任务（主）：** emergency / 各 stock goal / obligation:* / operating / unassigned / drift  
2. **账户（辅）：** 各 `include_in_cash` 账户余额。信用卡欠款在表里单列负债，不画进现金饼。

若全部现金在 `unassigned`，加一条 info 告警：先给钱派任务。

### 每月生活支出

在进度条之前先画瀑布：收入 → 义务 → 生活限额。不要把计划月存画成已扣款。义务未付标「应付未付」，不标生活亏空，也不标本月目标失败。

然后三件套（数字都是生活口径）：

1. 总限额进度条：spent / cap；颜色按总信封 status
2. 折线：横轴日期，纵轴累计 spent；第二条为线性节奏；水平参考线为 `total_cap`
3. 分类表：Category, Cap, Spent, Remaining, Status

日用品行视觉上可强调（仍用同一表格）。

### 目标

一行一个未归档目标：名称、current/target、月存、status、落后时的 shortfall 或预计推迟。

流量目标和存量目标在表上用 kind 区分，避免用户拿「今年已存」和「应急金余额」比。

### 购物闸门

固定一块，即使 Deals 宕机也要占位。

显示：groceries cap、spent、reserved、spendable、清单合计、decision、reason。  
当前月才显示本周特价 3 条（从 Deals list 里挑 groceries 相关、有 `sale_price` 的）。历史月隐藏特价列表。

闸门规则见 [06-shopping-gate.md](06-shopping-gate.md)。

### 未来 14 天

`RecurringCharge.next_date` 在 today..today+14。按日期排序。v1 无数据则整块不渲染（不要空表）。

### 异常

规则见领域第 6 节。点击进 `/transactions?highlight=`。

### 账户

名称、mask、余额、source、last_synced_at。信用卡显示欠款。

## 空与部分数据

| 条件 | 行为 |
|---|---|
| 无 Budget 当月 | 四指标里预算类显示「先设限额」；链到 `/budgets`。分配和目标仍显示 |
| 无 Goal | 目标健康 `0 of 0`；目标表不渲染 |
| 无 Allocation | 分配视为 100% unassigned = cash_total |
| 无 Transaction | spent=0，节奏仍可算；文案「尚未导入流水」 |
| Deals 失败 | 闸门 decision 仍按清单金额算；特价列表隐藏；reason 附 `deals_unavailable` |
| 无 PlannedPurchase | reserved=0；闸门显示「清单为空」+ allow |

## 不放在 Home 的东西

| 内容 | 去向 |
|---|---|
| 逐笔流水 | `/transactions` |
| 编辑目标 / 月存 | `/goals` |
| 编辑限额 | `/budgets` |
| 编辑房租学费等义务 | `/obligations` |
| 连接银行 | `/accounts` |
| 完整海报 | Deals 自己的 UI 或 `/shopping` |
| 支出采集（图、原因、人审） | `/captures` |
| 长报告 | `/reports`（v2） |

## 着色（整站）

| status | 条件 |
|---|---|
| ok / 正常 | 信封 remaining ≥ 20% cap；目标非 behind |
| near / 接近 | 已花 ≥ 80% cap 且未 over |
| over / behind | 超信封或目标 behind |
| stale | 同步过期或失败 |

分类超支 ≠ 整月失败。闸门按信封判；仅当总限额 `spendable_all ≤ 0` 时全局拦住。

## 相关文档

- 领域公式：[03-domain-model.md](03-domain-model.md)
- 支出采集：[12-spend-capture.md](12-spend-capture.md)
- 义务：[13-obligations.md](13-obligations.md)
- 页面清单：[08-pages.md](08-pages.md)
