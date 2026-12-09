# NexTrade 全局工程审计与整改交接

- 审计日期：2026-12-10
- 审计基线：`main`（审计分支从当日 main 创建）
- 仓库：`lanline123/NexTrade-Postgres`
- 文档性质：静态仓库审计与整改规划，不代表生产环境验证
- 关联 PR：前端 CI PR #2（另见 GitHub Pull Request）

## 1. 执行摘要

本轮审计覆盖仓库目录结构、前端项目脚本、GitHub Actions、Rust workspace / API 契约代码、PostgreSQL 部署文档与增量 SQL、后端部署脚本、Schema 测试及交接文档。

当前主要风险不只是大文件和重复 CSS，而是工程闭环存在缺口：

1. **数据库可重建性**：仓库文档说明没有完整 PostgreSQL 基线 DDL，现有 PG SQL 以增量修复为主，新环境依赖现有数据库结构导出。
2. **迁移可验证性**：API 契约构建允许契约缺失时继续编译，契约完整性测试可能提前跳过，Cargo Test 通过不等于契约覆盖率已验证。
3. **发布可恢复性**：后端部署脚本的异常恢复边界需要覆盖整个切换过程，而不应只覆盖健康检查阶段。
4. **质量门禁完整性**：前端专项质量脚本及 Rust fmt / Clippy 尚未全部接入 PR 门禁。
5. **架构可维护性**：Admin 页面与 CSS、Rust 订单/供应链/联邦模块存在职责集中，需要按业务边界拆分，而不是机械按行数拆文件。

建议先建立可重建、可验证、可回滚的工程基线，再推进业务模块重构。

## 2. 本轮验证结果

### 2.1 PR #2 前端 CI

工作流运行：`48352914984`，head commit：`f97153fbd985dcb9bee9bbaa2c88888d554d7190`。

| Job | 结果 |
|---|---|
| Admin build | success |
| PC typecheck + build | success |
| H5 typecheck + build | success |
| POS build | success |

POS 首轮构建发现 Web Bluetooth `BufferSource` 类型兼容问题，已在 PR 分支的 `pos-semi/src/bluetooth/ScaleManager.ts` 中将命令复制到新建的 `ArrayBuffer` 后写入。该修改保持命令字节不变。

### 2.2 现有 Rust CI

工作流运行：`48352914974`，同一 PR head。

| Job | 结果 |
|---|---|
| Cargo Check | success |
| Cargo Test | success |

**解释边界：** 这只能证明当前 workflow 中实际执行的 Cargo Check / Cargo Test 通过。它不证明 Clippy、rustfmt、生产数据库迁移、API 契约完整性（若契约输入缺失并被测试跳过）或生产部署可用性通过。

### 2.3 PR 分支基线

PR #2 当时仍基于旧 main SHA `7a8e34182a06be75410c2c1fb281a598876052b1`；main 已前进到 `a8f9857858527d2fa79e48b7048b5d04b201d435`。比较结果显示 PR 分支相对 main ahead 5 / behind 1，文件级变更集中于 5 个前端 CI / 构建 / POS 文件，未与那笔 Admin CSS / CHANGELOG 提交发生文件重叠。

后续接手者应先同步最新 main 并重新跑全量 CI，再把 PR #2 视为可合并状态。不要因为当前 CI 绿灯就忽略基线落后。

## 3. 已确认的技术债务

### TD-001：Admin CSS 重复规则和布局责任不清
- 证据：`admin-semi/src/styles.css` 约 9,907 行、约 1,555 个 CSS 规则块。
- 已发现重复定义：`.page-content` 约 3 处、`.base-settings-list` 约 3 处、`.login-page` 约 7 处、`.auto-config-subgroup` 约 7 处、`.auto-config-field` 约 5 处。
- 影响：样式覆盖顺序难以预测，页面宽度、padding 与响应式行为容易产生回归。
- 建议：先明确全局布局容器、页面内容区、列表容器的唯一职责；建立截图/视觉回归后再合并重复规则。不要仅凭同名选择器直接删规则。

### TD-002：Admin 应用入口职责集中
- 证据：`admin-semi/src/App.tsx` 约 2,250 行；`AutoConfigPage.tsx` 约 1,205 行；`ListPage.tsx` 约 614 行。
- 影响：路由、页面装配、状态和业务组件边界不清，局部变更容易影响全局。
- 建议：先建立模块依赖图和页面注册清单，再按路由/装配、业务 hooks、视图组件、API adapter 分层迁移。保持路由、权限、菜单与页面行为不变。

