# 第四轮审计：支付回调伪造与 Apple Pay SSRF

- 审计日期：2026-12-10
- 仓库：`lanline123/NexTrade-Postgres`
- 基线：当前 main
- 范围：UMS 支付通知、支付流水状态更新、订单结算、Apple Pay 商户校验 URL。
- 性质：静态代码审计；未发起真实支付、未访问内部网络、未进行攻击测试。

## 1. 执行摘要

本轮发现 2 项 P0/P1 级别的安全风险：

1. **UMS 支付通知接口没有看到任何回调签名校验、共享密钥校验或来源校验。** 路由位于公开商城 API 的 optional-auth 路由组，服务端仅凭请求体中的 paySn 和 transactionId 就将待支付流水标记为已支付，然后推进订单/充值结算。支付流水更新没有检查 pay_code、渠道交易金额或订单金额。若此路由在生产可访问，攻击者可能伪造支付通知，造成虚假订单支付或充值入账。
2. **Apple Pay 商户校验存在 SSRF。** 服务端只判断用户传入的 validationUrl 字符串是否包含 `apple.com`，随后使用配置的商户证书身份向该 URL 发起 POST。攻击者可将 `apple.com` 放在路径、查询参数或 URL 其他位置，而实际 host 指向非 Apple 主机或内网地址。

**建议先将 UMS 通知入口临时限制到可信网关/IP 或关闭该入口，再实施正式验签。** 不能把“URL 中包含 apple.com”视为域名验证。

## 2. P0：UMS 公开通知接口允许未验签标记支付成功

**文件**
- `rust/crates/api/public/src/routes/payment/apple_pay.rs`
- `rust/crates/services/src/payment/apple_pay.rs`
- `rust/crates/infrastructure/src/db/repo/payment/paylog.rs`
- `rust/crates/services/src/payment/paylog.rs`
- `rust/crates/api/public/src/routes/payment/mod.rs`
- `rust/crates/api/public/src/routes/mod.rs`

### 2.1 路由可匿名访问

- `payment::routes(state)` 合并 `apple_pay::routes(state)`。
- `routes::merge_public` 将 `payment::routes(state)` 并入公开路由组。
- Apple Pay 路由只安装模块内的 `optional_auth` 中间件。
- `notify_ums` handler 不提取 `AuthUser`，也不要求登录。

因此 `POST /api/order/pay/notify/ums` 是匿名可调用的公开接口。

### 2.2 服务端只检查 paySn / transactionId 是否非空

`ApplePayService::notify_ums` 当前逻辑：
1. 检查 body 非空。
2. 从 `paySn` 或 `outTradeNo` 读取商户支付单号。
3. 从 `transactionId` 或 `tradeNo` 读取交易号。
4. 只要两者非空，就调用 `mark_paid_by_pay_sn(pay_sn, tx, body)`。
5. 随后调用 `settle_order_by_pay_sn` 推进订单结算。

在该服务函数中未看到：
- UMS 签名字段解析与验签；
- 商户号 / 应用号校验；
- 渠道共享密钥或证书校验；
- 来源 IP / mTLS 身份校验；
- 支付金额、币种与本地支付流水金额核对；
- 对应 paylog 的 `pay_code` 渠道校验。

### 2.3 数据库更新条件不足以防止伪造

`PaylogRepository::mark_paid_by_pay_sn` 的 SQL 仅按：
- `pay_sn = ?`
- `pay_status = UNPAID`

更新支付状态、交易号和通知原文。

没有附加 `pay_code`、支付渠道、实付金额、币种或外部渠道交易状态条件。

`PaylogService::settle_order_by_pay_sn` 随后从本地 paylog 读取原有 `pay_amount`：
- 商品订单：按本地 paylog 金额累计，达到订单总额时调用订单支付成功链；
- 充值单：调用充值到账结算链。

这意味着攻击者若能获得一个自己的待支付 paySn，就可能不经过真实渠道扣款而提交伪造通知；本地服务会把本地预期金额当成已支付证据。此风险不局限于商品订单，充值单也需要检查。

### 影响

- 订单可能被错误置为已支付，触发发货、积分、优惠券、分销等后置动作。
- 充值订单可能被推进入账，导致用户余额虚增。
- 因 paySn 本身可能出现在客户端支付流程中，不应依赖其不可猜测性替代验签。

### 必须整改

1. 立即在入口层关闭 UMS 通知或限制到已确认的可信来源，作为临时缓解；来源 IP 限制不能替代密码学验签。
2. 按 UMS 官方协议实现签名验签，并校验商户号、应用号、终端号、交易状态、订单号、金额、币种。
3. 从本地 paylog 读取预期渠道、金额和业务类型，确保渠道匹配、金额精确相等、币种一致。
4. 将“验签 + 支付流水状态 CAS + 交易号唯一性 + 订单/充值结算”设计为幂等且可恢复的状态机。
5. 拒绝重复 transactionId 绑定不同 paySn；拒绝一个 transactionId 对多个支付单重复入账。
6. 对伪造签名、金额不符、渠道不符、paySn 不存在、重复通知、并发通知、充值单通知分别增加集成测试。
7. 验收前不得把此接口视为生产安全的支付回调实现。

