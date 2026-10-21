# 10 — Security and Privacy

**Status:** Draft

v1 默认：**数据只在本机**。按单操作者、SQLite 文件来设计，不按云 SaaS 来设计。

## 威胁模型（v1）

要防：

- 把银行 token、完整流水打进日志或 LLM
- 把小票图片和银行流水**一起**发给模型（抽取只看图；手记不调用模型；配对只在本机）
- 把 SQLite、收据目录和 `.env` 提交进 git
- 把财务端口暴露到公网

不防（v1 明确放弃）：

- 本机其他用户能读你的文件（操作系统权限是操作者的事）
- 国家执法取证
- 供应链攻击

## 仓库与密钥

- `.env`、`data/*.db`、`data/receipts/`、CSV 导出、Plaid token 文件：gitignore
- 示例只用 `.env.example` 空值
- 日志禁止：access_token、secret、完整 CSV 行、完整 Plaid payload、图片字节、小票完整 `raw_extract` 可打 debug 但默认关

## 网络

- Web 默认绑 `127.0.0.1`，不要 `0.0.0.0`
- Deals URL 默认回环地址
- 若操作者坚持局域网访问：必须先设本地口令（环境变量 `APP_PASSWORD`），Cookie session；无口令则拒绝非回环
- v1 可以不实现口令，但必须绑回环

## Plaid（Phase 1）

- `client_id` / `secret` 仅服务端
- `access_token` 入库前 AES-GCM，密钥来自环境变量 `TOKEN_ENCRYPTION_KEY`（32 字节），不是硬编码
- token 永不下发前端
- Webhook 校验 Plaid 签名；无公网 webhook 时用手动 sync
- 断开连接：删 token，30 天内可再清交易（设置里提供「删除本地流水」）

生产 BoA 要 Plaid Production + OAuth 审核。Phase 1a 用 Sandbox 开发；1b 再上真账户。没有公网时 webhook 可后补，用手动 sync。

## 支出采集与 Vision LLM（v1）

仅 **拍照** 入口可以把图片发到 `RECEIPT_LLM_API_KEY` 端点。手记三个字段不出站。

硬规则：

- 请求里不得带 Transaction、账户、reason 以外的银行数据（reason 也不应进视觉模型）
- `matchCapture` 只在本机跑
- 无 API key 时拍照可降级手填同一条 Capture
- 删除采集必须删磁盘文件

v1 报告仍无 LLM。拍照抽取是唯一允许的模型调用。

## LLM（v2 报告）

若做报告：

- 默认不调用 LLM
- 调用前只发送聚合与必要的异常字段（日期、商户、金额、分类）
- 不发送 token、尾号以外的账户标识、raw payload

v1 无报告，无 LLM 依赖。

## 交易副本

CSV / Plaid 同步进来的是副本。删除本系统数据不影响银行。Home 须能让操作者知道数字来自「手填余额」还是「已导入流水」。

## 相关文档

- 架构失败隔离：[02-architecture.md](02-architecture.md)
- Plaid 端口：[07-transactions.md](07-transactions.md)
- 支出采集：[12-spend-capture.md](12-spend-capture.md)
