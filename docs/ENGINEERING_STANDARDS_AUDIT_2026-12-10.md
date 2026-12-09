# 全仓库工程治理审计 B：编码、API、数据库、测试与交付规范

- 日期：2026-12-10
- 基线：`main` @ `12e1b568d319d2d628dbe513266f09184a6e8582`
- 范围：前端 package scripts / TypeScript 工具链、Rust crate 分层、CI 工作流、API 契约、数据库脚本与交付约定。
- 性质：静态配置审计；不代表生产部署和数据库状态已验证。

## 1. 总结

当前工程已有 Rust workspace 分层、API contract/coverage、若干前端 audit 脚本和多条 CI workflow，不能简单评价为“没有规范”。实际问题是规范分散在项目 README、HANDOVER、脚本和历史注释中，多个前端子项目的门禁不一致，缺少统一的仓库级 policy 与可自动执行的强制规则。

## 2. P1：多前端项目质量门禁不一致

### 当前 package scripts 观察

| 项目 | 当前已有脚本 | 明显缺口 |
|---|---|---|
| admin-semi | build、verify:ui/config/pages、i18n:check、audit:api、verify:title、coupon css check | 未见 lint、单测、统一 typecheck 脚本；build 内含 tsc，但不能替代 lint/test |
| pc-semi | build、typecheck、audit:pc、audit:i18n、audit:links | 未见 lint、unit/component test 脚本 |
| pos-semi | build（tsc + vite） | 未见 lint、test、独立 typecheck |
| uniapp-react | typecheck、test、build:h5、build:weapp | 已有 Vitest，但仓库当前检索到的测试资产非常少，需要补充业务测试 |
| auth-semi | 独立前端子项目 | 需要纳入同一 CI 项目矩阵 |

各项目 React 版本基本一致，但 TypeScript 次版本并不完全一致（Admin 5.7.2、PC 5.6.3、H5 5.4.0、POS 5.7.2）；Next/Vite/Taro 构建工具也不同。不同工具链可以保留，但应有统一最低门禁，而不是强制所有项目使用相同 bundler。

**整改要求：**
- 建立根目录 `quality-gates.json` 或脚本矩阵，声明项目、命令、是否 required、受影响路径。
- 每个前端项目统一提供 `typecheck`、`lint`、`test`、`build`；暂时无测试的项目必须显式标记为 0 tests 并建立新增测试目标，不允许静默跳过。
- ESLint + TypeScript ESLint 统一规则基线；Prettier 统一格式；Stylelint 对 CSS/SCSS 建议先 warning 再逐步 error。
- PR workflow 按变更路径执行，但公共组件、共享 tokens、API client、配置变化必须触发所有消费项目检查。
- CI 版本固定 Node、npm、Rust toolchain；锁文件必须随依赖变更提交。
- 禁止通过 `|| true`、continue-on-error 或空测试集伪造成功。

## 3. P1：编码规范缺少机器执行层

新增 `.editorconfig`、统一 Prettier、ESLint、Stylelint 配置，并通过 CI 检查：
- UTF-8、LF、缩进、末尾换行；
- TS/TSX 禁止无边界 `any`，允许时需要局部注释和原因；
- React 组件命名、hooks 规则、effect 依赖；
- CSS 禁止全局裸选择器侵入其他 feature；
- Rust 使用 rustfmt/clippy，生产代码不允许未解释的 `unwrap/expect`、`todo!`、`unimplemented!`；
- 禁止提交调试日志、临时文件、个人路径、明文凭据；
- 对新增大文件/新增依赖/新增全局 CSS 提供审查提醒。

规则不能一次性对旧代码全仓启用 error。先 baseline 现有违规数量，再对新增/修改行实施严格门禁，随后按目录清偿历史债务。

## 4. P1：API 契约与权限策略需要统一成为一条门禁

