# NexTrade 全仓库技术债务审计报告（基线版）

- 审计日期：2026-12-10
- 审计仓库：`lanline123/NexTrade-Postgres`
- 审计基线：`main` @ `7a8e34182a06be75410c2c1fb281a598876052b1`
- 审计分支：`audit/technical-debt-baseline-2026-12`
- 审计方式：GitHub 源码静态检查、目录清单统计、关键文件结构检查、CI 工作流检查。
- 本报告性质：第一轮静态审计基线，不等同于完整的运行时、性能、安全或数据库审计。

## 1. 结论摘要

当前仓库**存在中高程度的技术债务累积迹象**，但不建议推倒重写。仓库已有可保留的分层基础：Rust workspace 将 core、services、infrastructure、api、security 等职责分开；也已有 Rust 编译/测试流水线、若干前端验证脚本和业务回归工具。

当前主要风险不在于整个架构失效，而在于：

1. Admin 前端公共样式与页面框架存在历史叠加，缺少统一的布局和样式治理边界。
2. 多个核心业务文件过大，服务层/API 层的业务职责集中，理解和回归成本偏高。
3. 前端构建与质量检查尚未形成统一的 PR 自动门禁；不同前端项目的 TypeScript 严格程度不一致。
4. 主分支当前未启用分支保护或必需状态检查，工程治理风险高于单纯代码风格问题。

**总体建议：保留现有业务能力和 Rust 分层，先补质量门禁与公共基座，再分模块渐进式拆分。禁止以“清理”为名一次性重写核心业务。**

## 2. 审计范围与限制

本轮覆盖仓库顶层项目及代表性源码：

- `admin-semi`：App 入口、AutoConfigPage、ListPage、全局 CSS、构建配置与工作流。
- `pc-semi`：TypeScript 配置、构建工作流、项目结构。
- `uniapp-react`：TypeScript 配置、测试文件分布、H5 构建工作流。
- `pos-semi`：项目配置及 legacy 样式入口。
- `rust/crates`：workspace 分层、代表性 core/service/repository/API 文件、Rust CI。
- `.github/workflows`、`regress`、项目 README 与部署/构建脚本。

仓库递归树返回 4,796 个文件项（GitHub tree 未标记截断）。本轮没有在本地克隆仓库执行完整构建、Clippy、测试、依赖漏洞扫描或浏览器 E2E；也没有连接生产数据库验证 SQL 和业务行为。因此，文件规模和重复样式属于可复核的静态证据；运行时性能、缺陷率和实际覆盖率仍需后续验证。

## 3. 已确认问题与建议

### TD-001：Admin 全局 CSS 存在重复规则与级联依赖

- 优先级：P1
- 置信度：高
- 证据：
  - `admin-semi/src/styles.css` 约 9,907 行，约 1,555 个 CSS 规则块（按选择器块的静态统计）。
  - `.page-content` 有 3 处定义。
  - `.base-settings-list` 有 3 处定义。
  - `.login-page` 有 7 处定义。
  - `.auto-config-subgroup` 有 7 处定义。
  - `.auto-config-field` 有 5 处定义。
- 影响：
  - 后续声明覆盖前序声明，修改效果依赖 CSS 文件顺序。
  - 公共组件和页面局部样式边界不清晰，修复容易产生跨页面回归。
  - 难以判断重复规则是历史遗留、主题覆盖还是有意的状态样式。
- 建议：
  1. 建立页面布局基准：页面外层容器统一负责外边距，页面主体默认全宽，卡片负责内部 padding。
  2. 对重复选择器逐项做语义归并，不可只按名称删除。
  3. 先治理页面容器、表单、表格、卡片等高复用规则，再处理低复用页面样式。
  4. 增加关键页面截图/布局回归，避免只做 CSS 静态整理。
