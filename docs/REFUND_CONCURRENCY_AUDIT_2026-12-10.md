# 第五轮审计：退款额度并发与资金幂等

- 审计日期：2026-12-10
- 仓库：`lanline123/NexTrade-Postgres`
- 基线：当前 main
- 范围：RefundApply 创建/审核/自动执行、paylog_refund 流水、余额退款事务。
- 性质：静态代码审计；未发起真实退款、未并发调用生产接口。

## 1. 执行摘要

本轮发现退款资金链存在需要优先修复的并发一致性风险：

1. 退款额度检查与退款申请插入分离，且未对订单/支付流水建立串行化锁。多个主动/系统退款请求并发时可能同时通过可退额度检查。
2. `record_refund` 只把状态为成功的退款计入已退金额；新建退款记录初始状态为 Processing。并发退款执行时，尚未成功的其他处理中退款不会进入该检查，两个请求可能都认为额度足够。
3. 余额退款额度检查在事务外读取 `paylog.refund_amount`，之后才开始事务；事务内只是无条件累加退款金额。两个并发请求可能同时通过旧额度检查，随后都给用户余额入账。
4. 退款资金执行、退款申请状态流转、退款完成后置钩子分多个数据库操作完成，需要有统一的幂等状态机和可恢复执行机制。

这些问题属于资金一致性风险。应在退款链路投入生产前完成并发测试和数据库层约束。

## 2. P1：退款额度检查存在 TOCTOU，并发创建可能重复通过

**证据：** `rust/crates/services/src/payment/refund_apply.rs`

### 2.1 创建路径先检查额度，再单独插入申请

- `create`：先调用 `assert_refundable(order_id, total, 0)`，之后独立调用 `refund_apply.insert`。
- `create_proactive`：先调用 `assert_refundable(order_id, amount, 0)`，之后独立插入申请；当 `financialReview != "1"` 时，会在当前调用中立即进入 `auto_execute_proactive`。
- `create_system_refund`：同样先检查额度、再独立插入，并立即自动执行。
- `create_buyer_cancel`：检查是否存在进行中的申请、检查可退额度，然后单独插入申请；并发请求之间这些检查没有共享锁。

### 2.2 额度统计本身没有锁住同一订单的并发操作

`assert_refundable` 的逻辑是：
1. 查询已支付金额；
2. 查询 `sum_occupied_by_order`；
3. 计算 `paid - occupied`；
4. 判断本次金额是否超过可退额度。

检查和插入不是一个事务内的锁定序列。两个请求可在对方插入申请之前同时读到相同的旧占用值，分别通过检查。

### 影响

对于人工审核路径，后续审核时会再次校验额度，能够拦截一部分超额申请；但主动退款和系统退款存在自动执行路径，创建成功后可直接进入 `execute_refund_money`，不能把后续人工审核复核当作唯一安全边界。

建议：
1. 对订单或对应 paylog 建立数据库级并发互斥（例如事务内 `SELECT ... FOR UPDATE`）。
2. 在同一个事务中重新计算可退金额、写入退款申请、创建退款执行任务。
3. 对自动退款必须先完成原子额度占用，再允许外部渠道退款。
4. 用数据库约束/唯一业务键防止同一业务动作重复创建退款申请。
5. 增加并发测试：同一订单并发创建多个退款请求，所有申请的占用金额总和永远不能超过可退金额。

## 3. P1：渠道退款记录只统计成功金额，处理中记录不参与额度守卫

**证据：**
- `rust/crates/services/src/payment/paylog.rs` 的 `record_refund`：
  - 查询 `sum_refunded(order_id)`；
  - 仅判断 `refunded + amount <= paylog.pay_amount`；
  - 插入一条初始状态为 `RefundStatus::Processing` 的 `paylog_refund`。
- `rust/crates/infrastructure/src/db/repo/payment/paylog.rs` 的 `sum_refunded`：
  - SQL 为 `SELECT SUM(refund_amount) FROM paylog_refund WHERE order_id = $1 AND status = 1`；
  - 只统计成功状态，不包含 Processing 状态。
- 同一 `record_refund` 方法没有对 paylog 行加锁，也没有在一个数据库事务中完成“检查累计退款 + 插入处理中记录”。

### 影响

两个并发退款请求可同时读取相同的成功退款累计值。第一个请求插入 Processing 记录后，第二个请求的 `sum_refunded` 仍不包含第一笔处理中金额，因此两个请求都可能通过额度检查并向渠道发起退款。

即使最终渠道退款异步完成，资金出账请求已经发出，后续把记录改成失败也无法保证外部渠道没有执行退款。

建议：
1. 将所有未失败/未取消的退款申请（含 Processing）纳入可用额度占用。
2. 对 paylog 行执行 `SELECT ... FOR UPDATE`，在事务内重新计算可退额度并创建退款记录。
3. 对 `refund_sn` 增加唯一约束，对渠道交易号建立唯一性约束（按渠道定义）。
4. 先原子创建持久化退款意图，再通过可靠 worker 发起渠道请求；外部请求必须使用相同幂等退款号。
5. 渠道超时不等于退款失败，应查询渠道最终状态，禁止直接创建第二笔新退款。

