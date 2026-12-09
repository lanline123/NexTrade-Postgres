# 全仓库工程治理审计 A：代码结构与技术债务拆解

- 日期：2026-12-10
- 基线：`main` @ `12e1b568d319d2d628dbe513266f09184a6e8582`
- 审计范围：仓库 4,798 个 tracked files；Admin / PC / POS / H5 / Rust workspace；目录与体积盘点、入口/框架/代表性大文件静态检查。
- 目的：给后续 AI 提供可执行的拆分清单，不在本 PR 直接改业务代码。
- 结论等级：代码体积与职责集中是已确认事实；具体耦合/重复实现需按本报告列出的调用链逐步验证，不能仅凭文件大小判定。

## 1. 总体判断

仓库不适合推倒重写，但存在明显的“模块边界有了、文件边界没有跟上”的技术债务。Rust 已有 `core / services / infrastructure / api / security` 分层，前端也已有 `framework`、`components`、`hooks` 等公共目录；主要问题是大型入口、业务页面、服务文件和样式文件继续承载多种职责，导致修改影响面难以预测。

本轮仓库树统计：
- tracked files：4,798。
- Rust 源文件：1,379 个；TypeScript：551 个；TSX：1,442 个；CSS：178 个；SCSS：476 个。
- 前端项目：`admin-semi`、`pc-semi`、`pos-semi`、`uniapp-react`，另有 `auth-semi`。
- Rust crate manifest 共 10 个，集中在 `rust/crates`。
- 文件大小只是热点定位指标，不等同于复杂度测量；但多个源文件达到 80–300 KB，已经不适合继续堆叠职责。

## 2. P0/P1 热点：应先治理的超大文件

### 2.1 Admin React

| 文件 | 约大小 | 约行数/说明 | 建议 |
|---|---:|---|---|
| `src/App.tsx` | 129 KB | 2,250 行 | 拆成路由注册、页面加载映射、认证/启动状态、全局 bootstrap、错误边界；App 只保留组合根 |
| `src/layout/AdminLayout.tsx` | — | 848 行 | 拆 Header、Nav、Tabs、ShopSwitcher、MessageCenter host、Layout state/hooks |
| `src/pages/FinanceMoreLists.tsx` | 169 KB | — | 按财务子域/列表拆页面和查询 hook，不继续堆 if/else |
| `src/pages/PcDecorateEditor.tsx` | 250 KB | — | 拆编辑器 shell、画布、属性面板、模块注册表、保存/发布流程、预览桥接 |
| `src/pages/SupplyChainPurchasePages.tsx` | 126 KB | — | 拆采购单/入库/供应商业务模块，抽共享筛选、表格、状态动作 |
| `src/pages/MaterialCenter.tsx` | 101 KB | — | 拆资源列表、上传任务、目录树、选择器适配器 |
| `src/components/ProductFormDrawer.tsx` | 67 KB | — | 拆商品基础信息、SKU、媒体、价格/库存、验证 schema |
| `src/framework/ListPage.tsx` | — | 614 行 | 只保留通用列表编排；筛选 renderer、toolbar、批量动作、分页和状态分别独立 |
| `src/framework/FormDrawer.tsx` | — | 170 行 | 保留轻量壳；字段状态、分组导航、校验定位需要可单测 |

补充：`ListPage` 当前内置多种筛选渲染、翻译占位符推断、查询状态、表格、分页、抽屉、标签筛选等逻辑。后续应通过明确的 config contract 扩展，而不是不断向组件增加分支。

### 2.2 Rust

| 文件 | 约大小 | 建议拆分方向 |
|---|---:|---|
| `services/src/hub/federation.rs` | 238 KB | federation settings / member sync / SSO / mapping / event handling |
| `services/src/trade/order_admin.rs` | 223 KB | order query / lifecycle commands / shipping / after-sales coordination |
| `services/src/trade/order.rs` | 169 KB | order creation / pricing / inventory / cancel / payment callback orchestration |
| `services/src/trade/aftersales.rs` | 153 KB | application / audit / return logistics / refund coordination |
| `services/src/catalog/product_manage.rs` | 145 KB | product command / SKU / media / attributes / import-export |
| `services/src/trade/aftersales_client.rs` | 130 KB | client-specific DTO mapping 与领域规则分离 |
| `services/src/payment/refund_apply.rs` | 112 KB | refund state machine / eligibility / execution / side effects |
| `services/src/payment/pay.rs` | 107 KB | payment intent / channel adapter / callback orchestration |
| `services/src/catalog/product_stock.rs` | 87 KB | stock command / allocation / records / tenant scope |
| `infrastructure/src/db/repo/hub/federation.rs` | 156 KB | 按聚合/查询用例拆 repository 文件 |
| `infrastructure/src/db/repo/catalog/product_manage.rs` | 95 KB | product / SKU / media / attribute queries |
| `infrastructure/src/db/repo/trade/order_admin.rs` | 92 KB | 列表查询、详情、状态更新按用途拆分 |