### TD-003：Rust 大模块按业务域拆分
- 证据：`config_basic.rs` 约 11,054 行；`federation.rs` 约 5,840 行；`order_admin.rs` 约 5,454 行；`supply_chain.rs` 约 3,778 行；另有 infrastructure 下同名订单模块约 2,202 行。
- 影响：业务职责耦合、审查困难、测试难以定位。
- 建议：先盘点 public API、调用方、事务边界、状态机、权限和副作用，再按业务用例迁移。不得只按函数数量切文件。

### TD-004：前端 PR 基础门禁此前缺失
- 证据：原前端构建 workflow 以手动触发为主，PR 缺少统一四端门禁。
- 状态：PR #2 新增前端 PR 检查工作流，四端基础检查在运行 48352914984 中全部通过。
- 后续：同步 main 后复验，并检查路径过滤是否覆盖共享包、锁文件、workflow 和跨端依赖。

### TD-005：main 分支保护 / required checks 尚未建立
- 证据：此前读取 GitHub branch protection 时返回 `protected: false`。
- 风险：CI 绿灯不等于合并时强制执行；未经检查的提交仍可能进入 main。
- 建议：等必需检查名称稳定、分支策略确定后，再由仓库管理员启用 branch protection / ruleset，并将必需检查设为 required。此项属于仓库管理设置，需维护者明确确认后执行。

### TD-006：TypeScript strict 配置不一致
- 证据：Admin / PC / POS strict 开启，H5 strict 关闭；PC tsconfig include 曾包含临时目录。
- 影响：各端类型安全基线不一致。
- 建议：单独制定 H5 strict 收紧计划，先统计错误，分模块处理；移除无必要临时目录纳入范围前，先确认其是否被工具链使用。

### TD-007：依赖安装曾存在非锁文件回退
- 证据：Admin / PC / H5 发布 workflow 曾出现 `npm ci || npm install`。
- 状态：PR #2 已移除相关静默回退；Admin 通过 pc-semi 锁文件依赖安装共享 Sass，再安装 Admin 锁文件依赖。
- 后续：确认所有前端工作流均使用锁文件，审查 npm cache / Node 版本是否一致。

### TD-008：测试分布不均
- 证据：静态盘点约 36 个显式测试文件；Rust 另有内联与集成测试。
- 限制：文件数量不是覆盖率，无法据此推断业务覆盖比例。
- 建议：按风险建立测试矩阵，优先订单、支付、库存、退款、售后、供应链、权限、跨站同步；增加关键流程集成测试。

### TD-009：前端专项质量脚本未全部纳入 PR
- 证据：Admin package scripts 包含 `verify:ui`、`verify:config`、`verify:pages`、`i18n:check`、`audit:api`、`verify:title`；PC 包含 `audit:pc`、`audit:i18n`、`audit:links`；H5 有 Vitest。
- 状态：PR #2 当前主要运行 build / typecheck，并未全部运行这些专项脚本。
- 建议：先核实脚本耗时、稳定性、是否依赖外部服务；拆成快速静态检查、单元测试、按路径触发检查和定期检查。对失败的脚本先修复基线，不要一次性将所有检查硬设为 required。

### TD-010：Rust fmt / Clippy 未形成 CI 门禁
- 证据：`.github/workflows/check-rust.yml` 安装工具链，但实际 job 执行 Cargo Check / Cargo Test；未看到 `cargo fmt --all -- --check` 和 `cargo clippy --workspace --all-targets`。
- 证据补充：workspace 定义了较严格的 Clippy lint（all / pedantic / nursery / cargo deny）。
- 建议：新增独立 job 先跑基线；收集现存问题并分批修复，再纳入 required checks。不要把 Clippy warning 与实际编译失败混为一谈。

### TD-011：仓库缺少可独立重建的 PostgreSQL 基线
- 证据：`rust/deploy/README.md` 说明仓库没有完整 PostgreSQL 基线 DDL；PG 目录主要是增量修复脚本，旧 migrations 属于 MySQL 时代，不能直接用于 PostgreSQL；新环境需从现有数据库导出 schema。
- 风险：新环境、灾备恢复和 CI 数据库无法仅凭仓库从零重建，结构漂移难以发现。
- 建议：以经过确认的生产 PG schema 为基准，建立版本化 baseline、迁移版本表、空库初始化验证、升级验证、结构 diff 和恢复演练。任何生产迁移必须先做数据备份、预检和回滚演练。

