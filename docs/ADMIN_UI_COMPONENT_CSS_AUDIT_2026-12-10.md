# 全仓库工程治理审计 C：Admin 页面基座、组件复用与 CSS 设计系统

- 日期：2026-12-10
- 基线：`main` @ `12e1b568d319d2d628dbe513266f09184a6e8582`
- 范围：Admin Semi 页面布局/通用框架、PC Next 样式入口、POS legacy 样式、H5 样式资产与组件目录。
- 目标：建立统一页面结构和可复用组件体系，修复页面内嵌宽度、间距、表格和表单风格不一致。
- 性质：静态审计与架构建议；本 PR 不直接修改 CSS/页面。

## 1. 结论

目前不是“完全没有标准样式”。Admin 已使用 Semi Design，并存在 `framework/ListPage`、`FormDrawer`、`FieldRenderer` 等公共框架；但页面并未形成可强制执行的页面基座契约，公共 CSS 仍然庞大，页面自带 CSS 与历史选择器并存。PC、POS、H5 又是不同应用与不同样式来源，不能直接把 Admin 的 CSS 当作全站标准。

因此正确目标是：
- Admin 内部统一页面壳、内容宽度、标题区、筛选区、表格区、分页区、表单/抽屉；
- PC / POS / H5 保留各自业务设计系统，但共享语义 Token 与少量无业务 UI primitives；
- 旧页面逐步适配，不进行一次性全站换肤；
- 所有宽度和间距通过布局 Token/组件属性控制，禁止页面随意写外层 width/max-width/margin。

## 2. 资产盘点与已确认热点

仓库 CSS/SCSS/Less 资产（按 tracked tree 统计）：
- Admin：159 个 CSS/SCSS/Less 文件。
- PC：37 个。
- POS：19 个。
- H5：443 个。
- 全仓库：178 CSS + 476 SCSS + 4 Less。
- Admin `src/styles.css`：约 181 KB、9,302 行。
- PC `app/globals.scss`：约 223 KB、8,266 行。
- PC `app/core-pages.scss`：约 209 KB；文件头说明由脚本从旧 Vue 样式逐字符迁移，保留历史宽度等规则。
- PC `app/decorate-source.scss`：约 211 KB。
- PC `app/modules-source.scss`：约 109 KB。
- POS `src/legacy/00-index.css`：约 357 KB，只有 2 行，是压缩 legacy CSS。
- Admin `src/pages/decorate-editor.css`：约 96 KB。
- Admin 装修 H5 样式仍有较大的 module.less/module.css/decorate.css。

这些数字表明 CSS 资产缺少按职责分层和逐步淘汰机制。数量本身不是问题，问题是样式来源、作用域、生成关系和页面使用边界需要可追踪。

## 3. P1：Admin 缺少统一的页面布局契约

当前已有：
- `AdminLayout.tsx` 负责主框架，约 848 行。
- `framework/ListPage.tsx` 提供通用列表能力，约 614 行。
- `framework/FormDrawer.tsx`、`FieldRenderer.tsx`、`TagFilter.tsx` 提供部分表单/筛选抽象。
- 页面仍大量存在各自的 JSX、CSS 和专属布局规则。

建议新增统一 `AdminPage` 基座（不应立即替换全部页面）：

```tsx
<AdminPage
  variant="list"
  width="wide"
  title="..."
  description="..."
  actions={<PageActions />}
>
  <PageFilters />
  <PageContent />
  <PagePagination />
</AdminPage>
```

基座职责：
1. 页面背景、内容区、最大宽度、左右 padding、纵向间距。
2. 标题/描述/主操作区对齐规则。
3. 筛选区域与内容区域的间距和响应式换行。
4. 卡片、表格、分页的统一容器。
5. loading / empty / error / permission denied 状态。
6. 页面级滚动容器与固定操作栏边界。
7. 页面宽度 variant：`standard`、`wide`、`fluid`、`full`，有业务理由才允许特殊宽度。

**宽度必须统一计算：**
- 主框架 content container 负责全局可用宽度。
- 页面基座只负责 max-width / padding，不允许页面再套一层无约定的固定宽度。
- 表格可在自己的横向滚动容器内溢出，不得反向撑宽整个页面。
- Drawer/Modal 不参与页面主内容宽度计算。
- iframe/embed 页面必须明确是继承父容器宽度还是按内容 intrinsic width 展示，并提供统一适配器。
- 禁止用页面级 `width: 1200px`、`min-width`、负 margin 作为修复首选。

