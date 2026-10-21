# 12 — Spend Capture（拍照与手记同一功能）

**Status:** Draft

这是**一种功能、一条记录、一套配对**，不是「OCR 产品」外加「记账表单」。

操作者用两种入口说同一句话：「这笔钱什么时候花的、花了多少、为什么」。

| 入口 | 怎么填字段 |
|---|---|
| 拍照 | 图 → 抽取器填时间、金额、商户、行项目；操作者补 **原因** |
| 手记 | 操作者直接填 **时间、金额、原因**；商户/分类可选；以后仍可补一张图 |

两条入口都生成 `Capture`，都走同一个 `matchCapture`，都可能绑到同一笔银行流水。页面是同一个 Inbox，不是两个模块。

银行流水仍是卡账「花了多少」的真相。Capture 是操作者侧的证据和注释（买了什么、为什么花）。现金/未刷卡时，可以从这条 Capture 生成 `source=capture` 的 Transaction，公式才把它算进 `spent`。

不要用 `POST /api/transactions` 当「我刚花了一笔」的主入口。那是改分类、排除、导入。人记支出一律走 Capture。

## 要解决的问题

银行只有一行 `SAFEWAY #3142  $47.82`，没有「周补货」或「请同事吃饭」。拍照能补行项目；手记能补原因。对账、信封、原因要落在同一对象上，否则会出现半张小票、半条备忘对不上同一笔卡。

配对是本机纯函数。Vision 只看图片，不看银行数据。手记路径不调用模型。

## 两种入口，同一条流水线

```mermaid
flowchart TD
  photo["拍照上传"] --> cap[Capture]
  form["手填：时间 / 金额 / 原因"] --> cap
  photo --> x[ReceiptExtractor]
  x --> cap
  cap --> match["matchCapture 纯函数"]
  match -->|高置信唯一| linked[matched]
  match -->|有候选| review[needs_review]
  match -->|无候选| wait[unmatched：等流水或记现金]
```

允许后补：手记之后再贴图；拍照之后再写原因。还是这一行 Capture，再跑一次匹配。

## 实体

### Capture

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | |
| entry | text | `photo` / `manual`。贴图不改 entry；用 `image_path` 是否为空判断有没有图 |
| status | text | 与下表相同 |
| spent_at | timestamp | **发生时间**，洛杉矶时区。手记必填。拍照从抽取日期来，时刻未知则当天 12:00 |
| amount_cents | int | **总额**，手记必填。拍照抽 total。匹配用这个 |
| reason | text | **原因**。手记必填。拍照可空，审核页应补。配对不用这个字段 |
| merchant_name | text | 可空。拍照常有；手记可选 |
| category | text | 可空。手记可选，默认空，确认绑定时再写到流水 |
| image_path | text | 可空。手记无图 |
| content_sha256 | text | 有图才填，用于去重 |
| mime | text | 可空 |
| subtotal_cents / tax_cents | int | 可空，多来自拍照 |
| card_last4 | text | 可空 |
| store_label | text | 可空 |
| extractor | text | `vision_llm` / `tesseract` / `manual` / `none` |
| extract_confidence | int | 手记固定 100。拍照 0–100 |
| raw_extract | jsonb | 可空 |
| transaction_id | uuid | 确认后的流水；可空。全局唯一 |
| match_score | int | 可空 |
| match_reasons | jsonb | 可空 |
| created_at | timestamp | |
| extracted_at | timestamp | 可空 |

手记校验：`spent_at`、`amount_cents > 0`、`reason` 去空白后非空。缺一则 400 `capture_incomplete`。

拍照校验：必须有图。抽出后若缺 `amount_cents` 或 `spent_at`，status=`needs_review`，禁止 auto_link，直到人补上。

`transaction_id` 全局唯一：一笔流水最多绑一条 Capture，一条 Capture 最多绑一笔流水。

### CaptureLine

仅拍照（或后补图）才有。字段：position、raw_text、name、quantity、unit_price_cents、line_total_cents、category_hint。外键 `capture_id`。不计 `spent`。

手记默认 0 行。不要把 `reason` 拆成假行项目。

### status

| 值 | 含义 |
|---|---|
| `uploaded` | 仅拍照：图在，还没抽 |
| `extracting` | 仅拍照 |
| `needs_review` | 有候选，或拍照缺关键字段 |
| `matched` | 已绑流水 |
| `unmatched` | 无合格候选（流水未到，或对不上） |
| `cash` | 记为现金/非卡，并生成 `source=capture` 流水 |
| `failed` | 图不可读 |
| `rejected` | 否决候选且不标现金 |

