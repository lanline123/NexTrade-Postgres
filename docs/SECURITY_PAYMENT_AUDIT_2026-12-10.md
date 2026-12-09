# 第二轮审计：认证授权与支付资金一致性

- 审计日期：2026-12-10
- 仓库：`lanline123/NexTrade-Postgres`
- 审计基线：main `a8f9857858527d2fa79e48b7048b5d04b201d435`
- 范围：Rust 后端认证、权限中间件、API Token、退款申请、余额支付、登录验证码；少量前端环境配置核查。
- 性质：基于仓库代码的静态审计。未连接生产环境、未发起真实支付、未修改业务代码。

## 1. 本轮结论

本轮发现 **4 项需要优先处理的高风险问题**，另有 2 项中风险问题和 1 项环境文件治理事项。

最重要的发现：
1. 退款申请删除接口缺少店铺归属校验，且未命中生成权限表；在管理端全局认证中间件下，已登录管理员可能直接调用该接口删除其他店铺的退款申请。
2. 余额支付是多条独立数据库操作，未在统一数据库事务中执行；扣款后若流水写入或订单结算发生数据库错误，存在余额已扣但支付状态未完成的失败窗口。
3. 管理员刷新令牌仅验证 JWT 与 token type，不重新验证账号状态，也没有在该路径消费一次性 refresh token；密码修改或账号停用后，旧 refresh token 仍可能在 7 天有效期内继续换发新令牌。
4. 管理员短信验证码登录使用分离的缓存读取和删除操作，并非原子消费；并发请求可能同时通过同一验证码校验。

以上均应在生产部署前完成代码修复和针对性测试。

## 2. 高风险发现

### SEC-001：退款申请删除接口缺少租户归属校验与方法级权限

**优先级：P1（跨店铺数据/业务操作风险）**

证据：
- `rust/crates/api/admin/src/routes/payment/refund_apply_admin.rs`
  - `del` handler 只接收 `State` 和请求 DTO，没有提取 `AuthUser`。
  - 直接调用 `refund_apply_admin.del(dto.id)`。
  - 同文件的 `update_field`、`batch` 则会调用 `ensure_refund_access`，按退款记录的 shop_id 校验店铺归属。
- `rust/crates/api/admin/src/support/permissions.rs`
  - 若 `generated_permissions::required(method, path)` 返回 None，直接执行 `next.run(req)`。
- `rust/crates/api/admin/src/support/generated_permissions.rs`
  - 已检索退款申请权限项，存在 audit / offlineAudit / update 等项，但没有 `POST /adminapi/finance/refundApply/del`、`updateField`、`batch` 对应条目。
- `rust/crates/api/admin/src/lib.rs`
  - 管理端 protected router 先做 `require_auth`，再做方法级权限中间件；未命中权限表的路由不会被该中间件拒绝。

影响：
- 已登录店铺管理员若能访问该路由，可尝试通过传入其他店铺退款 ID 删除记录。
- 由于删除 handler 不执行 `ensure_refund_access`，代码中没有店铺归属拦截。
- 该路由没有生成权限表条目，因此也没有对应的方法级权限校验。

建议：
1. 为 `del` 增加 `Extension<AuthUser>`，逐条校验退款记录归属。
2. 对批量删除逐条检查全部 ID，禁止部分越权后仍执行批量操作。
3. 补齐契约权限声明和生成权限表；对缺失权限元数据的管理端写接口建立明确策略。
4. 增加跨店铺 IDOR 测试：店铺 A 删除店铺 B 退款单必须 403；平台权限按明确授权策略通过。
5. 对所有 admin 写接口执行相同审计，不能只修此一个 handler。

### PAY-001：余额支付扣款、流水和订单结算不在同一事务

**优先级：P1（资金账实一致性）**

证据：
- `rust/crates/services/src/payment/balance_pay.rs` 的 `pay_order`：
  1. 调用 `try_debit_balance` 扣减用户余额；
  2. 单独插入 paylog；
  3. 单独读取预售状态；
  4. 单独更新预售或订单支付状态；
  5. 全额支付后调用支付后置钩子。
- `rust/crates/infrastructure/src/db/repo/member/user.rs` 的 `try_debit_balance` 使用独立 `pool.execute`，是单条 SQL 的原子条件扣减。
- `rust/crates/infrastructure/src/db/repo/payment/paylog.rs` 的 paylog insert 使用独立连接池操作。
- `rust/crates/infrastructure/src/db/repo/trade/order.rs` 的 `mark_paid` / `apply_partial_payment` 也分别通过 pool 执行；虽有其他 repository transaction API，但本流程未共享同一个事务。

