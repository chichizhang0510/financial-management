# 06 — Shopping Gate

**Status:** Draft

闸门拦的是**购物清单**，不是银行卡。Deals 只提供特价事实。清单、预占、决策归本系统。

## 协作关系

```mermaid
sequenceDiagram
  participant U as Operator
  participant F as Finance
  participant D as Deals sidecar

  U->>F: 打开 Home / shopping
  F->>D: GET /api/deals
  D-->>F: deals[]
  U->>F: 把特价加入清单
  F->>F: evaluateGate
  F-->>U: allow / substitute / block + reason
  Note over F: reserved 增加，spent 不变
  U->>F: 结账后标记 bought 或导入流水
  F->>F: reserved 减少，spent 增加
```

本系统不调用 Deals 的 fetch/OCR。失败时见 [02-architecture.md](02-architecture.md) 失败隔离。

## 清单

`PlannedPurchase` 见领域模型。v1 一条意向一行金额。不在财务系统里做份数拆到 `must_buy_n` 的购物车优化器；substitute 只建议「换另一条 Deals 记录」。

加入清单时：

1. 若来自 Deals：复制 `title`、`merchant`、`identity`；`amount_cents` = 广告 `sale_price` 转美分。`sale_price` 为空则拒绝加入，提示去 Deals 看 `deal_text`，或手填金额。
2. `2 for $5`：`sale_price` 是 5 美元（Deals 契约）。v1 把清单金额记 **500 cents**，并在 title 里保留原文。不自动除以 2。
3. 写入 `status=reserved`，立刻 `evaluateGate`。若 decision=`block`，**仍然写入**，但 Home 显示拦住，并建议 dropped。不在 API 层静默丢弃用户动作。

## evaluateGate

输入：

- 当月 groceries envelope：cap、spent
- 所有 `reserved` 且 category=groceries 的合计（含正在评估的清单）
- 当月生活 total_cap、生活 spent、全部 reserved（所有生活类）
- 可选：`candidates[]` 来自 Deals，供 substitute

```
spendable_groceries = groceries.cap − groceries.spent − groceries.reserved
spendable_total     = total_cap − spent_all − reserved_all

if spendable_total < 0:           decision = block
else if spendable_groceries < 0:  decision = block
else:                             decision = allow
```

`reserved` 已含当前清单时，`< 0` 即「加上这单会打穿」。

**substitute**（在否则将 block 时尝试）：

- 仅当清单里存在带 `deal_identity` 的行
- 在 Deals 当前 `list` 结果里找同 `category_ids` 相交、且 `sale_price` 更低、且替换后 `spendable_groceries >= 0` 的一条
- 找到：`decision=substitute`，返回建议 `identity` + 新价格
- 找不到：保持 `block`

总限额打穿时不做 substitute，直接 `block`。

餐饮等其它信封 over **不**改变 groceries 闸门。只有 groceries 信封和总限额参与。

## 文案

`gate_reason` 必须人类可读且含数字，例如：

- `Allow: cart $84, grocery spendable $179.`
- `Block: cart $84, grocery spendable $40.`
- `Substitute: swap Safeway yogurt $0.99 for H Mart $0.79 to fit.`
- `Allow: list empty.`
- `Block: monthly cap exhausted ($12 spendable).`

另附机器字段：`decision`、`spendable_cents`、`cart_cents`、`deals_ok: bool`。

## `/shopping` 页

- 左：当前 Deals staples（`GET /api/deals`），可搜索（`GET /api/search?q=`）
- 右：reserved 清单、合计、闸门结论
- 动作：加入、改金额、dropped、标记 bought
- `bought` 不自动造 Transaction。提示去导入流水或手记一笔。若操作者坚持无流水，允许手记 `POST /api/transactions` 一笔 groceries。

## Deals 不可用

- 已有清单仍按金额评估 allow/block（无 substitute）
- 特价浏览区显示错误，不假装有折扣
- 超时 3s，不重试超过 1 次

## 非目标

- 登录超市会员、领券（Deals 只打标 `conditions.loyalty` / `clip_coupon`，UI 原样展示）
- 按食谱凑齐食材
- 多店路径规划

## 相关文档

- Deals 嵌入：`auto-scrabber-cheaper-items/docs/design/07-embedding.md`
- 领域签名：[03-domain-model.md](03-domain-model.md)
