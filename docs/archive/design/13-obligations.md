# 13 — Obligations（未来必花，先扣可支配）

**Status:** Draft

房租、学费、保险、固定贷款这类钱**一定会花**，而且不是「这个月生活过得好不好」。它们必须：

1. **先**从本月可支配里扣掉
2. **不**进入生活支出 budget（`total_cap` 与分类信封）
3. 实际扣款绑到该义务后，**不**计入生活 `spent`，因此不会把餐饮/买菜信封打爆

Netflix、下馆子、超市仍是生活支出。不要把所有循环扣款都标成义务；由操作者声明「这是必花」。

## 和已有概念的差别

| | 生活预算 | 义务 Obligation | 储蓄目标 |
|---|---|---|---|
| 例子 | 买菜、吃饭、购物 | 房租、学费 | 应急金、旅行 |
| 是否自愿 | 可压 | 合同/学期已定 | 自己设 |
| 本月怎么处理 | 信封卡住 | 先从可支配扣除，**当月账上就是房租/学费** | 只计**实际存进去的钱**。付房租、花生活费不叫没完成储蓄 |
| 过账后 | 计入 living spent | 计入 committed paid，不进信封 | `savings_transfer`，不是支出 |

**一笔钱只归一类。** 房租就是房租，生活费就是生活费。禁止再从同一笔里扣一次「本月储蓄任务」并因此标目标失败。

当月叙事（闭合月）：

```
收入
− 本月义务（房租学费等）     → 义务，不是生活，也不是储蓄缺口
− 本月生活 spent             → 生活，不是储蓄缺口
= 当月结余 residual
```

结余才可能变成储蓄。结余≈0（义务+生活用完收入）→ 本月**不**判定储蓄目标 behind。

建议生活限额**不再预先减掉储蓄月存**：

```
预期月收入
− 本月义务 committed_this_month
= 建议生活限额 suggested_living_cap
```

若操作者仍想按月存，Home 只显示一句参考：「若还要存 $X，生活最多花 $Y」。这不是第二把扣款，也不改 `total_cap` 默认值，也不单独产生「未完成目标」告警。

`total_cap` **只表示生活支出上限**。

## 实体 Obligation

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| name | text | Rent、Fall tuition |
| amount_cents | int | > 0。每月租或整笔学费 |
| cadence | text | `monthly` / `yearly` / `once` |
| due_on | date | `once` / `yearly` 的下一次应付日。`monthly` 可空 |
| day_of_month | int | `monthly` 用 1–28。避免 29–31 |
| reserve_mode | text | `due_month` / `sinking` |
| active | bool | |
| notes | text | 可空 |

`reserve_mode`：

- `due_month`：只在应付的那个日历月从可支配扣全额。房租默认这个。
- `sinking`：从今天到 `due_on` 按剩余整月数摊销，**每个月**从可支配扣一截，避免学费到月才把生活限额砍光。学费、年保默认这个。

`monthly` + `sinking` 无意义，保存时改成 `due_month`。

`once` 付清：绑上一笔过账流水且金额 ≥ obligation 后，将 `active=false`（或 status=`paid`；v1 用 active=false）。

可选 allocation：`job = obligation:<id>`，表示支票里已经为这笔义务留着的现金。这是标签，不是第二笔扣减。瀑布只扣 `committed_this_month` 一次。

## 本月扣多少

```
committed_this_month(ob, month) =
  if !ob.active: 0
  else if reserve_mode == due_month:
    若该月是应付月则 amount_cents 否则 0
  else:  # sinking
    months_left = 从 month 月初到 due_on 的剩余日历月数（含本月，至少 1）
    floor(amount_cents / months_left)
    已过应付日仍 active 则本月扣剩余全额
```

应付月：

- `monthly`：每个月都是
- `once`：`due_on` 落在该月
- `yearly`：`due_on` 的月日每年一次

`committed_this_month_total = sum(committed_this_month)`  
`suggested_living_cap = expected_monthly_income − committed_this_month_total`

若结果 ≤ 0：不自动写 Budget，提示义务已超过收入。  
**不要**再减 `monthly_contribution`。储蓄不是第三笔和房租抢同一笔收入的「未完成」。

参考值（只展示）：

```
living_if_save = suggested_living_cap − sum(goal monthly_contribution)
```

`living_if_save` 可为负，仅文案「若仍按计划存，生活会不够」，不写进 Budget，不标 behind。

## 过账了也不进生活信封

Transaction 增加可选 `obligation_id`。

```
counts_as_living_spend(tx, month) =
  counts_as_spend(tx, month)
  && tx.obligation_id is null
```

`counts_as_spend` 定义不变（含 housing 等支出类）。Dashboard 的 `spent_cents`、信封、节奏、闸门、预算盈余 **全部改用 living spend**。

```
committed_paid(month) = sum(spend_amount) where counts_as_spend && obligation_id 非空
```

绑定义务的房租不会出现在 `housing` 信封里。未绑定的房租若被 CSV 标成 `housing`，仍会进生活信封——这是错账，Home 可提示「有大额 housing 未绑义务」。

绑定：人手在流水上选义务，或 Capture 确认时选义务（房租转账小票）。v1 不做自动「商户名含 RENT」。金额差由人确认，不自动拆溢额。

## 现金瀑布（Home 必有）

在「本月生活已花 vs 限额」**之前**画一条分配：

```
收入 → 义务（房租/学费） → 剩下给生活
```

不要把「计划月存」插在中间当第三笔已扣款。储蓄若发生，出现在结余里。

义务条显示名称与本月扣额、是否已付。未付标「应付未付」，不是生活亏空，也不是目标失败。

生活限额进度条必须写 **Living budget**。若生活未超支且义务已付/未到期，即使本月没有 `savings_transfer`，也不出「未完成储蓄目标」告警。

## `/obligations` 页

- 列表：名称、节奏、下一次、本月扣额、本月已付
- 新建：房租（monthly / due_month）、学费（once / sinking）
- 归档 / 停用
- 不在 `/budgets` 里把房租填进 housing 信封——页上写一句：必花项来这里

`/budgets` 的建议 cap 用上面公式；信封默认比例不再把房租算进 housing：

| category | 占 living cap |
|---|---|
| housing | 8%（水电杂项，不是房租） |
| groceries | 18% |
| dining | 8% |
| transport | 7% |
| subscriptions | 4% |
| shopping | 8% |
| education | 3% |
| entertainment | 2% |
| medical | 3% |
| other | 39% |

订阅若也是「必花」，应建成 Obligation，不要既进义务又进 subscriptions 信封。

## 未来 14 天

Home upcoming = 未来 14 天到期的 **义务** + 仍为生活向的 RecurringCharge（Netflix 等）。义务优先显示。

RecurringCharge 继续只表示生活向循环扣款。不要把房租再抄一份进 RecurringCharge。

## 闸门

`spendable_total` 用 living cap 与 living spent。付学费不会让买菜闸门变 block（除非生活限额本身已经见底）。

## 非目标

- 自动从银行识别「这是房租」
- 义务分期贷款摊销表、利息
- 用义务代替应急金（没钱付房租是义务未付，不是目标 behind）

## 相关文档

- 公式：[03-domain-model.md](03-domain-model.md)
- 建议 cap：[05-goals-budgets.md](05-goals-budgets.md)
- 流水绑定：[07-transactions.md](07-transactions.md)