现有代码对部分“订单状态已变化”分支做了余额回补并删除 paylog，但多个数据库操作使用 `?` 直接返回错误。若扣款成功后，paylog 插入、预售查询/结算、订单状态更新等后续数据库操作发生错误或进程中断，不能保证补偿代码一定执行。

影响：
- 用户余额可能已经扣减，但支付流水缺失或订单仍处于未支付状态。
- 可能需要人工对账和补偿，且无法仅凭订单状态判断是否已经扣款。

建议：
1. 把余额扣减、paylog 写入、订单/预售状态更新放进同一个 PostgreSQL transaction。
2. 事务提交后再执行非事务型后置钩子；钩子应有 outbox / 幂等机制。
3. 对数据库失败和进程中断做故障注入，验证事务整体回滚。
4. 保留条件扣减与订单状态条件更新，不能因引入事务而削弱并发保护。
5. 为余额、paylog、order 三者建立可核对的对账约束。

### AUTH-001：管理员 refresh token 刷新不重新验证账号状态，也没有令牌轮换消费

**优先级：P1/P2（取决于账号停用和密码变更策略）**

证据：
- `rust/crates/services/src/identity/auth.rs` 的 `refresh` 只调用 `jwt.decode`，检查 `TokenType::Refresh`，随后用旧 claims 重新签发 access + refresh。
- 该方法没有重新读取管理员账号，没有检查账号是否停用、密码是否已变更、权限是否已撤销。
- `rust/crates/common/src/config.rs` 默认 refresh token 有效期为 604800 秒（7 天）。
- `rust/crates/api/admin/src/lib.rs` 将 `/login/refresh` 放在 admin_public 路由，不经过普通后台 require_auth / permission middleware；这是合理的刷新入口，但也意味着 refresh handler 必须自行执行全部刷新凭据校验。

影响：
- 管理员账号停用或密码修改后，已签发的 refresh token 仍可在其有效期内继续换发新令牌，除非系统另有未在此路径体现的外部吊销机制。
- 同一个 refresh token 可被重复使用，旧 token 不会因刷新成功而失效。

建议：
1. 刷新时重新读取账号并确认仍启用。
2. 引入 token family / token version / session ID，密码变更、账号停用、强制退出时递增版本或吊销会话。
3. 使用 Redis 或数据库原子消费 refresh token，并实现 refresh token rotation 与 reuse detection。
4. 测试密码修改、账号停用、权限撤销后旧 refresh token 必须失败。

### AUTH-002：管理员短信验证码校验与消费不是原子操作

**优先级：P1/P2（并发重放风险）**

证据：
- `rust/crates/services/src/identity/auth.rs` 的 `login_mobile`：
  - 先 `cache.get_json("login{mobile}")` 读取验证码；
  - 比较验证码；
  - 查询账号并检查启用状态；
  - 最后单独 `cache.del(key)` 删除验证码。
- GET 和 DEL 之间没有原子 compare-and-delete / GETDEL 操作。

影响：
- 两个并发请求可能在任一请求删除验证码前都读到同一个有效验证码，并分别完成登录。
- 当前代码注释称验证码一次性使用，但并发语义没有被保证。

建议：
1. 使用 Redis Lua 脚本实现“值匹配才删除”的原子操作，或采用带随机 nonce 的一次性 challenge。
2. 消费成功后再继续登录；失败时不要错误删除其他验证码。
3. 增加并发测试：同一手机号、同一验证码并发请求，只允许一个请求成功。
4. 检查验证码发送频率、手机/IP 维度限流和验证码重发覆盖策略。

## 3. 中风险发现

### AUTH-003：管理员 API Token 认证没有重新检查账号是否启用

**优先级：P2**

证据：
- `rust/crates/api/admin/src/support/api_token.rs`：
  - 查询 active 且未过期的 API Token；
  - 根据 record.admin_id 查询管理员；
  - 直接构造 `AuthUser` 并继续请求。
  - 该路径没有调用 `user.is_active_admin()`，也没有检查管理员账号状态。

影响：
- 如果管理员被停用时没有同步吊销其全部 API Token，已有 token 可能继续使用。
- 需要进一步核对停用账号、删除账号和角色变更流程是否统一吊销 token。

建议：
1. API Token 验证成功后仍检查账号有效状态。
2. 停用账号时批量吊销 token；角色/租户权限变更时按策略撤销或重新计算。
3. 增加停用账号持有有效 API Token 的拒绝测试。