## 4. P1：余额退款额度检查在事务外，事务内无条件入账

**证据：** `rust/crates/services/src/payment/refund_apply.rs` 的 `credit_balance_refund`

当前顺序：
1. 在事务外读取 `paylog.refund_amount`。
2. 检查 `paylog.refund_amount + amount <= paylog.pay_amount`。
3. 开启数据库事务。
4. 事务内给用户余额入账。
5. 无条件执行 `UPDATE paylog SET refund_amount = refund_amount + $1 WHERE paylog_id = $2`。
6. 提交事务。

### 影响

两个并发请求可同时读取相同的旧 `refund_amount`，都通过额度检查；随后分别在自己的事务内给用户余额入账并累加退款额。事务本身只能保证每次单笔入账内部一致，不能保护事务外的额度检查。

### 必须整改

1. 在事务内锁定 paylog 行，再读取最新 `refund_amount`。
2. 使用带余额上限条件的原子更新，例如 `WHERE refund_amount + amount <= pay_amount`，并检查 affected rows。
3. 用户余额入账、余额流水、paylog 退款金额必须共享同一事务。
4. 以退款申请 ID / refund_sn 作为幂等键，重复执行同一退款只能入账一次。
5. 并发测试覆盖两笔退款总额刚好等于上限、超过上限、重复提交同一 refund_sn。

## 5. P1/P2：退款执行、状态流转和完成钩子不是一个可恢复工作流

**证据：** `RefundApplyService::auto_execute_proactive`、`execute_buyer_cancel_now`、`audit`、`mark_processed`。

- 自动执行先调用 `execute_refund_money`，再单独执行 `transition_status`。
- 渠道退款先创建 paylog_refund，再关联 refund_apply，随后请求外部渠道。
- 关联字段更新部分使用 best-effort SQL，失败仅忽略。
- 退款申请状态转为 Processed 后，日志、礼品卡返还、结算扣回等后置步骤有 best-effort / warning 路径。
- 外部渠道可能已经接受退款，但本地状态更新失败；或者本地先记录处理中，进程在渠道请求前后崩溃。

影响：
- 退款状态、渠道真实状态、paylog_refund、refund_apply、余额/礼品卡/结算流水之间可能暂时不一致。
- 需要人工修复或依赖渠道重试；如果重试没有稳定幂等键，存在重复退款或漏结算风险。

建议：
1. 建立退款状态机：Created → Reserved → Submitted → Succeeded / Failed / Unknown。
2. 使用 outbox / durable job 保存退款执行任务，数据库提交后再由 worker 调用渠道。
3. 对渠道超时状态进入 Unknown，并主动查询渠道，不直接重试新退款单。
4. 后置钩子使用独立幂等事件表或唯一业务键，确保重试不重复发卡、重复扣结算款或重复返余额。
5. 建立定期对账：退款申请、paylog_refund、渠道退款状态、余额/礼品卡/结算流水四方核对。

## 6. 已有保护措施（应保留）

本轮也确认代码中已有一些有价值的防护，后续修复不能破坏：

- `assert_refundable` 会扣除待处理/处理中/已处理退款占用金额。
- 审核时会排除当前申请自身，重新计算剩余可退额度。
- 退款申请状态使用条件更新，避免同一退款申请重复审核流转。
- 余额退款使用事务，将用户余额入账与 paylog.refund_amount 更新放在同一事务内。
- 渠道退款有 refund_sn，并将 paylog_refund 与 refund_apply 建立关联。

这些措施不足以解决跨请求并发问题，但应作为新实现的基础。

## 7. 验收清单

| 场景 | 预期 |
|---|---|
| 同一订单并发创建两笔退款，合计超过实付 | 只能有合法额度被占用，不能自动发出超额退款 |
| 两个自动退款请求同时执行 | 数据库互斥/额度占用保证最多一笔合法执行 |
| 同一 paylog 并发创建两笔渠道退款 | 总退款不超过原支付金额 |
| 渠道退款处理中再次提交 | 返回原退款任务状态，不创建新 refund_sn |
| 余额退款两笔并发超过可退额 | 只有不超过上限的金额入账 |
| 同一 refund_sn 重复执行 | 余额只增加一次，渠道只提交一次 |
| 退款渠道超时 | 状态进入 Unknown / 待查询，不盲目重复退款 |
| 进程在渠道成功后、本地状态更新前崩溃 | 重启后可通过幂等查询恢复状态，不重复退款 |

## 8. 审计边界

- 本轮静态检查了服务层与仓储层代码；未进行并发压力测试或真实退款。
- 没有证明生产环境已经发生超额退款。
- 是否存在数据库触发器、外部队列或网关级串行控制，需要继续核实；当前服务层代码本身没有展示这些保护。
- 修复必须包含数据库事务、并发测试、幂等测试和渠道沙箱验证。