仓库已有 `nextrade-openapi`、`implemented_routes()` 和 API coverage 工具，这是很好的基础，但需要形成以下闭环：
1. 路由定义是唯一真实来源，避免路由注册、权限清单、OpenAPI 文档各自手写漂移。
2. 每个管理端非公开路由必须声明认证要求、权限 key、租户 scope、审计级别。
3. 未命中权限策略必须默认拒绝；公开路由必须显式 allowlist。
4. API contract 检查 method/path、query/body/response schema、枚举、分页、错误码。
5. 生成 TS API types/client，减少页面散落的 URL 字符串和 `any`。
6. 对 Java → Rust 兼容接口保留 parity fixture，明确字段兼容、默认值、空值、状态码和分页行为。
7. 变更契约时同时更新后端、前端类型、回归样例和迁移说明。

已有专项审计 PR #4/#6/#9 中的权限和租户问题必须在此门禁中变成可回归测试，不能只依赖人工代码审查。

## 5. P0/P1：数据库与迁移规范

Rust 项目使用 PostgreSQL，但仓库仍保留多个初始化/兼容/临时 SQL 文件。必须建立单一 migration lifecycle：
- 唯一迁移目录与命名规则：递增版本、不可变更已执行 migration。
- baseline 只用于空库初始化；migration 只描述增量升级；seed/demo 数据独立。
- 生产热修 SQL 放在带编号、审批记录、回滚/补偿说明的目录，不混入临时脚本。
- 禁止把 `tmp_alters_3307.sql`、`fix_audit_defaults.sql`、`数据库兼容修正.sql` 直接当作自动迁移入口。
- CI 在临时 PostgreSQL 上从空库完整迁移，再从上一个 release fixture 升级；校验 schema drift。
- 每个 migration 必须包含锁影响、耗时风险、数据回填策略、兼容窗口、回滚/前向修复策略。
- 大表加索引使用并发索引策略（结合 migration 工具能力），避免长事务锁表。
- 资金、库存、权限等表必须有唯一约束、外键/检查约束或明确解释为什么不能使用。
- 事务边界必须覆盖余额、流水、订单状态和幂等记录；跨外部渠道采用 outbox + reconciliation。

## 6. P1：Rust 错误、事务、日志与可观测性规范

建议统一：
- domain error 与 infrastructure error 分离；API 层统一映射 HTTP status / business code。
- 不允许把 DB 错误吞掉后返回成功；best-effort 副作用必须有持久化重试记录。
- 每个业务 command 声明事务边界；跨系统流程采用持久化状态机。
- 关键写操作使用 idempotency key；数据库唯一约束是最终防线。
- 日志包含 request_id、actor_id、tenant_id、business_id；严禁记录 token、密码、支付密钥和完整敏感个人信息。
- 支付/退款/提现/库存/权限变更记录审计事件。
- 指标至少覆盖请求延迟、错误率、DB pool、慢查询、队列积压、重试、渠道超时、幂等冲突。
- 健康检查区分 liveness/readiness，readiness 检查关键依赖。

## 7. P1：安全配置与仓库卫生

当前树中存在被 Git 跟踪的 `admin-semi/.env`。必须核对其内容是否含真实密钥、私有地址或部署凭据；报告不复制任何值。若含凭据：
1. 立即从所有历史版本轮换/吊销；
2. 用 `.env.example` 提供变量名和无敏感默认值；
3. 加入 secret scanning（如 gitleaks）；
4. 在 CI 阻止新凭据提交；
5. 不能仅删除当前文件而忽略 Git 历史。

另需审查 `pc-semi/.env.example`、`pos-semi/.env.example`、Rust config example 与部署脚本的一致性。所有环境变量应有类型、默认值、是否必填、用途、敏感等级和启动校验。

## 8. P1：测试金字塔与验收标准

