# 第七轮审计：库存管理租户隔离与 IDOR

- 审计日期：2026-12-10
- 仓库：`lanline123/NexTrade-Postgres`
- 基线：当前 main
- 范围：Admin 库存分页、出入库记录详情、库存调拨详情、操作记录详情、身份作用域来源。
- 性质：静态代码审计；未使用真实店铺账号访问其他租户数据。

## 1. 执行摘要

本轮在 Admin 库存管理域发现多处租户作用域不一致：

1. **库存操作上下文从请求头读取店铺 ID，而不是从已验证 JWT 身份读取。** `AuthUser` 已包含签名身份中的 `admin_type` / `shop_id`，但 `operator_from` 忽略它们，转而信任客户端可提交的 `x-admin-type` / `x-shop-id`。
2. **库存分页允许 query.shop_id 覆盖 operator.shop_id。** 店铺账号只要有库存查看权限，就可能通过请求参数指定其他店铺 ID 查询库存。
3. **出入库记录详情、调拨记录详情和调拨操作详情没有接收店铺上下文，仓储查询只按记录 ID 查询。** 缺少服务层归属校验，存在通过枚举/猜测 ID 读取其他店铺库存记录和调拨信息的风险。
4. 本轮检查生成权限表时，没有找到上述详情端点对应的方法级权限项；权限中间件对未命中条目会直接放行。因此这些端点目前主要依赖管理端全局登录认证，不能假定存在方法级角色授权。

以上应按 P1 多租户隔离问题处理。

## 2. P1：库存操作作用域从客户端请求头构造，未绑定 JWT 店铺身份

**文件：** `rust/crates/api/admin/src/routes/catalog/product_stock.rs`

当前实现：
- `shop_id_from_headers` 根据 `x-admin-type` 选择作用域：
  - `admin` → 0（平台）；
  - `shop|pos` → 读取 `x-shop-id`；
  - 缺失/其他 → 0。
- `operator_from(headers, auth)` 只使用 `auth.username`，店铺 ID 完全来自请求头。
- `AuthUser`（`rust/crates/security/src/web.rs`）本身已有 `admin_type` 和 `shop_id` 字段，来源于认证身份；但库存操作上下文未使用这些签名身份字段。

**风险**
- 请求头由客户端发送，不能天然视为可信租户上下文。
- 店铺 A 的 JWT 若具备库存域权限，可能通过伪造 `x-shop-id` 改变 `StockOperator.shop_id`，让服务层按店铺 B 查询/操作。该上下文不仅用于查询，也被 `stock_in` / `stock_out` / `stock_adjust` 等库存写操作用于选择库存归属与写入记录，因此风险包括跨店铺库存读写，而不只是数据展示。
- 若网关确实会剥离并重写这些请求头，需要提供网关配置与外部访问测试证据；仓库代码本身没有校验请求头与 JWT 店铺身份一致。

**建议**
1. 店铺作用域必须从 `AuthUser.shop_id` / `AuthUser.admin_type` 派生。
2. 对店铺型账号忽略客户端传入的 `x-admin-type` / `x-shop-id`；如需切换店铺，应走服务端校验过的 choose/binding 流程并签发新作用域。
3. 平台账号的跨店查询/写入权限必须显式授权，不能通过伪造请求头获得。
4. 增加 header spoofing 测试：JWT 属于店铺 A 时，传入店铺 B / admin header 均不能改变实际作用域。

## 3. P1：库存分页的 query.shop_id 可覆盖当前操作人店铺作用域

**文件：** `rust/crates/services/src/catalog/product_stock.rs`

### 3.1 普通库存分页

`stock_page` 当前执行：
`let shop_id = q.shop_id.unwrap_or(op.shop_id);`

这意味着只要请求传入 `shop_id`，就不再使用当前 `StockOperator.shop_id`。仓储层随后用这个 shop_id 过滤商品库存。

### 3.2 可调拨商品分页

`allocate_product_stock_page` 当前执行：
`q.shop_id.or(Some(op.shop_id))`

同样允许请求 query 覆盖操作人作用域，且目标组织由请求参数传入。

**风险**
- 店铺账号可以尝试指定其他店铺作为出库组织，读取其可调拨商品。
- 作用域不能仅依赖 UI 不显示 shop_id 参数；后端必须按身份强制收敛。
- 平台管理员可以按明确业务规则选择组织，但店铺账号不应拥有同等自由度。

**建议**
1. 普通店铺账号：`effective_shop_id = AuthUser.shop_id`，请求参数 shop_id 若与其不相等直接 403。
2. 平台管理员：允许传 shop_id，但必须校验平台权限。
3. 调拨的 source / target 两个组织分别校验授权矩阵，不能只验证来源组织。
4. 为列表和导出共用同一个服务端 scope resolver，避免分页安全、导出不安全。