### TD-012：后端部署切换的失败恢复边界需要加固
- 证据：`tools/deploy-rust-bt.ps1` 包含备份、停止服务、替换二进制、启动及健康检查流程；当前需要进一步确认切换中间步骤失败时的恢复覆盖。
- 风险：停止服务后若文件替换、权限设置或启动前步骤失败，可能未进入现有健康检查回滚分支。
- 建议：部署前校验新旧文件 SHA256；新文件先上传到临时路径；备份确认后再切换；整个停服到健康检查过程统一 try/finally / trap；任一步失败都尝试恢复旧二进制并再次健康检查；保留版本号和部署日志。
- 验收：注入上传失败、备份失败、替换失败、启动失败、健康检查失败等故障，逐项证明恢复行为。未做故障注入前，不得宣称回滚可靠。

### TD-013：API 契约输入缺失时构建与测试仍可能成功
- 证据：`rust/crates/api/openapi/build.rs` 在 `rust/docs/api-contract.json` 缺失时仅输出 warning，不设置 `has_api_contract`，仍允许编译。
- 证据：`rust/crates/api/openapi/src/lib.rs` 缺契约时嵌入空契约；`Contract::is_available()` 通过 endpoints 是否为空判断。
- 证据：契约完整性测试可能在契约不可用时提前退出；仓库忽略规则包含 `rust/docs/`。
- 影响：Cargo Test 绿灯可能只说明“没有契约时跳过了验证”，而不是接口覆盖率已验证。
- 建议：将脱敏契约作为正式版本化输入，或在 CI 中可重复生成并校验；契约缺失应在专门的契约门禁中 fail（而不是影响所有本地开发构建）；报告明确区分 passed / skipped / unavailable；为方法+路径匹配、重复路由、权限和认证差异增加测试。

### TD-014：Rust 构建目标与生产运行时基线需统一（待核实）
- 证据：不同工作流/交接材料分别出现 glibc 2.32、Rocky Linux 8 / glibc 2.28、OpenCloudOS 9.4。
- 说明：这些描述可能分别代表构建容器、兼容目标和生产 OS，不足以直接证明不兼容。
- 建议：在实际生产主机采集 OS、glibc、OpenSSL 和动态库信息；用 ldd / readelf 验证最终二进制；明确统一的最低运行时基线与构建镜像，并增加目标环境 smoke test。

### TD-015：部署与交接文档含历史目录描述
- 证据：`rust/deploy/README.md` 仍出现 `rust/web/admin-semi`、`rust/web/pc-semi` 等旧目录描述；当前前端目录在仓库根目录。
- 建议：统一维护源码位置、构建命令、产物路径、服务名、端口、配置来源、数据库兼容、回滚和故障排查文档；文档路径由 CI 检查存在性。

### TD-016：Schema 一致性测试覆盖面有限（需量化）
- 证据：`rust/crates/core/tests/schema_consistency.rs` 存在约 30 个测试项 / 约 29 个实体映射断言。
- 限制：仅凭单个测试文件无法得出全仓库实体总量或总体覆盖率。
- 建议：自动统计实体定义、数据库表和 schema snapshot 覆盖映射；为订单、支付、库存、售后和供应链关键表优先建立字段、类型、nullable、默认值和索引检查。

## 4. 额外需要纳入后续审计的领域

以下项目目前没有足够证据作出“存在缺陷”的结论，应作为下一轮只读核查清单，而不是直接标成已确认技术债务：

- 认证与授权：JWT 生命周期、刷新/撤销、权限默认拒绝、跨租户数据隔离。
- 支付与资金：回调签名、幂等键、重复回调、退款状态机、金额精度与账务对账。
- 订单与库存：并发扣减、超卖、取消释放、拆单/合单事务、消息重试。
- 异步任务：任务幂等、死信、重试上限、可观测性和补偿流程。
- 外部集成：微信/物流/支付等密钥轮换、超时、限流、重试和降级。
- 数据安全：敏感字段日志脱敏、备份加密、最小权限、审计日志。
- 可观测性：结构化日志、trace id、指标、告警、健康检查与就绪检查。
- 供应链安全：依赖漏洞扫描、SBOM、构建产物签名和来源证明。
- 运行配置：环境变量 schema、启动时配置校验、secret 注入和配置漂移。
- 性能：关键 SQL explain、索引、慢查询、分页边界、缓存失效和压力测试。