## 4. P1：制定 Admin 页面类型与组件使用标准

统一四种常见页面：
- List：标题 + actions + filters + table/list + pagination。
- Detail：返回导航 + 标题/状态 + summary + sections + timeline。
- Form：标题 + section navigation + fields + sticky footer actions。
- Workspace：编辑器、看板等全屏/多栏工作区，明确独立布局契约。

公共组件边界：
- `AdminPage`：只负责页面布局。
- `PageHeader`：标题、说明、主次操作。
- `FilterBar`：字段、重置、查询、折叠高级筛选。
- `DataTable`：列定义、加载、空态、行选择、操作列、横向滚动。
- `PaginationBar`：页码、总数、pageSize。
- `FormSection` / `FormField`：标签宽度、必填、帮助、错误。
- `ConfirmAction`：危险操作二次确认。
- `StatusTag`：统一状态码→语义颜色映射。
- `EmptyState` / `ErrorState` / `LoadingState`。
- `ResponsiveDrawer` / `ResponsiveModal`：统一断点和尺寸。

不允许：
- 继续复制粘贴页面级 toolbar/filter/table CSS。
- 把所有业务页面强行塞进 ListPage 配置，导致配置对象比页面本身更复杂。
- 公共组件直接 import 某个业务页面、某个业务 API 或特定领域 store。
- 通过全局选择器覆盖 Semi 内部 DOM 来修复单页问题。

## 5. P1：建立 CSS Token 与作用域规则

建议在 `admin-semi/src/styles/tokens.css` 建立唯一 Token：
- color: primary / text / muted / border / surface / danger / success / warning。
- spacing: 4 / 8 / 12 / 16 / 20 / 24 / 32。
- radius: small / medium / large。
- typography: font-size / line-height / weight。
- layout: page max width、page padding、content gap、form label width、control height。
- z-index: sticky / dropdown / modal / drawer / toast。
- breakpoints: mobile / tablet / desktop / wide。

规则：
1. 页面样式必须 scoped 到页面根 class 或 CSS Module。
2. 公共组件样式归组件目录；业务页面样式归 feature/page 目录。
3. 全局 CSS 只允许 reset、字体、Token、第三方库主题适配。
4. Semi 内部 class override 必须集中在 `styles/vendor/semi-overrides.css`，每个规则标注组件和原因。
5. 禁止在全局文件堆积业务页面选择器。
6. 新增 CSS 不允许使用无前缀的通用类名（如 `.header`、`.content`、`.list`）。
7. 禁止用 `!important` 解决层级不清；例外必须有注释、owner 和清理 issue。
8. 禁止内联样式承载长期设计 Token；动态值可用 CSS custom properties。
9. 每个 CSS 文件必须注明是手写、生成还是 vendor；生成文件只能改 generator/source。

## 6. P1：统一页面宽度问题的排查/修复流程

针对曾发现的 `baseBasicManage` 与 `baseReceiptManage` 内嵌宽度不一致，不要只调某个页面的 CSS。每次按以下顺序定位：
1. 确认页面是否在同一 AdminLayout content root 下。
2. 对比页面根节点的 computed width、max-width、min-width、padding、box-sizing。
3. 对比 iframe 宿主宽度、iframe width、内部 body/html min-width。
4. 对比页面根 class 是否命中不同的 legacy/global selectors。
5. 检查 table 的 min-width 是否撑开外层布局。
6. 检查是否有页面专属 CSS 或内联 style 覆盖基座。
7. 先修复公共容器契约，再删除冲突页面规则。
8. 用相同 viewport 截图和 DOM 几何断言回归两个页面，并扫描其他同类页面。

验收不能只看“这两个页面一样宽”，还要验证至少 10 个代表页面：普通列表、宽表格、表单、详情、装修编辑器、财务、库存、订单、基础配置、收据/打印类页面。

## 7. P1：组件复用治理与候选清单

### 第一批高收益复用
- PageHeader / FilterBar / PaginationBar / DataTable。
- FormField / FormSection / FormDrawer。
- StatusTag / MoneyText / DateTimeText。
- UploadField / ImagePicker / FilePicker。
- ShopSelector / RegionSelector / MultilingualField。
- ConfirmDialog / BatchActionBar。
- Loading / Empty / Error 状态。