- 相关已知案例：`baseBasicManage` 使用 `AutoConfigPage` 的 `.base-settings-list`，该类后续规则额外设置左右 20px padding；公共 `.page-content` 本身已有左右 20px padding。小票打印机页面不经过这层额外容器，因此出现内容宽度差异。应先验证所有 AutoConfigPage 使用场景，再统一修复。

### TD-002：Admin 应用入口与通用配置页组件过于集中

- 优先级：P1
- 置信度：高
- 证据：
  - `admin-semi/src/App.tsx` 约 2,250 行、约 129 KB，包含大量页面 key 映射和条件渲染。
  - `admin-semi/src/pages/AutoConfigPage.tsx` 约 1,205 行。
  - `admin-semi/src/framework/ListPage.tsx` 约 614 行。
- 影响：
  - 页面注册、页面装配和业务组件边界不够清晰。
  - 通用页面承载多个配置场景，变更影响面较难直观判断。
- 建议：
  1. 先将页面注册表、页面渲染分发和应用 Provider 拆开，保持路由行为不变。
  2. 将配置页 schema/字段描述、字段 renderer、数据读写逻辑和布局容器分离。
  3. ListPage 仅在确认存在稳定可复用职责后拆分，不为追求小文件而拆散组件。
  4. 每次迁移保持 URL、权限、页面 key、API 请求和用户操作行为一致。

### TD-003：Rust 业务文件规模过大，职责边界需要细化

- 优先级：P1
- 置信度：高（文件规模）；中（实际耦合程度，需进一步依赖分析）
- 代表性证据：
  - `rust/crates/core/src/models/system/config_basic.rs`：约 11,054 行。
  - `rust/crates/services/src/hub/federation.rs`：约 5,840 行。
  - `rust/crates/services/src/trade/order_admin.rs`：约 5,454 行。
  - `rust/crates/api/admin/src/routes/supply_chain.rs`：约 3,778 行。
  - `rust/crates/infrastructure/src/db/repo/trade/order_admin.rs`：约 2,202 行。
- 重要区分：
  - `config_basic.rs` 文件头说明其中配置规格表由 Java 注解/枚举机械抽取，覆盖约 846 个字段规格、102 个端点。不能简单按行数拆成手工维护的多份文件，否则可能破坏生成数据的一致性。应先找到并明确生成脚本与源数据，再决定拆分为生成模块或生成文件。
  - `order_admin.rs` 集中多个订单管理接口、订单状态操作、物流、导入导出等逻辑，适合按业务用例拆分。
  - `supply_chain.rs` 同时包含供应商、商品、采购订单、收货、对账、付款、退货、设置等多类路由/处理逻辑，适合按子域拆分。
  - `federation.rs` 涉及连接配对、商品/会员同步、登录互认、配置分发、跨站订单、账本与结算等多个子能力，适合按领域能力拆分。
- 建议：
  1. 先画清每个大文件的公开接口、数据依赖、事务边界和调用关系。
  2. 以业务用例/子域拆模块，保留原有公开 API 和 SQL 行为。
  3. 生成文件必须标记生成来源并由脚本产出，禁止直接手改生成结果。
  4. 订单、支付、退款、库存、联邦同步拆分必须配套事务、幂等、并发和权限回归测试。

### TD-004：前端质量门禁未统一接入 PR

- 优先级：P1
- 置信度：高
- 证据：
  - `.github/workflows/check-rust.yml` 对 Rust push/PR 运行 cargo check 和 cargo test。
  - `build-admin.yml`、`build-pc.yml`、`build-h5.yml` 当前以手动 `workflow_dispatch` 构建为主。
  - H5 workflow 执行 typecheck 和 build，但 workflow 注释说明 Vitest suite 未纳入 CI。
  - Admin package 已有 build、verify:ui、verify:config、verify:pages、i18n:check、audit:api 等脚本，但当前工作流没有把这些检查作为每个 PR 的统一门禁。
- 影响：
  - 前端公共组件、样式、路由和配置变更可能在合并前没有自动验证。
  - 本地“通过”与 PR 合并条件不一致。