## 5. 推荐 PR 执行顺序

每个 PR 只解决一个可验收主题；每完成一个可独立审查的工作单元即提交，不把多个高风险改动捆绑。

| 顺序 | PR 建议 | 主要交付物 | 验收标准 |
|---|---|---|---|
| A | 前端基础 CI | 四端 PR 检查、锁文件安装 | 最新 main 上四端检查全绿 |
| B | Admin 布局基线 | 容器职责、布局规范、视觉基线 | 主要页面无宽度/滚动回归 |
| C | 前端专项质量门禁 | verify / audit / i18n / Vitest 分层接入 | 每个 job 可独立定位失败 |
| D | Rust 静态质量门禁 | fmt、Clippy | 基线清零或明确豁免清单 |
| E | API 契约可靠性 | 版本化契约输入、严格 CI 检查 | 缺契约必定明确失败；覆盖率可复算 |
| F | PostgreSQL baseline | 完整基线、迁移版本和空库初始化 | 空库初始化与升级测试通过 |
| G | 部署回滚加固 | 原子切换、校验、故障注入 | 每个切换阶段失败均能恢复 |
| H | Admin CSS / App 拆分 | 样式规范、模块边界 | 页面行为与权限不变 |
| I | Supply Chain 拆分 | 子域边界、事务与测试 | API / 业务行为回归通过 |
| J | Order Admin 拆分 | 用例、状态机、事务边界 | 订单/退款/售后回归通过 |
| K | Federation 拆分 | 配对、同步、结算等边界 | 跨站一致性与重试测试通过 |
| L | TypeScript / Schema 长期治理 | strict 收紧、实体映射覆盖 | 无未解释的类型/结构差异 |

### 每个 PR 的统一要求

1. 从最新 main 建立分支，避免长期落后。
2. 先写清楚改动范围、非目标和兼容性约束。
3. 先增加/确认测试，再改业务实现。
4. 小步提交；每个提交说明目的，不混入无关格式化。
5. 运行与改动范围匹配的 CI；失败必须记录根因。
6. 检查 diff，确认没有密钥、生产配置、数据文件或生成物误入。
7. PR 保持 Draft，直到检查和人工审查完整。
8. 未经维护者明确批准，不合并、不修改 main protection、不执行生产迁移或部署。

## 6. 给接手 AI 的工作指令

接手时先阅读本文件，再读取 PR #2 当前状态和 main 最新提交。不要把本报告中的“建议”当成已实施代码。

**第一批建议任务：**
1. 检查 PR #2 的基线同步状态；如需更新，优先用安全方式同步 main，再重跑前端与 Rust CI。
2. 单独开 PR 实施 Rust fmt / Clippy 基线检查；先报告现存错误，不要盲目批量修复。
3. 单独开 PR 解决 API 契约输入可用性与 CI skipped 语义。
4. 对 PostgreSQL baseline 和部署回滚先补设计、测试计划及验收脚本，不直接触碰生产数据库。
5. 每个主题独立分支、独立 PR、独立提交；不得在一个 PR 中顺手重构订单、支付或库存核心业务。

## 7. 审计边界与待补证据

- 本轮以 GitHub 仓库文件和 GitHub Actions 结果为证据；没有连接生产主机、生产数据库或云服务。
- 没有执行数据库迁移、生产部署、压力测试、渗透测试或灾备恢复。
- glibc 目标兼容性、部署脚本所有异常路径、Schema 总体覆盖率仍需运行环境或更完整的静态/动态检查确认。
- “测试文件数量”不等于代码覆盖率；“Cargo Test success”不等于契约测试必然实际执行。
- 本报告用于指导整改与交接，不替代代码审查、生产变更审批或安全审计。

---


## 8. 后续审计报告索引（2026-12-10 追加）

第一轮总报告之后，又完成了以下专项静态审计。接手 AI 应同时阅读这些独立报告，不要只依赖本文件中的摘要：

