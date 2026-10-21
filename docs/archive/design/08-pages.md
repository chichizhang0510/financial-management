# 08 — Pages

**Status:** Draft

v1 全是本机 Web。无营销站、无多租户登录。`/` 重定向到 `/dashboard`。

实现顺序：先 `/dashboard` + `/accounts` + `/transactions`（Plaid），再 `/captures`，再 `/shopping`，最后 `/goals` `/budgets` `/obligations`。

导航随 Phase 增加，不要一开始把未做的页放进菜单。

## `/dashboard`

规范：[04-dashboard.md](04-dashboard.md)。只读。月份 query：`?month=YYYY-MM`。

## `/goals`

- 未归档目标列表（stock / flow 分组）
- 创建、归档、改月存与 deadline
- 分配编辑：emergency、operating、各 stock、unassigned
- 展示 cash_total、drift
- 空状态：引导建应急金 stock 目标

校验失败（insufficient_unassigned 等）在页内显示，不静默打折扣。

## `/budgets`

- 月选择
- total_cap
- 8 信封全表；合计必须等于 cap 才能保存
- 只读 spent / reserved / spendable
- 「复制上月」按钮，当月已有数据时需确认覆盖信封（不覆盖 spent）

无当月预算：表单用建议 cap + 默认比例，保存才创建行。建议 cap 已扣除义务。页上提示：房租学费去 `/obligations`。

## `/obligations`

见 [13-obligations.md](13-obligations.md)。必花项：节奏、本月扣额、已付、sinking。

## `/shopping`

见 [06-shopping-gate.md](06-shopping-gate.md)。Deals 失败时清单仍可手加金额。

## `/transactions`

见 [07-transactions.md](07-transactions.md)。

## `/captures`

见 [12-spend-capture.md](12-spend-capture.md)。同一页：**拍照** 与 **记一笔**（时间、金额、原因），同一 Inbox 与配对。

## `/accounts`

- 手填账户：名称、类型、余额、是否计入现金
- 余额是 v1 现金真相源（直到 Plaid）
- v1.1：Connect Plaid、断开、Update Mode 重新授权
- 排除账户：不计现金、其流水默认 excluded

## `/reports`（v2）

v1 路由可 404 或不出现在导航。不要先做 LLM 报告。

## 全局 UI 规则

- 金额：`$1,234.56`；亏空红色（用语义色，不是装饰）
- 日期：`Aug 16, 2026` 这种本地短格式
- 不要在客户端重算盈余；只渲染 API
- 空块：整节不渲染（与 Dashboard 文档一致），不要「暂无数据」大卡片堆砌
- 写操作成功后回到相关只读数字（保存限额后预算表只读列刷新）

## 相关文档

- Home：[04-dashboard.md](04-dashboard.md)
- 支出采集：[12-spend-capture.md](12-spend-capture.md)
- 义务：[13-obligations.md](13-obligations.md)
- API：[09-api.md](09-api.md)