仓库已有候选组件：`MultilingualField`、`RegionSettingFields`、`ProductPicker`、`ProductFormDrawer`、`GroupCardHeader`、`ListPage`、`FormDrawer`。下一阶段需要做 usage inventory，确定哪些页面仍有重复实现，先抽取高重复且稳定的组件。

### 复用判断标准
满足至少两个条件再抽取：
- 3 个或以上页面重复同一结构；
- 同一业务概念具有统一行为/验证/权限；
- 修改必须同步多个页面；
- 存在视觉/交互漂移；
- 已有可稳定定义的 props contract。

不要为了“复用率”抽取一次性、强业务耦合组件。复用组件必须提供明确 props、受控/非受控语义、loading/error 状态、可访问性和测试。

## 8. PC / POS / H5 的治理边界

### PC Next
`app/layout.tsx` 当前导入多份全局 SCSS（globals、search、member、core、shop、join、chat、auth、catalog 等）。其中多个大文件带有历史 Vue 样式迁移内容。建议：
- 区分真正全局 Token/reset 与页面样式；
- 页面样式由 route segment / component 按需引入；
- 将旧 Vue 样式逐个迁移为 CSS Modules 或明确 namespace；
- 避免全站 layout 每次首屏都加载所有业务页 CSS；
- 生成样式保留 generator、源文件和校验，不直接编辑产物。

### POS
`legacy/00-index.css` 是压缩 legacy 资产。必须先建立 class 使用清单、构建引用、路由覆盖截图和生成来源，再逐步将 POS 关键页面迁移到局部样式。不能直接删除，否则可能造成收银台页面整体退化。

### H5
H5 有大量页面级 SCSS，应建立统一 Token 和基础组件，但必须尊重 Taro/小程序/H5 的平台差异。共享逻辑与视觉 token 可以共享，DOM/平台组件不应强行共用。

## 9. 页面治理实施 PR 顺序

1. `PR-ui-01`：Admin 页面布局契约与 AdminPage 基座（先做 5 个代表页面）。
2. `PR-ui-02`：Admin Token / spacing / width / z-index 规范。
3. `PR-ui-03`：PageHeader / FilterBar / PaginationBar / DataTable。
4. `PR-ui-04`：FormSection / FormField / Drawer / validation UX。
5. `PR-ui-05`：StatusTag / MoneyText / DateTimeText / Empty / Error / Loading。
6. `PR-ui-06`：baseBasicManage / baseReceiptManage 与所有 iframe/embed 页面宽度统一。
7. `PR-ui-07`：Admin 全部页面 CSS 冲突扫描和迁移矩阵。
8. `PR-ui-08`：PC 全局 SCSS 拆分与 route-level CSS 加载。
9. `PR-ui-09`：POS legacy CSS 来源核验与渐进替换。
10. `PR-ui-10`：H5 Token 与高频表单/列表组件统一。

## 10. 页面迁移验收矩阵

每个迁移页面必须验证：
- viewport：1280×720、1440×900、1920×1080；窄屏按业务支持范围测试。
- 内容宽度、左右边距、标题/筛选/表格左边缘对齐。
- 页面无横向整体溢出；表格仅在自身容器横向滚动。
- 筛选器折行、按钮挤压、长文本、空数据、加载、错误、权限不足。
- Modal/Drawer/Dropdown z-index 和滚动锁。
- 键盘焦点、label 关联、可访问名称。
- 中英文长文案和多语言布局。
- 主题色切换与深浅色（若业务支持）。
- 关键操作、表单验证、分页/筛选行为不变。
- Playwright 截图差异与 DOM 几何断言通过。

## 11. 审计边界

本报告使用仓库 tree 统计样式文件和大小，并检查 Admin Layout、ListPage、FormDrawer、Admin styles、PC root layout 与主要 SCSS、POS legacy CSS。尚未在浏览器对所有页面逐一测量 computed styles，也未完成所有页面组件重复率 AST 扫描。因此本报告提供了可执行治理框架和高置信度资产热点；具体页面宽度差异仍需在 UI 实现 PR 中用浏览器数据逐页确认。