- [PR #4：认证授权与支付资金一致性审计](https://github.com/lanline123/NexTrade-Postgres/pull/4) — 退款申请租户校验、余额支付事务、refresh token、短信验证码、API Token。
- [PR #5：发布工作流与部署安全审计](https://github.com/lanline123/NexTrade-Postgres/pull/5) — Release ref gate、Admin / PC 部署脚本失败恢复、锁文件与工具链固定。
- [PR #6：支付回调验签与 Apple Pay SSRF 审计](https://github.com/lanline123/NexTrade-Postgres/pull/6) — UMS 公开通知缺少验签、支付流水直接标记 paid、Apple Pay validationUrl SSRF。该项应优先处理。
- [PR #7：退款并发与资金幂等审计](https://github.com/lanline123/NexTrade-Postgres/pull/7) — 退款额度 TOCTOU、处理中退款未纳入额度守卫、余额退款并发入账。
- [PR #8：订单取消与库存一致性审计](https://github.com/lanline123/NexTrade-Postgres/pull/8) — 无 SKU 库存恢复错误、取消与支付回调竞争、库存恢复缺少可靠重试。
- [PR #9：库存租户隔离与 IDOR 审计](https://github.com/lanline123/NexTrade-Postgres/pull/9) — 请求头决定库存操作作用域、query.shop_id 覆盖、库存详情 IDOR。

**专项审计边界：** 上述报告均为静态代码审计，未修改业务实现、未连接生产、未执行真实支付/退款或跨租户攻击测试。报告中 P0/P1 风险应先由维护者核实生产路由是否启用并安排修复，不应因文档合并而视为风险已关闭。

## 9. 当前审计状态

本仓库仍未达到“全仓库审计完成”。已覆盖工程基线、认证授权、支付回调、退款并发、发布部署、订单取消/库存恢复和库存租户隔离。仍需继续覆盖：
- 供应商、商户、POS、门店、平台多租户上下文与全管理端 IDOR；
- 其他支付渠道回调、退款渠道和提现流程；
- 订单履约、发货、售后、积分、优惠券、礼品卡和分销资金链；
- PostgreSQL baseline / migration ledger / 结构漂移与恢复；
- Java → Rust API 契约和业务行为差异；
- 异步任务、消息重试、可观测性、依赖安全和前端质量体系。

后续必须继续按“一个专项审计报告一个 PR、一个整改主题一个 PR”的方式推进。


## 10. 工程治理三大专项审计（2026-12-10）

按用户指定顺序，新增三份可直接交给实现 AI 的详细审计：

1. [PR #10：代码结构与技术债务拆解](https://github.com/lanline123/NexTrade-Postgres/pull/10) — 全仓库大文件热点、Admin App / Rust services / PC/H5/POS 页面拆分建议、模块依赖方向、遗留资产治理和安全重构方法。
2. [PR #11：工程规范与质量门禁](https://github.com/lanline123/NexTrade-Postgres/pull/11) — 多前端 scripts 差异、ESLint/Prettier/Stylelint、Rust fmt/clippy、API 权限默认拒绝、OpenAPI 契约、PostgreSQL migration、secret scanning、测试金字塔、分支保护。
3. [PR #12：Admin 页面基座、组件与 CSS](https://github.com/lanline123/NexTrade-Postgres/pull/12) — AdminPage 页面契约、宽度/间距 Token、公共表格/筛选/表单/状态组件、iframe 宽度诊断、PC legacy SCSS、POS legacy CSS、H5 平台边界。

## 11. 治理顺序与安全前置条件

用户要求的治理顺序为：
- 第一阶段：代码结构/屎山拆解；
- 第二阶段：工程规范与质量门禁；
- 第三阶段：页面、组件与 CSS 复用。

但安全资金问题不能等待三阶段结束。PR #6 的支付回调验签、PR #4/#7 的身份和退款幂等、PR #8/#9 的订单库存和租户隔离属于独立的生产风险，应与第一阶段并行优先修复。任何重构不得延后或弱化这些修复。

## 12. 完整性声明

当前已完成仓库级文件/目录/体积盘点和主要入口/代表性热点的静态审计，并形成三份实施级报告。由于仓库包含 4,798 个 tracked files，本轮没有逐行人工审阅全部文件，也没有完成浏览器全页面 computed-style 扫描、全量 AST 重复代码扫描、完整 Cargo 依赖图、数据库 migration replay 或生产压测。因此不能声称“每一行代码已审计无遗漏”。后续实现 PR 必须补足机器化扫描与运行时验证，并更新风险台账状态。
