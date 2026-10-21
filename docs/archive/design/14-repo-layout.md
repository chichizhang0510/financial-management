# 14 — Repository layout

**Status:** Draft

一个 Next.js 仓库。特价系统仍在旁边的 `auto-scrabber-cheaper-items`，本仓库不嵌爬虫、不 vendor 它的 `src/deals`。

代码按**层**分目录，不按「目标 / 购物 / 小票」各开一个顶层包。功能增量是往已有层里加文件，见 [11-milestones.md](11-milestones.md)。

## 目标树

```text
FinancialManagement/
  docs/                          设计契约（已有）
  prisma/
    schema.prisma
    migrations/
  data/                          gitignore：finance.db、receipts/
  tests/
    domain/                      纯函数，无 Next、无网络
    application/                 用例 + 内存/假适配器
    adapters/                    可选；Plaid 用 Sandbox 或录制夹具
  src/
    domain/                      零 I/O
      money.ts                   美分、格式化
      category.ts                支出类枚举、PFC 映射表
      spend.ts                   counts_as_spend / living_spend
      month.ts                   洛杉矶日历月、elapsed_days
      match-capture.ts           Phase 2
      gate.ts                    Phase 3
      obligation.ts              Phase 4
      goal.ts                    Phase 4
      budget.ts                  Phase 4
    application/                 一个用例一个文件
      get-dashboard.ts
      connect-plaid.ts           Phase 1
      sync-transactions.ts       Phase 1
      list-transactions.ts
      create-capture.ts          Phase 2
      match-capture.ts
      evaluate-gate.ts           Phase 3
      upsert-obligation.ts       Phase 4
      ports.ts                   适配器接口（PlaidPort、DealPort…）
    adapters/
      db/
        prisma.ts                PrismaClient 单例
        repos.ts                 把 Prisma 行 ↔ domain 类型
      plaid/                     Phase 1 第一批
        client.ts
        link.ts
        sync.ts
      capture/                   Phase 2
        extract-vision.ts
        extract-tesseract.ts
        store-image.ts
      deals-http/                Phase 3
        client.ts
      csv/                       后备，不挡 Phase 1
        parse.ts
    bootstrap.ts                 唯一接线处：port → 真适配器
    app/                         Next App Router = interface
      layout.tsx
      page.tsx                   重定向 /dashboard
      dashboard/page.tsx
      accounts/page.tsx
      transactions/page.tsx
      captures/page.tsx          Phase 2 再加
      shopping/page.tsx          Phase 3
      goals/page.tsx             Phase 4
      budgets/page.tsx
      obligations/page.tsx
      api/
        dashboard/route.ts
        plaid/link-token/route.ts
        plaid/exchange/route.ts
        plaid/sync/route.ts
        plaid/webhook/route.ts
        accounts/route.ts
        transactions/route.ts
        captures/route.ts        Phase 2
        shopping/…               Phase 3
        obligations/route.ts     Phase 4
      _components/               只吃 API JSON 的展示件，不算领域
  .env.example
  package.json
  tsconfig.json
```

Phase 1 **不要**创建 `captures/`、`shopping/`、`goals/`、`adapters/deals-http/`。目录随里程碑出现，避免空壳。

## 依赖规则

| 目录 | 可以 import | 禁止 |
|---|---|---|
| `domain/` | 自己、标准库 | `next`、Prisma、`fetch`、`fs`、环境变量 |
| `application/` | `domain`、`ports.ts` | Prisma、Plaid SDK、Next |
| `adapters/` | `domain` 类型、第三方 SDK、`fs` | `application` 里的用例互相抄；不要从 adapter 调 `app/` |
| `app/api/` | `bootstrap` 或 `application` | 在 route 里写 Plaid HTTP、写公式 |
| `app/**/page.tsx` | `_components`、`fetch('/api/…')` | `domain`、Prisma、Plaid secret |

`bootstrap.ts` 是唯一 `new PlaidClient` / `new PrismaClient` 的地方。测试里用假 `PlaidPort` 换掉它。

## 和 Next 的边界

- 浏览器只打 `/api/*`。密钥、access_token、Prisma 只在 Route Handler。
- `_components` 可以是 Client Component，但 props 已是美分整数和算好的 DTO。
- 不要用 Server Action 把 Plaid secret 泄漏到客户端 bundle。Phase 1 用 Route Handler 足够。

## 测试放哪

- 公式：`tests/domain/*.test.ts`，与 `src/domain` 同名。
- 同步去重、cursor：`tests/application/sync-transactions.test.ts`，注入假 Plaid。
- 不测「Plaid 云是否活着」当默认 CI。Sandbox 联调是手工或单独脚本 `scripts/plaid-sandbox-check.ts`（需要时再加）。

## 数据文件

| 路径 | git |
|---|---|
| `data/finance.db` | 否 |
| `data/receipts/` | 否 |
| `prisma/schema.prisma` | 是 |
| `.env` | 否 |
| `.env.example` | 是，空值 |

`DATABASE_URL=file:./data/finance.db`（相对仓库根）。

## 不要出现的结构

- `src/features/plaid/`、`src/features/shopping/` 再各写一套 domain（会把公式复制三份）
- `src/pages/`（用 App Router）
- 把 Deals 仓库拷进 `vendor/`
- `src/lib/utils.ts` 大杂烩（钱、日期放 `domain/`）

## Phase 1 实际会落到磁盘上的

```text
prisma/schema.prisma
src/domain/money.ts
src/domain/category.ts
src/domain/spend.ts
src/domain/month.ts
src/application/ports.ts
src/application/connect-plaid.ts
src/application/sync-transactions.ts
src/application/get-dashboard.ts      # 数据面板 DTO，不是完整驾驶舱
src/adapters/db/
src/adapters/plaid/
src/bootstrap.ts
src/app/layout.tsx
src/app/dashboard/page.tsx
src/app/accounts/page.tsx
src/app/transactions/page.tsx
src/app/api/plaid/…
src/app/api/dashboard/route.ts
tests/domain/
```

## 相关文档

- 层职责：[02-architecture.md](02-architecture.md)
- 实现顺序：[11-milestones.md](11-milestones.md)
