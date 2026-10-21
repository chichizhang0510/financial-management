# 07 — Transactions

**Status:** Draft

流水以 **Plaid 为主路径**。CSV 只在连不上银行时后备。同一套 Transaction 模型，不改公式。

## 符号

与 Plaid Transactions 一致：**流出（花钱）为正，流入为负**。

| 类别 | amount_cents | 计入 spent | 其它效果 |
|---|---|---|---|
| 支出类 | 通常 > 0 | 是（posted 且未排除） | 冲减对应信封 |
| 支出类退款 | < 0 | 是（减少 spent） | 同上 |
| `income` | < 0 | 否 | 本月已收收入（展示用） |
| `transfer` | 任意 | 否 | 账户间搬家 |
| `credit_card_payment` | 通常 > 0 从支票划出 | 否 | 避免还款再计一次消费 |
| `savings_transfer` | > 0 表示「去储蓄」 | 否 | 计入 flow 目标 current |
| `refund` | 不要用。退款走负的支出类 | | |

信用卡消费：在信用卡账户记正的支出类，日期用消费日。之后支票还信用卡：`credit_card_payment`，不计 spent。

## 是否计入本月

规则见领域 `counts_as_spend`。时区 `America/Los_Angeles` 的日历日。pending 不计。

## CSV（后备摄入）

文件：UTF-8。第一行表头。BoA 导出列名不稳定，用映射配置，默认：

| CSV 列（试探） | 字段 |
|---|---|
| Date / Posted Date | date |
| Description / Name | name |
| Amount | 见下 |
| Type | 可选，辅助判断收入 |

金额列：若 CSV 已是「支出为负」（常见银行导出），导入时**取反**后写入（系统内部支出为正）。配置项 `csv_amount_sign`: `bank_outflow_negative`（默认）| `plaid_outflow_positive`。

去重：`external_id = sha256(date|name|amount_cents|account_mask?)`。重复行跳过并计入报告 `skipped_duplicate`。

分类：v1 先规则后手改。

1. 用户映射表：merchant 子串 → category  
2. 默认：`other`  
3. 名称匹配 `TRANSFER` / `ZELLE` / `PAYMENT THANK YOU` → `transfer` 或 `credit_card_payment`  
4. 名称匹配 `SAVINGS` 且像内部转账 → 提示用户确认 `savings_transfer`

导入 API 返回：`imported`、`skipped_duplicate`、`failed[]`（行号+原因）。部分成功是正常结果，HTTP 200。

手记：`POST /api/transactions` 同样走符号与分类校验。

## 改分类与排除

- `PATCH` category、excluded  
- 排除的交易立即退出 spent  
- 不提供「拆分一笔到多个信封」（v2）

## Plaid Adapter（Phase 1 主路径）

端口：

```
sync(item): added[] / modified[] / removed[]
```

映射：

- `pfc_primary` → 本系统 category（表见下）
- `pending` → `posted = !pending`
- `amount` 已是流出为正，不再取反
- `transaction_id` → `external_id`
- 不把完整 raw payload 无限制入库；只存展示需要的键（date、name、merchant、amount、category、pending）

PFC 粗映射（v1.1 可调，改此表需改测试）：

| Plaid PFC 一级（示例） | category |
|---|---|
| FOOD_AND_DRINK / Restaurants | dining |
| FOOD_AND_DRINK / Groceries | groceries |
| RENT_AND_UTILITIES | housing |
| TRANSPORTATION | transport |
| GENERAL_MERCHANDISE | shopping |
| TRANSFER_IN / TRANSFER_OUT | transfer |
| LOAN_PAYMENTS / Credit card | credit_card_payment |
| INCOME | income |
| 其它 | other |

生产 BoA 需要 Plaid Production + OAuth，在 Phase 1b 做。Sandbox 1a 先跑通。

Webhook 与加密 token 见 [10-security.md](10-security.md)。Phase 1a 可以先手动 sync，1b 再补 webhook。

## 循环扣款

v1：`/recurring` 手填。  
v1.1：同商户近似金额、间隔 28–31 天，至少 3 次 → 建议一条 RecurringCharge，需用户确认后才进 Home「未来 14 天」。

## `/transactions` 页

- 月筛选、分类、搜索、pending 开关
- 改分类、排除、**绑定义务**（房租学费不进生活信封）
- 导入 CSV
- 高亮 `?highlight=<id>` 供 Home 异常跳转
- 已绑定采集的行显示链接；未绑定的支出类可「补采集」（拍照或手记）

人手记支出走 Capture（时间/金额/原因），不要用本页的手记流水当主入口。拍照与手记同一体系见 [12-spend-capture.md](12-spend-capture.md)。生活 `spent` 只计未绑义务的流水。义务绑定见 [13-obligations.md](13-obligations.md)。

## 相关文档

- 计入规则：[03-domain-model.md](03-domain-model.md)
- 支出采集：[12-spend-capture.md](12-spend-capture.md)
- 义务：[13-obligations.md](13-obligations.md)
- 安全：[10-security.md](10-security.md)