手记保存后立刻 `matchCapture`，不会经过 `uploaded`。

## 拍照抽取（只是入口适配器）

端口仍为 `extract(image_bytes, mime) → CaptureExtract`（merchant、spent_at/date、金额、行、last4、confidence）。

实现顺序、HEIC、磁盘路径 `data/receipts/`（目录名可保留）见原约定：Vision 主路径，Tesseract 从不自动配对，不调用 `deals.fetch.ocr`。

抽出后把字段写入**同一条** Capture，再匹配。操作者应补 `reason`（例如「一周买菜」）；不补不影响匹配，只影响以后回顾。

## 手记（同一适配器的另一端）

`CreateManualCapture`：不调抽取器。`extractor=manual`，`extract_confidence=100`。

UI 三个必填：

1. 时间（日期+可选时刻，默认现在）
2. 金额
3. 原因（为什么花：一周买菜、聚餐、药、礼物…）

可选：商户、分类、立刻选一张图（有图则再跑抽取，**抽取结果不得覆盖**已填的金额/时间/原因，只补行项目和 last4；冲突放在 `raw_extract.conflicts` 给人看）。

## 配对（领域，两种入口共用）

```
matchCapture(capture, transactions, accounts) ->
  { candidates: [{ transaction_id, score, reasons[] }], auto_link: bool }
```

`reason` 不参与计分。银行没有这句话。

候选资格、金额窗口、日期窗口、商户规范化、pending、计分表：**与入口无关**，仍用 `amount_cents`、`spent_at` 的日期、`merchant_name`、`card_last4`。日期窗口：`tx.date ∈ [spent_on − 1d, spent_on + 4d]`。

同一天两笔同金额：时刻更近的加 +5（仅当 Capture 有非正午的时刻，且流水没有时刻则不加）。

### 自动关联

拍照（有商户、有抽取置信度）：

```
auto_link =
  unique top
  && score >= 85
  && 金额完全相等
  && 商户命中
  && extract_confidence >= 70
  && spent_at 非空
```

手记（常无商户）：

```
auto_link =
  unique top
  && 金额完全相等
  && 日期差 ≤ 1 天
  && (
       商户命中
       || (merchant 为空 && 窗口内精确金额的候选恰好 1 条)
     )
```

金额不等禁止自动绑。无商户且同日同金额多于一笔 → `needs_review`。

### 确认之后

1. 写 `transaction_id`
2. 把 `reason` 抄到流水可展示备注 `note`（Transaction 增加可选 `note` text，不计入公式）
3. 若 Capture.category 有值且流水仍是 `other`，用 Capture.category；否则日用品商户表自动改 `groceries` 的规则同前
4. 不自动把预占标 bought；可一键
5. `spent` 仍只来自 Transaction

### 现金 / 未刷卡

同一按钮，不论拍照还是手记：

- 用 `amount_cents`、`spent_at`、`merchant_name`、`reason` 建 Transaction：`source=capture`，category 用 Capture.category 否则 `other`（不要默认 groceries，除非商户在日用品表）
- status=`cash`
- 之后若卡流水很像，告警可能双计

## 页面：一个 Inbox

路由：`/captures`（不要拆 `/receipts` 与 `/manual-entry`）。

- 顶上两个动作：**拍照** | **记一笔**
- 同一列表：待审、未匹配、已匹配；每行标明 photo/manual、时间、金额、原因
- 详情：图（可无）、字段、原因、候选流水、行项目（可无）
- `/transactions`：已绑则链到这条 Capture；未绑则「补采集」（拍照或手记，预填金额日期）

Home 告警：`needs_review > 0`，或本月至少 3 笔支出类流水没有 Capture。文案用「支出采集」不写「小票系统」。

## API

前缀 `/api/captures`。`POST` 分两种：multipart 图片，或 JSON `{ spent_at, amount_cents, reason, merchant_name?, category? }`。其余 confirm / reject / cash / reextract / PATCH 与旧收据 API 相同，资源名改为 captures。

Dashboard DTO 字段 `captures_inbox`（原 `receipts_inbox`）。

## 失败隔离

与入口有关：拍照失败可以改成手填三个必填再匹配，**还是这一条** Capture，不要另开一笔。手记不依赖 LLM。

## 非目标

- 两个独立产品（「识别 App」vs「日记账」）
- 用 Capture 总额代替银行 spent（除非走现金）
- 把 reason 或银行流水送进视觉模型
- 报销、税务、多页自动拼接

## 相关文档

- 流水：[07-transactions.md](07-transactions.md)
- 安全：[10-security.md](10-security.md)
- API：[09-api.md](09-api.md)