- 建议：
  1. 新建轻量前端 PR 检查工作流，按变更路径触发。
  2. Admin 至少执行 `npm ci`、`npm run build`、适合快速运行的页面/配置/i18n 检查。
  3. PC 执行 typecheck 与 build（可按成本分层）。
  4. H5 执行 typecheck、build，并逐步选择稳定的 Vitest 子集进入 CI。
  5. POS 建立自己的 typecheck/build 门禁。
  6. 重型 E2E 与全量构建可放在合并前或夜间工作流，避免每次提交成本过高。

### TD-005：主分支缺少保护规则

- 优先级：P1
- 置信度：高（GitHub API 当前返回状态）
- 证据：审计时 GitHub API 对 `main` 返回 `protected: false`，保护状态未启用，required status checks 为空。
- 影响：代码可能绕过 PR 审查和 CI 检查直接进入主分支，削弱上述自动化门禁价值。
- 建议：
  1. 在确认团队当前发布流程后，为 main 启用 PR 合并要求。
  2. 将新增的前端基础检查和现有 Rust 检查设置为必需状态检查。
  3. 是否要求审批人数、是否允许管理员绕过，按实际协作方式确定。
  4. 先确保紧急修复和部署流程可行，再启用保护，避免阻塞必要发布。

### TD-006：不同前端项目的类型约束不一致

- 优先级：P2
- 置信度：高
- 证据：
  - `admin-semi/tsconfig.json`：`strict: true`。
  - `pc-semi/tsconfig.json`：`strict: true`，但 include 中累积多个临时 `.next-verify`、`.next-routetest`、`.next-build` 等目录。
  - `pos-semi/tsconfig.json`：`strict: true` 且启用 noUnusedLocals/noUnusedParameters。
  - `uniapp-react/tsconfig.json`：`strict: false`、`allowJs: true`。
- 影响：
  - 不同端对类型错误的拦截能力不一致。
  - PC TS include 混入多套历史临时构建目录，增加配置噪音和类型检查不确定性。
- 建议：
  1. 清理 PC tsconfig 中已不存在的临时构建目录，只保留当前 Next 正式生成目录。
  2. H5 不建议一次性打开 strict；先统计隐式 any、空值和 JS 文件情况，制定分阶段收紧计划。
  3. 统一各端 typecheck 命令和 CI 执行口径。

### TD-007：构建工作流在锁文件安装失败时回退 npm install

- 优先级：P2
- 置信度：高
- 证据：Admin、PC、H5 构建工作流中出现 `npm ci ... || npm install ...`。
- 影响：锁文件与 package.json 不一致时，CI 可能通过非锁定安装继续构建，降低可复现性，并掩盖依赖锁文件问题。
- 建议：
  1. CI 正式构建使用严格的 `npm ci`。
  2. 锁文件不一致应直接失败并修复 lockfile。
  3. 需要兼容旧依赖安装行为时，单独建立迁移任务，不在正式门禁里静默回退。

### TD-008：测试文件分布不均，覆盖率不能只看总数

- 优先级：P1
- 置信度：中
- 证据：
  - 按路径模式统计，仓库存在约 36 个显式测试文件/测试入口，其中多数位于 `uniapp-react`。
  - Rust 也有内联单测和少量集成测试，例如订单管理服务、订单仓储和配置规格模块；因此不能把测试文件数等同于测试覆盖率。
  - `regress/README.md` 已描述关键 API 黑盒回归断言，是值得保留和扩展的质量资产。
- 建议：
  1. 先按业务风险建立测试地图，而不是追求全仓统一覆盖率数字。
  2. 优先覆盖订单状态流转、支付/退款、库存扣减、权限、供应链收货对账和配置读写。
  3. 为 Admin 页面公共框架增加组件测试和关键页面 smoke/E2E。
  4. 将回归脚本纳入发布流程，并保存每次运行结果。

