# 11 — Milestones

**Status:** Draft

实现顺序以操作者指定的三条主线为准，不是「先假数据驾驶舱」：

1. **先把 Plaid 数据面板跑通**（真账户、真流水、能看见）
2. **再加手动提交支出**（拍照和手记同一套，对上 Plaid 流水）
3. **再和其他系统联动**（Deals 购物闸门）

目标、限额、义务是同一产品里的规则层，排在这三条之后：没有真流水时先做它们，数字是空的。

每个里程碑结束要有可跑的页面。领域公式仍然单测，但 **M1 的完成定义是 Plaid 数据上屏**，不是手填假账。

## 架构（实现时就按这个长）

```text
interface/     Next.js 页面和 Route Handler
application/   用例
domain/        纯函数（分类是否支出、配对分数…）
adapters/      plaid 最先落地，然后 capture，然后 dealsHttp
```

金额整数美分。页面不自己算统计。绑 `127.0.0.1`。

```text
src/domain/
src/application/
src/adapters/plaid/      ← 第一批适配器
src/adapters/sqlite/
src/adapters/capture/    ← 第二批
src/adapters/dealsHttp/  ← 第三批
src/app/                 dashboard / transactions / captures / shopping
```

## Phase 1 — Plaid 数据面板

目标：打开 Home 能看到 **Bank of America（或 Sandbox）** 的余额和流水，不是手填数字。

### 1a Sandbox 跑通

- Next.js + SQLite + Prisma：`accounts`、`plaid_items`、`transactions`
- `link_token` → Plaid Link → 交换 `access_token`（加密入库）
- `/transactions/sync` 拉 added/modified/removed，存 cursor
- `/dashboard`：账户余额、本月支出合计、分类结构、最近流水
- `/transactions`：列表、pending 标记、手动同步按钮
- `/accounts`：已连接机构、重新授权、断开
- 手动 sync 即可；webhook 能接更好，不阻塞 1a

**完成定义：** 用 Plaid Sandbox 测账连上后，Dashboard 出现余额和一批交易；刷新后再 sync 不重复插入。

### 1b 生产 BoA

- Plaid Production + Bank of America OAuth
- 真账户上屏
- Item 失效时 Dashboard 提示 Update Mode

**完成定义：** 操作者自己的 BoA 余额和近期消费能在本机面板看到。审核卡住时停在 1a，**不跳去购物联动**。

本阶段 **不做**：目标、义务、生活信封编辑、拍照、Deals。Dashboard 就是数据面板。

CSV 仅作 Plaid 失败时的后备，不作为 Phase 1 主路径。

## Phase 2 — 手动提交支出

在已有 Plaid 流水上叠加采集，见 [12-spend-capture.md](12-spend-capture.md)。

- 同一 `Capture`：手填时间/金额/原因，或拍照抽取
- `matchCapture` 对 **Plaid 已同步的 Transaction**
- `/captures` 一个 Inbox、两个入口
- 现金路径：Plaid 里没有的才生成 `source=capture` 流水

**完成定义：** 手记「今天 $47.82 一周买菜」能配上已同步的 Safeway 流水；金额差 $3 不自动绑。拍照与手记不是两个产品。

## Phase 3 — 和其他系统联动

- HTTP 调 `auto-scrabber-cheaper-items`（`/api/deals`、`/api/search`）
- 清单预占、闸门 allow / substitute / block
- Home 闸门块；Deals 宕机不影响 Plaid 面板和采集

**完成定义：** 日用品清单会打穿时拦住；关掉 Deals 后余额和流水仍在。

## Phase 4 — 规则层（目标 / 义务 / 生活限额）

真数据已经在了再加：

- `/goals`、`/obligations`、`/budgets`
- 生活限额 = 收入 − 义务（不减储蓄月存）
- 流水绑 `obligation_id` 后不进生活信封
- 单月房租+生活费不告警「没完成储蓄目标」
- 分配与 drift（余额来自 Plaid）

**完成定义：** 房租义务扣的是可支配，餐饮信封不被房租打爆；生活没超支时 Home 不报储蓄失败。

## v2

- Recurring 自动建议
- 规则版月报
- 投资只读（若需要）

## 明确不要的顺序

- 先用手填假数据做完整驾驶舱，Plaid 放到最后
- 先做购物闸门再接银行
- 先做聊天框 / PDF
- 在财务仓库复制 Flipp 爬虫
- 把拍照和手记做成两套表

## 建议每个 Phase 内部的文件顺序

仍是：该 Phase 用到的 `domain` 测试 → Prisma → adapter → API → 页面。目录契约见 [14-repo-layout.md](14-repo-layout.md)。Phase 1 不要预先创建 captures/shopping/goals 空目录。
