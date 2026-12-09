# 第六轮审计：订单取消、库存恢复与支付状态竞争

- 审计日期：2026-12-10
- 仓库：`lanline123/NexTrade-Postgres`
- 基线：当前 main
- 范围：下单库存扣减、无 SKU 商品、取消订单、支付成功回调。
- 性质：静态代码审计；未进行并发请求、真实订单或库存写入测试。

## 1. 执行摘要

本轮确认 3 项需要优先修复的订单/库存一致性问题：

1. **无 SKU 商品取消订单时库存恢复走错表。** 下单时无 SKU 的 ID 以 0 保存；取消时无条件传入 `Some(item.sku_id)`，导致 SQL 更新 `product_sku.sku_id = 0`，而不是更新 `product.product_stock`。仓储层不检查 affected rows，因此可能静默不恢复库存。
2. **取消订单与支付回调存在状态竞争。** 取消只按 `order_status = UNPAID` 更新订单状态；支付成功只按 `pay_status <> PAID` 更新，且会把 `order_status` 重新写为 PAID。两个操作可在不同条件下都成功，可能出现已取消订单被支付回调重新置为已支付、但库存已被恢复的状态。
3. **取消状态与库存恢复不是一个事务。** 取消先提交状态，再逐行 best-effort 恢复库存；失败只记录日志并返回成功。订单已取消后再次调用会被状态门拒绝，缺少可安全重试的库存恢复任务。

下单扣库存本身使用数据库事务和条件 UPDATE，是正确方向；问题集中在取消/支付状态竞争及逆向恢复链路。

## 2. P1：无 SKU 商品取消时库存恢复目标错误

**证据**
- `rust/crates/services/src/trade/order.rs` 的订单行构造将缺省 SKU 归一为 0（`line.sku_id.unwrap_or(0)`）。
- `rust/crates/core/src/entities/order.rs` 的 `OrderItem.sku_id` 是非 Option 的 `i32`。
- 同一订单创建流程的库存扣减明确保留 Option 语义：无 SKU 使用 `None`，有 SKU 才使用 `Some(sku)`。
- `rust/crates/services/src/trade/order.rs` 的 `OrderService::cancel` 当前调用：
  `restore_stock(pid, Some(item.sku_id), qty)`。
- `rust/crates/infrastructure/src/db/repo/catalog/product.rs` 的 `restore_stock`：
  - `Some(sku)` 更新 `product_sku.sku_stock`；
  - `None` 更新 `product.product_stock`；
  - 未检查 UPDATE 的 `rows_affected`。

**结果**
无 SKU 订单行保存 `sku_id = 0` 时，取消流程进入 SKU 分支，执行 `WHERE sku_id = 0`。若不存在该 SKU 行，SQL 影响 0 行，但仓储函数仍返回 Ok。取消流程因此不会报错，也不会恢复商品级库存。

**建议**
1. 取消时按 `item.sku_id > 0` 转成 `Some(id)`，否则传 `None`；更长期应统一订单行 SKU 的 Option/0 语义。
2. `restore_stock` 必须检查 affected rows；目标商品/SKU 不存在时返回错误，不能把 0 行更新视为成功。
3. 增加有 SKU / 无 SKU 两种商品的下单、取消库存回归测试，断言库存精确恢复。
4. 检查所有调用 `restore_stock` 的路径，统一避免 `Some(0)`。

## 3. P1：支付成功与取消订单可并发成功，产生已支付但库存已恢复的订单

**证据**
- `rust/crates/infrastructure/src/db/repo/trade/order.rs`：
  - `transition_status` 的条件是 `order_id + order_status IN (from_statuses)`；
  - `mark_paid` 的条件是 `order_id + pay_status <> 2`，并写入 `pay_status = 2`、`order_status = 1`。
- `rust/crates/services/src/trade/order.rs`：
  - `cancel` 先读取订单并判断可取消，然后执行 `UNPAID → CANCELED` 状态流转，随后恢复库存；
  - `on_payment_success` 先读取订单并判断未支付，再调用 `mark_paid`。
  - `on_payment_success` 没有检查 `mark_paid` 返回的 bool 是否为 true，之后仍执行 `run_post_payment_hooks`。