## 4. 暂列观察项（不直接判定为缺陷）

1. `pos-semi/src/legacy/00-index.css` 约 357 KB，属于 legacy 样式入口。需要确认它是否仍是必要的兼容层，以及是否可以分阶段隔离；不能仅因体积大就删除。
2. 仓库存在 `scratch/` 和多份部署/热更新脚本。应先确认哪些仍在使用、哪些是历史诊断材料，再分类归档，不应批量删除。
3. 多个业务文件的行数很大，但部分文件可能包含生成数据、迁移兼容或经过验证的复杂业务逻辑。行数只用于发现候选对象，不是重构依据。
4. `styles.css` 中重复选择器不一定全部是错误；媒体查询、状态样式、主题覆盖可能有意重复，必须结合 DOM 和 computed style 核实。

## 5. 推荐实施顺序

### Phase 0：建立安全基线（先做）

- 建立 PR 前端检查工作流。
- 确认 main 分支保护策略。
- 固化 Admin/PC/H5/POS 的构建和类型检查命令。
- 保存关键页面和核心业务的回归基线。

### Phase 1：Admin 公共布局与 CSS 治理

- 先统一页面容器留白规则。
- 盘点所有 AutoConfigPage 使用者和专用页面。
- 统一全宽、窄内容、双栏、工作台等布局类型。
- 按组件归并 CSS，移除经验证无效/重复的声明。
- 建立页面截图回归清单。

### Phase 2：Admin 应用框架解耦

- 拆分页面注册表和页面装配。
- 将 AutoConfigPage 的 schema、字段 renderer、数据访问和布局职责分开。
- 保持页面 key、URL、权限和 API 行为不变。

### Phase 3：Rust 大模块按业务域拆分

建议优先顺序：
1. `supply_chain.rs`：路由和业务子域较多，适合先验证拆分方法。
2. `order_admin.rs`：业务风险高，必须先补齐状态流转和事务回归。
3. `federation.rs`：先按设计文档梳理子域，再拆模块。
4. `config_basic.rs`：先识别生成源和生成脚本，最后处理文件布局，不直接手改规格数据。

### Phase 4：前端类型和测试体系

- H5 类型约束分阶段收紧。
- 统一多端 PR 检查和构建口径。
- 增加关键页面及关键业务回归。

## 6. PR 拆分建议

| PR | 内容 | 风险 |
|---|---|---|
| PR-A | 前端 CI 检查与锁文件安装策略 | 低-中 |
| PR-B | Admin 页面布局标准与基础容器统一 | 中 |
| PR-C | Admin CSS 重复规则治理（按组件分批） | 中 |
| PR-D | App 页面注册/装配拆分 | 中 |
| PR-E | AutoConfigPage 职责拆分 | 中 |
| PR-F | Supply Chain API 路由按子域拆分 | 中-高 |
| PR-G | Order Admin service/repository 拆分 | 高 |
| PR-H | Federation service 拆分 | 高 |
| PR-I | 配置规格生成链路整理 | 高 |

每个 PR 应限定范围、列出行为不变性、执行相应检查，并避免将格式化、重命名和业务逻辑变更混在同一个 PR。

## 7. 验收原则

- 不以“文件变小”作为唯一成功标准。
- 不改变既有 API 契约、页面 key、权限、数据库字段和业务状态机，除非另立功能变更任务。
- 公共样式修改必须验证至少一个正常页面、一个特殊布局页面和一个窄屏场景。
- 订单、支付、退款、库存等修改必须有针对性的测试或回归证据。
- 所有构建与测试结果必须记录实际命令和结果；未执行的检查不得标记通过。
- 生成文件必须能从明确的源文件/脚本重建。

## 8. 下一步执行建议

审计报告本身不修改业务代码。建议先开 PR-A（质量门禁与锁文件策略）和 PR-B（Admin 布局基线），它们能为后续重构提供保护。随后再进入高风险 Rust 模块拆分。