## 4. P1：库存记录详情与调拨详情缺少租户归属校验

**路由：** `rust/crates/api/admin/src/routes/catalog/product_stock.rs`

以下 handler 只接收 State + ID Query，没有提取 `Extension<AuthUser>`，也没有构造 `StockOperator`：
- `stock_record_detail` → `product_stock.record_detail(q.id)`
- `allocate_record_detail` → `product_stock.allocate_record_detail(q.id)`
- `allocate_operation_detail` → `product_stock.allocate_operation_detail(q.allocate_id)`

**服务层：** `rust/crates/services/src/catalog/product_stock.rs`
- `record_detail(id)` 只按 ID 查询 stock record 和 details。
- `allocate_record_detail(id)` 只按 allocate_id 查询明细。
- `allocate_operation_detail(allocate_id)` 只按 allocate_id 查询操作日志。
- 三个方法均未接收 `StockOperator` 或 `AuthUser`，没有按当前店铺验证归属。

**仓储层：** `rust/crates/infrastructure/src/db/repo/catalog/product_stock.rs`
- `find_stock_record` 的 WHERE 只有 `product_stock_id = ?`。
- `find_stock_record_details` 的 WHERE 只有 `stock_record_id = ?`。
- 调拨详情查询只按 `allocate_id = ?`。
- 调拨操作查询也按调拨单 ID 查询，没有在 SQL 中限制组织。

**影响**
- 店铺管理员可能通过其他店铺的记录 ID 读取出入库明细、商品数量、操作人、调拨双方组织及操作日志。
- 即使列表 API 已按 shop_id 过滤，也不能阻止详情端点的 IDOR。

**建议**
1. 所有详情接口必须接收可信的身份作用域。
2. 出入库详情应在同一查询中校验 `product_stock_record.shop_id = current_shop`。
3. 调拨详情与操作详情应校验当前账号属于调出组织或调入组织，并按业务规则限制可见字段。
4. 不要先查详情再在 handler 做局部过滤；仓储层使用带租户条件的查询，避免 TOCTOU 和遗漏。
5. 增加跨店铺 IDOR 测试：店铺 A 请求店铺 B 的 record / allocate ID，必须 404 或 403。

## 5. P1/P2：详情端点未找到生成权限项

检查 `rust/crates/api/admin/src/support/generated_permissions.rs`，未找到以下端点的对应方法级权限条目：
- `GET /adminapi/product/stock/getRecordDetail`
- `GET /adminapi/product/stock/productStockAllocateRecordDetail`
- `GET /adminapi/product/stock/productStockAllocateOperationDetail`

权限中间件 `rust/crates/api/admin/src/support/permissions.rs` 对 `generated_permissions::required(method, path)` 返回 None 的情况直接执行 `next.run(req)`。

因此，缺少权限项的端点不会执行方法级角色权限检查。管理端路由外层仍要求登录，但登录本身不能替代角色/租户授权。

建议：
1. 所有管理端写/敏感读端点必须有显式权限策略。
2. 对未知管理端路由默认拒绝，公开路由需显式 allowlist，而不是缺少权限项即放行。
3. 建立 CI 覆盖率检查：路由清单中每个非公开管理端端点必须能解析出权限策略。
4. 将端点权限与店铺归属校验分开测试：有菜单权限不代表可跨店铺读取。

## 6. 验收清单

| 场景 | 预期 |
|---|---|
| 店铺 A JWT + x-shop-id=B | 仍只按 A 作用域执行或拒绝 |
| 店铺 A JWT + x-admin-type=admin | 不能获得平台作用域 |
| 店铺 A JWT + stock page shopId=B | 403 / 只返回 A 数据，不得返回 B 数据 |
| 店铺 A JWT + allocate sourceShopId=B | 按授权矩阵拒绝 |
| 店铺 A 请求店铺 B 的出入库 record ID | 403/404 |
| 店铺 A 请求店铺 B 的 allocate ID | 403/404 |
| 未授权角色请求库存详情 | 403 |
| 平台管理员跨店查看 | 只有明确授权后才允许 |

## 7. 审计边界

- 本轮静态检查 Admin 库存路由、服务、仓储、身份结构和权限中间件。
- 未使用真实店铺账号构造请求，也未访问生产数据。
- 未核查线上 Nginx / API Gateway 是否有请求头重写；即便有，仍建议服务端使用签名身份作为租户边界。
- 本报告描述代码层租户隔离风险，修复需要跨店铺自动化测试与实际部署链路验证。