**拆分约束：**
- 不改变公开 API、JSON 字段、数据库表结构和业务状态码。
- 每次只拆一个业务聚合或一条调用链；先补 characterization tests，再移动代码。
- 领域规则放 services/core；SQL 放 infrastructure；HTTP DTO/路由放 api。
- 禁止 service 直接跨域拼 SQL；禁止 infrastructure 反向依赖 services。
- 新模块先定义稳定接口，再迁移实现；不要创建只有一行转发的无意义文件。

### 2.3 PC / H5 / POS

- `pc-semi/src/decorate/components/modules.tsx` 约 288 KB：模块 registry、配置类型、预览/渲染不应共处一个文件；拆为模块元数据、模块配置 schema、模块渲染组件、编辑器注册。
- `pc-semi/src/components/ProductDetailClient.tsx` 约 107 KB、`CheckoutClient.tsx` 约 87 KB：拆为页面容器、数据 hooks、价格/库存/规格/购物车等业务片段。
- `uniapp-react/src/pages/order/check.tsx` 约 101 KB、`user/order/info.tsx` 约 93 KB、`product/specification/index.tsx` 约 91 KB：按状态/业务步骤拆分，不把 Taro 页面组件变成服务层。
- `pos-semi/src/legacy/00-index.css` 约 357 KB 且只有 2 行，是历史压缩 CSS；必须先确认生成来源、页面依赖和覆盖规则，再迁移，不能直接格式化或删除。

## 3. 已确认的结构问题与治理目标

### 3.1 Admin 入口承担过多编排职责
`App.tsx` 同时维护大量 lazy page imports、页面选择/路由状态、启动配置和认证状态。建议建立：
- `app/bootstrap/`：认证恢复、系统配置、主题、租户上下文；
- `app/routes/`：PageKey → lazy component 映射和路由元数据；
- `app/providers/`：I18n、权限、主题、查询缓存；
- `app/shell/`：布局壳和错误边界。
验收：App 根文件目标不超过 300 行；页面注册表可静态审计；首次加载 chunk 不包含非首屏页面。

### 3.2 大页面按业务边界拆，不按 UI 片段随意切
对 Orders / Finance / SupplyChain / MaterialCenter / Decorate Editor，先画出页面状态、API 调用、表单 schema、业务动作、组件依赖图，再按 use case 拆分。不得把多个页面抽成一个巨大万能组件。

### 3.3 Rust service/repository 按聚合和用例拆
优先顺序：
1. payment + refund（资金安全与幂等）
2. trade/order + aftersales（订单状态机）
3. catalog/product + stock（库存一致性）
4. hub/federation（超大文件、外部集成）
5. merchant/vendor/wholesale（多租户边界）
验收：单文件目标 < 800 行；超过 1,000 行必须在 PR 描述解释原因和后续拆分计划。该阈值是治理目标，不是机械硬限制。

### 3.4 清理历史遗留必须有来源清单
仓库含 `scratch/`、`rust/tmp_alters_3307.sql`、`rust/fix_audit_defaults.sql`、`rust/数据库兼容修正.sql`、`pos-semi/src/legacy` 等明显需要确认用途的路径。处理方式：
- 标注 source-of-truth、是否生成、是否线上依赖、是否迁移历史；
- 生产初始化 SQL 与迁移脚本分开；
- 临时脚本移到受控 `tools/maintenance/` 或从仓库删除；
- 删除前检查 workflow、部署脚本、文档和构建引用。
不得把历史 SQL 直接删除或重排，避免破坏数据库初始化/升级。

## 4. 建议建立的模块依赖规则

```
Frontend:
app/bootstrap + app/shell
        ↓
features/<domain> (page, hooks, components, api, schemas)
        ↓
shared (ui primitives, utilities, tokens)
        ↓
vendor design system

Rust:
api (HTTP / DTO / auth extraction)
        ↓
services (use cases / orchestration)
        ↓
core (entities / value objects / domain rules)
        ↑
infrastructure implements repository / external adapters
```

