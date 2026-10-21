# 02 — Architecture

**Status:** Draft

## 原则

本系统回答的问题是：给定目标、限额、账户余额和（可选）流水、购物清单与支出采集，算出驾驶舱上的每一个数字，给出购物闸门结论，并把采集记录配到银行支出。

领域计算必须是纯函数，可单测、不碰 IO。Plaid、CSV、Deals HTTP、收据抽取、SQLite 都是适配器。页面不得自己重算「预算盈余」或配对分数。

## 系统上下文

```mermaid
flowchart LR
  op[Operator]
  web[Finance Web]
  db[(SQLite)]
  img[data/receipts]
  deals[Deals sidecar HTTP]
  csv[CSV fallback]
  vis[Vision LLM]
  plaid[Plaid]

  op --> web
  web --> db
  web --> img
  web --> deals
  web --> csv
  web --> vis
  web --> plaid
```

Deals 是已实现的独立组件，默认本机 HTTP：

- `GET /api/deals`
- `GET /api/search?q=`
- `POST /api/run`

契约见 Deals 仓库 `docs/design/05-api-contract.md` 与 `07-embedding.md`。财务系统只当客户端。不要 import `deals.fetch`。

v1 先接 Plaid。Deals sidecar 到 Phase 3 才连。Deals 未启动时，数据面板和采集不受影响。

## 进程与技术栈（v1）

| 部分 | 选择 | 原因 |
|---|---|---|
| 界面 + API | Next.js App Router + TypeScript | Home 是主交付物 |
| 数据 | SQLite | 与 Deals 一样本机单文件，一人够用 |
| 访问层 | Prisma | 迁移和类型 |
| 金额 | 整数美分 `amount_cents` 存库；展示时格式化为元 | 避免浮点 |
| 特价 | `DEALS_BASE_URL`，默认 `http://127.0.0.1:8000` | 与 Deals `serve` 对齐 |
| 银行 | **Plaid 第一批**。CSV 仅后备 | 先把数据面板跑通 |
| 小票图 | `data/receipts/` 本地文件 | 不进数据库 BLOB；手记可以无图 |
| 拍照抽取 | `ReceiptExtractor`：Vision LLM 主路径，Tesseract 降级 | 只服务 Capture 的 photo 入口；手记不调用 |

不做：Clerk、Redis、独立 Job 集群。需要定时时，用本机 cron / launchd 调一个 sync 路由，或操作者手动导入。

## 仓库目录

具体树、依赖规则、Phase 1 会创建哪些文件：[14-repo-layout.md](14-repo-layout.md)。

摘要：`src/domain` → `src/application` → `src/adapters` → `src/app`。功能不按顶层文件夹拆开。

## 分层

```text
interface/     页面、Route Handler。只调 application。
application/   用例：GetDashboard、UpsertGoal、EvaluateGate、ImportCsv
domain/        实体 + 纯函数：surplus、pace、goalStatus、gate
adapters/      sqlite、plaid（先）、capture、dealsHttp（后）、csv（后备）
```

依赖方向：`interface → application → domain`。`application` 通过端口调适配器。`domain` 不 import Next、Prisma、fetch。

### 领域里必须纯计算的东西

- 预算盈余、节奏盈余、目标缺口
- 目标状态（ahead / on_track / behind）
- 信封状态（ok / near / over）
- 闸门（allow / substitute / block）
- 一笔交易算不算本月支出
- 支出采集与流水的配对分数与是否 auto_link

这些函数的输入输出在 [03-domain-model.md](03-domain-model.md) 写死。UI 和 SQL 里禁止出现第二套公式。

## 用例（application）

| 用例 | 职责 |
|---|---|
| `GetDashboard` | 读本月预算、目标、分配、已花、预占、账户余额，组装 Home DTO |
| `UpsertGoal` | 写目标；存量目标同步对应 allocation |
| `SetMonthBudget` | 写生活限额与分类信封；分类之和必须等于总限额 |
| `UpsertObligation` | 写房租学费等义务；影响建议生活 cap |
| `SetAllocations` | 写现金任务；之和应等于现金总额，差额进未分配或报漂移 |
| `EvaluateGate` | 给定清单，调领域闸门；需要特价时问 Deals |
| `AddPlannedPurchase` | 写入预占后再 EvaluateGate |
| `ImportTransactions` | CSV（及之后 Plaid）归一成 Transaction，再重算已花 |
| `ListTransactions` | 筛选、改分类、排除 |
| `CreateCapture` | 拍照或手记（时间/金额/原因）；有图则抽取 |
| `MatchCapture` | 领域配对；两种入口共用 |
| `ConfirmCaptureMatch` | 人审确认/否决/记现金 |

`GetDashboard` 返回的 JSON 与 Home 一一对应，见 [09-api.md](09-api.md)。前端不拼四指标。

## 数据所有权

| 数据 | 所有者 |
|---|---|
| 目标、限额、分配、清单、闸门结论、支出采集与配对 | 本系统 |
| 采集图片文件 | 本机磁盘 `data/receipts/`（可无图） |
| 特价海报、售价、how_to_buy | Deals |
| 银行余额与流水 | 银行；本系统只存同步副本 |
| 操作者身份 | v1 无账户体系，整库即一人 |

## 时间与月份

- 所有「本月」按 `America/Los_Angeles` 的日历月。
- `year_month` 字符串 `YYYY-MM`。
- 「已过天数」：今天日期（含）减去月初 + 1。月末天数用该月实际天数。
- 仪表盘默认当前月，可切历史月；历史月的节奏线用月末，不再用「今天」。

## 配置

环境变量（不要进 git）：

| 变量 | 含义 |
|---|---|
| `DEALS_BASE_URL` | 特价 sidecar |
| `DATABASE_URL` | SQLite 路径，如 `file:./data/finance.db` |
| `RECEIPT_LLM_API_KEY` | 仅拍照抽取；空手记仍可用 |
| `PLAID_*` | Phase 1 就需要：client_id、secret、环境 |

应用配置（可进仓库的示例）：时区、货币、默认分类列表、Deals 超时（建议 3s）。

## 失败隔离

| 故障 | Home 行为 |
|---|---|
| Deals 宕机 | 闸门卡片报错；其余模块正常 |
| 无 Plaid / 未连接 | 数据面板提示连接银行，不展示假余额 |
| 分配之和 ≠ 现金 | 告警「分配漂移」，仍渲染 |
| 抽取器失败 | 该条 Capture `failed`，可改手填三个必填再匹配；Home 其它模块正常 |
| CSV 部分行失败 | 导入报告列出行号；成功行照常入库 |

## 相关文档

- 领域：[03-domain-model.md](03-domain-model.md)
- 闸门：[06-shopping-gate.md](06-shopping-gate.md)
- 流水：[07-transactions.md](07-transactions.md)
- 支出采集：[12-spend-capture.md](12-spend-capture.md)
- 义务：[13-obligations.md](13-obligations.md)