| 层级 | 必须覆盖 |
|---|---|
| Unit | 纯领域规则、金额/税费、状态机、权限策略、序列化 |
| Repository integration | PostgreSQL 约束、事务、锁、并发与查询过滤 |
| API integration | 登录、权限、租户 scope、请求验证、错误映射 |
| Contract | Java/Rust parity、TS client 与 OpenAPI 一致 |
| Frontend component | 表单、表格、弹窗、加载/错误/空状态、权限隐藏 |
| E2E smoke | 登录、首屏、核心订单/商品/库存/财务路径 |
| Visual regression | Admin 公共页面基座和核心组件断点截图 |
| Performance | 首屏 JS/CSS、路由切换、API waterfall、长任务 |

高风险业务最低测试：
- 支付回调伪造签名拒绝、重复回调幂等、金额/币种/商户号核验。
- 退款并发上限、渠道 unknown、重复 refund_sn。
- 取消订单与支付回调并发。
- SKU/无 SKU 库存恢复、库存跨租户读写拒绝。
- 余额入账与流水事务回滚。
- 权限未配置默认拒绝。

## 9. 分支保护与 PR 规范

- main 禁止直接 push；至少要求 required CI、review、conversation resolution。
- 生产发布必须从受保护 tag/release workflow 产生，禁止任意分支触发生产部署。
- PR 模板包含：背景、范围、行为变化、风险、迁移、测试、截图/性能对比、回滚方案。
- 单 PR 一个主题；禁止把重构、功能、样式、数据库 migration 混成一个大 PR。
- 每个实现 PR 指向对应审计条目 ID，关闭条件可追踪。
- CODEOWNERS 覆盖 payment、identity、database/migrations、admin shared UI、deployment。
- 依赖升级 PR 必须展示 lockfile diff、漏洞扫描和构建验证。

## 10. 推荐实施 PR 拆分

1. `PR-standards-01`：EditorConfig / Prettier / ESLint / Stylelint baseline。
2. `PR-standards-02`：四个前端项目统一 typecheck/lint/test/build scripts 与 CI matrix。
3. `PR-standards-03`：Rust fmt/clippy/test、依赖方向检查。
4. `PR-standards-04`：API route permission manifest + default deny + coverage gate。
5. `PR-standards-05`：OpenAPI → TS types/client contract gate。
6. `PR-standards-06`：PostgreSQL migration lifecycle / empty DB + upgrade CI。
7. `PR-standards-07`：secret scanning、环境变量 schema、仓库卫生。
8. `PR-standards-08`：测试金字塔与高风险并发集成测试。
9. `PR-standards-09`：main protection、release gate、PR template/CODEOWNERS。

每个 PR 需提供明确命令、文件范围、预期失败案例、验收证据；不要仅新增文档后就宣称规范落地。

## 11. 审计边界

本报告核对了 package scripts、工具链版本、Rust crate 目录、API contract 入口、workflow/仓库结构和若干数据库脚本命名。未执行所有 workflow、数据库 migration replay、secret scanner 或完整 Cargo dependency graph。被跟踪的 `.env` 是需核查的暴露面，不代表已确认其中存在有效密钥。

## 12. 测试资产盘点补充

按文件名模式 `*.test.* / *.spec.*` 对当前 tree 统计：
- 前端测试文件 30 个，全部位于 `uniapp-react`。
- Admin / PC / POS 当前没有匹配到前端 unit/component test 文件。
- Rust 当前至少有 3 个集成测试文件：OpenAPI contract integrity、HTTP endpoints、core schema consistency；还需通过 Cargo manifest/测试目录确认是否存在其他非标准命名测试。
- 因此目前测试分布明显偏向 H5，管理后台、PC 商城和 POS 的组件/业务回归覆盖不足。

实施要求：先为 Admin 公共基座、权限/租户 scope、支付退款表单、订单/库存操作建立组件和 API integration tests；PC 优先覆盖 checkout/product detail/member auth；POS 优先覆盖收银、支付、退款和断网恢复。不要把“build 成功”当作业务正确性的证明。