Rust 的依赖方向需以实际 Cargo crate graph 为准；本轮确认 crate 分层存在，但尚未用 cargo metadata 对全部依赖边做机器验证。下一阶段应加入依赖方向 CI 检查。

## 5. 必须建立的重构方法

每个拆分 PR 必须：
1. 列出旧文件中被迁移的职责和新文件映射表。
2. 列出 API、数据库、权限、缓存、事件、副作用的行为不变性。
3. 先补现有行为测试，再移动代码；无测试的资金/库存流程禁止先重构后补测。
4. 禁止顺便改 UI、接口命名、数据库字段或状态码。
5. 运行对应项目 typecheck/build/test、Rust check/test、相关回归脚本。
6. 给出 bundle/chunk、页面性能或查询数量的前后对比（适用时）。
7. 一个 PR 只做一个领域或一个明确的结构目标；每个 PR 控制可审阅规模。

## 6. 推荐执行顺序（拆成独立实现 PR）

| 优先级 | PR 主题 | 主要目标 |
|---|---|---|
| P0 | payment/refund characterization tests + state machine boundary | 先锁住资金行为，再重构 |
| P1 | Admin App bootstrap/routes decomposition | 降低入口耦合和首屏依赖 |
| P1 | Rust order/payment service decomposition | 按 use case 拆分超大 service |
| P1 | Rust repository decomposition | SQL 查询边界与职责清晰 |
| P1 | Admin Decorate Editor decomposition | 编辑器 shell / registry / panels / preview 分离 |
| P1 | PC Decorate registry decomposition | 配置、schema、预览、渲染拆分 |
| P2 | Finance / SupplyChain / MaterialCenter pages | 页面按领域拆分 |
| P2 | H5 order/product page decomposition | 按步骤和状态拆分 |
| P2 | scratch / legacy / SQL asset inventory | 清理来源不明的遗留资产 |

## 7. 与既有专项审计的关系

本报告不替代 PR #4–#9：
- PR #4/#6/#7：身份、支付回调、退款并发问题先修复，再重构。
- PR #8：订单取消/库存补偿状态机先补测试。
- PR #9：库存租户 scope 先从 JWT 统一，再拆分 stock service。
- PR #5：发布脚本和工具链单独处理。

## 8. 明确不做的事

- 不推倒 Rust workspace。
- 不一次性重写全部页面。
- 不把所有页面强行改成同一个万能 ListPage。
- 不把数据库 SQL、领域规则和 HTTP 处理器混在同一层。
- 不在没有对照测试的情况下删除 legacy CSS、SQL 或兼容逻辑。
- 不把“文件变小”当成唯一验收指标。

## 9. 审计边界

本报告基于仓库树、文件体积、项目 manifest、入口、布局、通用框架及代表性热点文件的静态检查。尚未对 4,798 个文件逐行人工审阅，也未执行全量 profiler、静态依赖图或调用图扫描。体积热点是确定事实；重复代码、循环依赖、隐性副作用需在拆分 PR 中通过 AST/依赖扫描和测试继续证实。


## 10. 机器化热点补充盘点

对同一基线 tree 进一步按文件大小过滤，得到 **46 个超过 80 KB 的 TS/TSX/Rust/CSS/SCSS/Less 源文件**。这使“超大文件是局部个例”的判断不成立：需要建立热点治理台账，按业务风险和变更频率分批拆解。完整文件清单已在 PR 描述与本报告第 2 节分类列举的基础上，以以下高优先级路径为首批目标：
- Admin：App、PcDecorateEditor、FinanceMoreLists、SupplyChainPurchasePages、MaterialCenter、DecorateMobilePages、DecoratePcPages。
- PC：decorate/components/modules.tsx、ProductDetailClient、CheckoutClient。
- POS：legacy/00-index.css。
- Rust API/core/services/repository：ai_mcp、lowfreq_extra、generated_permissions、config_basic、federation、order_admin、order、aftersales、product_manage、refund_apply、pay、product_stock 等。
- H5：order/check、user/order/info、product/specification。

此外，`pc-semi/scripts/_legacy-*.mjs` 多个历史探查脚本、`scratch/` 多个部署/热修/验证脚本、`pc-semi/m[1])` 异常文件名均应纳入仓库卫生核查。先确认是否被文档/工作流/本地操作依赖，再决定归档或删除。