### AUTH-004：部分 public optional-auth 中间件将无效 JWT 当作游客继续执行

**优先级：P2（行为与接口契约不一致，需逐路由确认）**

证据：
- `rust/crates/api/public/src/routes/trade/user_order.rs` 注释说明无 token → 游客、非法/过期 token → 401，但实现中 JWT 解析失败时执行 `next.run(req)`。
- `rust/crates/api/public/src/routes/payment/pay.rs` 的 optional-auth 同样在 JWT 解析失败或 subject 解析失败时继续按游客身份执行。

影响：
- 携带无效 token 的请求不会在认证层明确失败，而可能按匿名用户继续进入 handler。
- 对明确允许游客的端点可能是可接受的兼容策略，但与注释和其他受保护端点的预期不一致；必须按接口逐一确认，不能简单全局改为拒绝。

建议：
1. 区分“没有 Authorization”与“提供了但无效的 Authorization”。
2. 无 token 可走游客逻辑；有 token 但签名错误、过期、类型错误应返回 401，除非某个公开接口明确约定忽略。
3. 对游客/会员可访问端点建立行为矩阵和测试。

## 4. 环境文件核查

### ENV-001：根目录前端项目存在被 Git 跟踪的 .env 文件

**优先级：P2（配置治理）**

检查结果：
- `admin-semi/.env`：当前只包含 3 个前端功能开关变量，没有发现 secret 类变量名。
- `uniapp-react/.env`：包含 API / 静态资源配置、功能开关和默认用户名/密码变量；其中默认用户名、默认密码当前值为空。
- 本轮检查未发现这两个文件中存在非空密码、token 或 private key 值。

说明：
- “当前文件没有发现非空 secret”不等于历史提交从未包含过 secret，也不等于整个仓库不存在密钥泄漏。
- Vite / Taro 的前端环境变量最终可能进入浏览器 bundle，任何以 `VITE_` / `TARO_APP_` 暴露给前端的值都不能被当作秘密。

建议：
1. 改用 `.env.example` 保存公开配置模板。
2. 将本地环境文件纳入忽略规则，但先确认团队工作流和构建依赖。
3. 扫描 Git 历史和所有分支的 secret；若曾泄漏，轮换凭据，不能只删除当前文件。
4. 明确区分服务端 secret 与前端公开配置。

## 5. 本轮未得出结论、需要下一轮继续追踪

1. 余额退款 `BalancePayService::refund` 的调用方、退款记录写入路径、并发幂等保障。当前实现先回补余额再更新 paylog，且金额校验与更新不是同一事务；需要完整调用链确认是否存在外层幂等和事务。
2. `token_revocation` 模块的全仓调用点与实际登出流程；不能仅凭模块存在就认为 JWT 吊销已经生效。
3. 店铺 / 供应商 API Token 的租户上下文是否与普通 JWT 登录路径完全一致。
4. 所有管理端写接口的权限元数据覆盖率，尤其是生成权限表未命中的接口。
5. 支付渠道回调签名、重放保护、金额校验和订单幂等，需要逐渠道检查具体 handler。
6. 账号密码变更、管理员停用、角色变更、API Token 吊销是否统一使现有 access / refresh token 失效。

## 6. 建议整改顺序

| 顺序 | 独立整改 PR | 验收条件 |
|---|---|---|
| 1 | 退款删除租户校验与权限补齐 | 跨店铺删除必定 403；无权限角色必定 403 |
| 2 | 余额支付事务化 | 扣款、paylog、订单状态同事务提交/回滚 |
| 3 | refresh token 会话治理 | 停用/改密后旧 refresh 失效；轮换重放被检测 |
| 4 | 短信验证码原子消费 | 并发同码仅一次成功 |
| 5 | API Token 账号状态联动 | 停用管理员的 token 立即不可用 |
| 6 | optional-auth 语义统一 | 无 token 与无效 token 行为可预测且有测试 |
| 7 | 余额退款与渠道回调专项审计 | 金额上限、并发、幂等、账务流水一致 |

## 7. 审计边界

- 只读取 main 仓库代码与文件；没有修改业务代码。
- 没有使用真实账号、token、支付渠道或生产数据。
- 没有发起支付、退款、登录爆破或跨租户攻击测试。
- 本文所列风险需要通过修复 PR 和自动化测试验证；在修复完成前不应把它们描述为已解决。
- 环境文件检查只针对当前两个已跟踪文件，不代表完整 Git 历史 secret scan。