**并发时序示例**
1. 支付回调读取订单：尚未支付。
2. 买家取消请求也读取订单：待付款，可取消。
3. 取消请求以 `order_status = UNPAID` 为条件，把订单置为 CANCELED，成功。
4. 取消流程恢复库存。
5. 支付回调随后执行 `mark_paid`；该 SQL 只检查 `pay_status <> 2`，不检查订单仍是 UNPAID，因此可以把订单重新写成已支付/待发货。
6. 最终可能出现已支付订单，但对应库存已回补，可造成超卖或无货发货。

**另一个并发问题**
两个支付回调同时读取未支付订单时，即使只有一个 `mark_paid` 条件更新真正影响行数，另一个调用方也忽略 false 并继续运行支付后置钩子。虽然部分钩子自身有防重，不能据此假定所有副作用都安全。

**建议**
1. 支付成功状态流转必须以 `order_status = UNPAID` 且 `pay_status <> PAID` 为共同条件；返回 false 时不运行后置钩子。
2. 取消与支付成功必须争用同一状态机/同一行条件，不能分别只更新不同状态列。
3. 明确“渠道已扣款但订单已取消”的补偿策略：自动退款/挂起人工处理，不能把订单直接重新打开并假设库存仍在。
4. 对状态流转与库存恢复/支付入账设计事务、outbox 或可靠补偿事件。
5. 增加并发集成测试，控制两个事务交错执行，验证不可能出现“已支付 + 库存回补”。

## 4. P1/P2：取消状态先提交，库存恢复失败后没有可靠重试

**证据**
- `OrderService::cancel` 先执行状态流转，再查询订单项并逐行调用 `restore_stock`。
- 单行恢复失败只记录 `tracing::error!`，循环继续。
- 库存恢复完成后才释放预约名额、返还礼品卡等；这些失败同样只记录 warning。
- 订单已置为 CANCELED 后再次调用 cancel 会被 `is_cancellable` 状态门拒绝，因此不能简单重试整个取消方法。
- `restore_stock` 是直接累加库存的操作，没有以 order_id / item_id 为键的幂等恢复登记；盲目重试又可能重复加库存。

**影响**
- 数据库/网络/商品 SKU 缺失等错误可能导致订单已取消，但库存未恢复。
- 进程在状态提交后崩溃，也会留下相同窗口。
- 当前没有看到持久化库存恢复任务或待补偿状态，难以保证恢复最终完成。

**建议**
1. 将取消流程拆成状态机：CancelRequested → StockRestorePending → Completed。
2. 每个订单项建立唯一库存恢复事件（order_id + item_id + restore_type），以唯一约束保证只恢复一次。
3. 事务内记录取消状态和待恢复 outbox 事件；worker 幂等执行库存回补。
4. 库存恢复失败保留可重试状态和告警，不要只写日志。
5. 对预约名额、礼品卡、优惠券等取消后置动作也建立独立幂等任务，逐步消除 best-effort 丢失窗口。

## 5. 已确认的正向实现

- 下单库存扣减使用 `deduct_stock_in_tx`，通过 `UPDATE ... WHERE stock >= quantity` 做原子扣减。
- 下单时库存扣减、订单和订单项写入处于同一数据库事务，失败会整体回滚。
- 下单创建还把 idempotency key 与订单写入放在同一事务中。
- 这些是正确的基线，取消/退款方向应采用相同的事务与幂等思想。

## 6. 验收清单

| 场景 | 预期 |
|---|---|
| 无 SKU 商品下单后取消 | product.product_stock 精确恢复 |
| SKU 商品下单后取消 | 对应 product_sku.sku_stock 精确恢复 |
| SKU ID 不存在 | 恢复失败必须显式报错并进入补偿队列 |
| 支付回调与取消并发 | 只能一个状态流转成功，不得支付后仍回补库存 |
| 两个支付回调并发 | 仅一次成功流转触发支付后置钩子 |
| 取消后进程在恢复库存前崩溃 | 重启后任务可继续且不会重复恢复 |
| 单行库存恢复失败 | 订单保持可追踪的补偿状态，告警并可重试 |
| 预约商品取消 | 释放预约容量，不增加普通商品库存 |

## 7. 审计边界

- 本轮静态检查订单服务、库存仓储和订单实体。
- 未在数据库运行并发测试或真实订单取消。
- 未核查所有外部支付渠道回调是否另有串行化措施。
- 本报告描述可由当前代码路径形成的风险，不代表已在生产发生库存损失。