## 3. P1：Apple Pay validateMerchant URL 校验可被绕过，形成 SSRF

**文件：** `rust/crates/services/src/payment/apple_pay.rs`

当前实现：
- 从请求体读取 `validationUrl` / `validationURL`；
- 仅执行 `validation_url.contains("apple.com")`；
- 使用配置中的 Apple Pay merchant cert + key 构造 `reqwest::Identity`；
- 直接对用户提供的 URL 执行 POST。

### 问题

字符串包含判断不验证 URL 的真实 hostname。以下类型的地址都可能包含 `apple.com`，但目标 host 并非 Apple：
- `http://127.0.0.1/apple.com`
- `https://attacker.example/path/apple.com`
- `https://attacker.example/?next=apple.com`
- `https://apple.com.attacker.example/`

服务端因此可能向攻击者控制的主机、内网地址或本机服务发起请求，构成 SSRF。当前实现也没有强制 HTTPS、端口限制、DNS 解析后私网地址阻断或重定向策略限制。

由于该请求使用配置的客户端证书身份，虽然 TLS 私钥不会通过普通 TLS 握手直接发送给对方，但仍不应把带商户身份的客户端配置用于未经严格 allowlist 的任意 URL。

### 必须整改

1. 使用 URL parser 解析 URL，拒绝非 HTTPS。
2. 精确 allowlist Apple Pay merchant validation 的官方 hostname（生产 / sandbox 分开），不能使用 substring / suffix 的模糊匹配。
3. 限制端口为 443，拒绝 userinfo、fragment 和异常 host。
4. 对 DNS 解析结果阻断 loopback、private、link-local、multicast、保留地址，并防止 DNS rebinding。
5. 禁止自动跟随跨 host redirect；如协议必须允许 redirect，逐跳重新校验 host。
6. 设置严格请求超时、响应大小上限和错误信息脱敏。
7. 增加恶意 URL 单元测试与请求 mock 测试，确保不会访问非 allowlist host。

## 4. 其他支付一致性观察

### PAY-001：支付流水状态更新与订单结算分成两个步骤

`notify_ums` 先标记 paylog paid，再单独调用订单结算；结算失败时只记录 warning 并返回成功响应。重复通知会再次尝试结算，但系统需要有可靠的回调重试 / outbox / 补偿机制，不能依赖支付渠道无限重试。

建议：
- 将回调验签结果先持久化为可追踪事件；
- 使用事务提交支付状态和待处理结算事件；
- 通过幂等 worker 完成订单/充值结算；
- 对长期处于“已支付但未结算”的记录建立告警和补偿任务。

### PAY-002：所有渠道必须按各自协议验签，不能复用匿名标记接口

仓库已有微信 RSA、支付宝 RSA2、Stripe webhook 等签名辅助函数，但本轮未逐个渠道确认这些函数是否被实际回调 handler 调用。存在 helper 不代表回调链已经安全。下一轮应按渠道列出：入口、验签、金额核对、状态流转、幂等键、重放保护和失败重试。

## 5. 验收清单

| 场景 | 预期 |
|---|---|
| UMS 请求无签名 | 401/403 或渠道定义的失败响应，不得修改 paylog |
| UMS 签名错误 | 拒绝，不得结算 |
| UMS 金额小于本地预期 | 拒绝，不得结算 |
| UMS pay_code 不匹配 | 拒绝 |
| UMS 同一交易号重复回调 | 幂等，不重复入账 |
| UMS 同一交易号绑定其他 paySn | 拒绝并告警 |
| 伪造 paySn + tx | 不得使订单/充值变成已支付 |
| Apple URL 为内网 / localhost | 请求发出前拒绝 |
| Apple URL 真实 host 为 attacker.example，但路径含 apple.com | 拒绝 |
| Apple URL 使用 HTTP / 非 443 端口 | 拒绝 |
| Apple URL 重定向到非 Apple host | 拒绝 |
| Apple URL 解析到私网地址 | 拒绝 |

## 6. 审计边界

- 结论基于 main 分支代码静态读取；未在生产发起伪造回调或 SSRF 请求。
- 本轮没有验证 Nginx / WAF / 云防火墙是否另有 IP allowlist；即使存在，也不能替代应用层验签。
- 未检查 UMS 商户协议配置或生产渠道是否已启用；需要维护者核实当前生产流量。
- 在应用层实现签名校验之前，不应宣称 UMS 回调安全。
- 本文只记录风险和修复要求，不包含任何生产配置或业务代码改动。
