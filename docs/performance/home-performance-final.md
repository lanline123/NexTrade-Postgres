# PC 商城首页性能架构优化 · 最终报告（阶段三–六）

> 对象：`lanline123/NexTrade-Postgres` 的 `pc-semi` 首页链路。
> 前置：阶段一审计 `docs/performance/home-performance-audit.md`（基线提交 `0b08b6cb`）、
> 阶段二服务端数据架构（提交 `097107c0`，含 `docs/performance/rendering-strategy-decision.md`）。
> 本报告覆盖阶段三（模块加载架构）、阶段四（资源加载）、阶段五（架构整理）、阶段六（部署与验证）。
> 已部署上线：2026-12-10，构建 BUILD_ID `i1SFA7pc8Y7LIlNoab2D4`（main `4e003d15`），
> 回滚点 `/www/backup/pc_pre_perf6`（上一构建 `1TVuebyAyo5bOq1PBIHI-`）。

## 一、逐阶段改动与审计条目对应

### 阶段三 · 模块加载架构（HP-03；提交 e0974c5e + 向前修复 5d9f135f / bf76d932 / 346a8947）

- 288,310 B 的 `'use client'` 单文件 `src/decorate/components/modules.tsx` 机械拆分（逐组件原文搬运、零改写）：
  共享工具/小组件/取数 hook 进 `components/modules/shared.tsx`，33 个模块组件各拆为
  `components/modules/<组件>.tsx` 独立文件。
- 新建唯一注册表 `src/decorate/components/registry.tsx`：类型 → 组件文件 → 加载策略一处登记，
  组件经 `next/dynamic` 按类型异步加载、Map 缓存复用同一组件定义（与原版
  defineAsyncComponent + Map 缓存同构，审计 O-2 补齐）。
- 加载优先级与阶段二预取分层同一口径：渲染器新增 `criticalCount` 入参，首页 page.tsx 按
  server-prefetch 的 isCritical 同源判定传入（通栏批全部关键、容器内批首个可见模块关键）；
  其他调用方（装修预览 DecoratePreview、店铺首页 ShopHomepageClient）不传 = 全部关键，保持原行为。
  关键模块直接渲染（SSR 完整输出、chunk 随 SSR 预加载）；非关键模块套 Suspense + 按类型
  估算高度的占位 fallback（占位只出现在客户端导航/hydration 的 chunk 加载间隙；占位高度
  在阶段五补正：contract 模块按适配器组件名查表、空白模块按配置 blankHeight 给值）。
- 逐模块 `ModuleErrorBoundary`：单模块渲染/加载抛错只降级该模块为空块（审计 O-6 补齐）；
  未知类型仍走 contract 适配器 → Fallback 降级。kebab 20 类型 + contract 16 个 camelCase
  类型的渲染路径全保留；模块数据仍走页面层预取注水 + 既有客户端取数，模块内部不新增请求。
- 向前修复三笔（均在阶段三内闭环、未带病进下一阶段）：① next/dynamic 的 options 必须是
  对象字面量，占位改由渲染器 Suspense 实现；② 注册表值类型恢复拆分前的函数组件签名，
  兼容既有消费方；③ LEGACY_BRAND_REDS 随 themeAwareColor 一并迁入 shared。
- 验收（build-pc run 48504291725 产物核对）：首页初始 JS（app-build-manifest `/page` 口径，
  与基线同法）由 1,599,782 B 原始 / 约 463.6 KB gzip 降至 **1,434,463 B / 400,413 B gzip
  （−10.3% / −13.6%）**；原 210,232 B 的装修单体 chunk（3636）已不在初始集合中。

### 阶段四 · 资源加载（HP-02 / HP-04；提交 adb6123a）

- HP-04 图片：HomeHero 轮播首帧改 eager + `fetchPriority="high"`、其余帧 lazy + `"low"`；
  ContractBanner 主图改 eager + high。Banner2/GroupBanner 的 eager 是轮播就绪门控所需，未动。
  线上 SSR HTML 实测含 `fetchPriority="high"` ×2、`"low"` ×3，浏览器 DOM 中
  `img[fetchpriority="high"]` 命中 1（首屏通栏首图）。
- HP-02 CSS 按路由拆分：根布局 21 个专属样式 import 与 globals.scss 内 3 个 @import 移出全局，
  改由对应路由段 layout 引入（member 九件→member 段；shop-page→shop/shopcategory；
  join-page→join/joining；exchange-page→exchange；chat-page→chat；auth 三件→login/register/oauth；
  search-variants/search-page/catalog-page→search/category/list 组合；article 两件→article/help；
  cart-modern→cart；product-detail-styles→item/product；auction→auction）。
  拆前逐文件核过选择器归属；段内顺序与原根布局一致，段 CSS 位于根布局 CSS 之后，
  cart-modern 晚于 modern.scss、product-detail-styles 居尾两条硬约束仍成立。
  保留全局：semi.css、pc-global-utils、globals 本体及其 header/modules/decorate/pages-source/
  modern @import（头部与装修为首页刚需；pages-source 跨域，见未解决项）、core-pages.scss（跨域，见未解决项）。
- 验收（build-pc run 48505077134 产物核对）：首页 CSS（/layout ∪ /page 口径）由基线
  2,014,633 B 原始 / 约 270 KB gzip（14 文件）降至 **1,579,363 B / 205,998 B gzip（9 文件），
  −21.6% / −23.7%**；各专属样式的标志选择器在对应段 layout 的 CSS chunk 中逐一命中
  （member/cart/item/product/auction/shop/search/login/oauth/category/chat/join/exchange/article 全过）。
- 字体复查：网站字体为后台配置的 unicode-range 切片 CSS 按语言注入，浏览器按用字分片下载；
  iconfont-pc 为单份外部样式表。未发现字体本体阻塞/全量预加载问题，本批未改。

### 阶段五 · 架构整理（提交 4e003d15）

- 占位高度查表口径修正（见阶段三条目）；阶段三 CHANGELOG 中占位实现一句与最终代码不符，已订正。
- 单一口径核查：模块类型 → 组件的唯一登记点为 registry.tsx；拆分前的两张静态表已收敛为
  注册表兼容导出，无第二套类型表。渲染器 FULL_WIDTH_TYPES 为版式分类、非加载口径，保留。
- 明确不做并登记：core-pages.scss 与 pages-source.scss 的按域切分（理由见未解决项）。

### 阶段六 · 部署与验证（本节）

- 部署：build-pc run 48505630309 产物（BUILD_ID `i1SFA7pc8Y7LIlNoab2D4`）。
  上线前在服务器隔离目录按生产布局冒烟（产物包 + 线上真实 package.json + 软链线上
  node_modules，`next start` 于 127.0.0.1:3111）：首页 / 登录页均 200，产物三件套
  （.next/package.json〔commonjs〕/export-marker.json/images-manifest.json）齐备、无 .next/cache，
  sha256 与 CI 校验文件一致。换包后服务 active、本机与 HTTPS 首页/登录均 200、
  线上 HTML 命中新 BUILD_ID 与 pc-server-timing。回滚点 `/www/backup/pc_pre_perf6`。
- `PC_REVALIDATE_SECRET` 已配置：以 systemd drop-in
  `/etc/systemd/system/nextrade-pc.service.d/perf-secret.conf`（0600）注入，值在服务器
  本地生成、未入仓未回显；验证：无密钥调用 `/api/revalidate` 返回 401、带密钥返回 200
  （revalidateTag 已实际执行）。注：首轮部署脚本的 xtrace 曾把第一版密钥值写进服务器
  部署日志，该值已即时轮换作废、日志已擦洗，现行值为轮换后的第二版（仅存于服务器 drop-in）。

## 二、前后指标对比（同方法复测）

方法与阶段一基线同法：chrome-headless-shell 160.0.8195.19 + puppeteer-core，
本机 VM 经出口代理访问 `https://battery.recy.cc/`，视口 1440×900，
LAN / Slow 4G（1.6 Mbps↓ / 750 Kbps↑ / RTT 150 ms / CPU 4×）两档，
冷 n=3、热 n=2 取中位数，导航后留 3.5 s 采集。
注意：本次测量链路多一跳本机转发代理，且与基线时段不同，绝对值含环境噪声，
以下逐项如实并列，不做粉饰。

| 指标 | 基线（阶段一） | 复测（阶段六） | 读法 |
|---|---|---|---|
| 首页初始 JS（产物口径） | 1,599,782 B / 约 463.6 KB gzip | 1,434,579 B / 400,479 B gzip | **−10.3% / −13.6%**（口径稳定可比） |
| 首页 CSS（产物口径） | 2,014,633 B / 约 270 KB gzip，14 文件 | 1,579,363 B / 205,998 B gzip，9 文件 | **−21.6% / −23.7%**（口径稳定可比） |
| 浏览器 JS 传输（冷） | 487 KB | 478 KB | 小幅下降（动态 chunk 按需计入，请求数上升抵消） |
| 浏览器 CSS 传输（冷） | 432 KB | 366 KB | **−15%**，与产物口径互证 |
| 总传输（Slow 4G 冷） | ≈2.61 MB | ≈2.26 MB | **−13%** |
| 请求数（Slow 4G 冷） | ≈173 | ≈202 | 上升：模块 chunk 按类型拆分后逐个请求（HTTP/2 多路复用下可接受，但属预期内的代价） |
| TTFB（浏览器，LAN 冷） | 426 ms（注：基线时服务端缓存已热） | 1,301 ms | 不可直接比：基线浏览器 TTFB 为热缓存状态；curl 冷采样基线 1,012–1,562 ms vs 复测 1,015–1,468 ms，同量级 |
| FCP / LCP（LAN 冷） | 1,376 / 1,376 ms | 2,592 / 2,592 ms | 本次环境噪声大（代理多一跳 + 时段不同），未能复现基线环境，**不宣称改善、不宣称退化**，见未解决项 |
| FCP / LCP（Slow 4G 冷） | 4,644 / 5,112 ms | 4,960 / 5,348 ms | 同上，噪声量级覆盖差异 |
| CLS（冷，LAN / Slow 4G） | 0.007 / 0.008 | 0.009 / 0.007 | **保持良好**（≤0.1 目标内） |
| CLS（热） | 0.007 | 中位数偏高（LAN 0.28 / Slow 4G 0.08，n=2 中位数取大者） | 见未解决项的间歇性回流条目 |
| 服务端分段（pc-server-timing） | 无埋点 | decorate ≈6.7 ms、prefetch ≈1.8–5 ms（多次采样） | 阶段二埋点生效；layout 段未出现在首页内联输出中（见未解决项） |
| INP | 未测 | 未测 | 仍需脚本化交互测量，未补 |

## 三、功能回归结果

- 首页正式模式：200，13 个装修模块全部渲染有高度、无空块、无错误降级块、无残留占位块
  （浏览器 DOM 实测）；SSR HTML 含 decorate-renderer 与 pc-server-timing。
- 装修预览模式：`/?previewId=1` 返回 200 且含预览横幅（home-preview-banner）。
- 多语言：默认 zh-CN（`<html lang="zh-CN">`）、Cookie locale=en-US 时 `<html lang="en-US">`，均 200。
- 主要页面：/search、/cart、/shop 200；/member 307（未登录守卫跳转，预期）；/item/1 308（商品路径跳转，预期）；
  /login 200。CSS 拆分后各段样式标志选择器在产物中逐段命中（阶段四验收）。
- 单模块失败不白屏：ErrorBoundary 为代码路径实现（逐模块包裹，部署产物含 dec-module-error 降级类）；
  线上未构造真实模块故障注入，此条为代码路径验证而非故障演练，如实标注。
- 未知模块降级：沿用 Fallback 组件（注册表外类型 → contract 适配 → Fallback），代码路径未变。

## 四、未解决项与后续建议

1. **发布侧 revalidate 调用未接线**：pc-semi 侧入口与生产密钥均已就绪并验证（401/200），
   但后台装修发布动作 / 后端发布回调尚未调用该入口，「发布后秒级生效」仍差最后一公里；
   TTL 维持 60 s 的决策（决策记录决策六）因此继续有效，接线后再评估延长至 300 s。
2. **HP-08 双语言 canary 未做**：非默认语言装修维持 no-store 的口径不变（决策五）；
   本次仅验证了双语页面可正常渲染，未做「交替请求验证 Data Cache 隔离」的专项 canary。
3. **热访问 CLS 间歇性回流**：复测中个别次访问在加载后约 7 s 出现装修模块高度塌缩型
   layout-shift（shift 源为 `.decorate-renderer__module`，3 次探针中 1 次出现、量级 ≈0.11；
   最终 DOM 无空模块）。成因指向客户端取数型模块在数据到达后重渲染的高度变化
   （阶段二非关键模块首访走客户端取数，与此同源），是否为本次改造新引入未能定论
   （基线热缓存 CLS 0.007 的样本量同样很小）。建议立项：给客户端取数模块补齐与
   SSR 一致的骨架高度，或扩大 CLS 采样（n≥10、含真实交互）后再定性。
4. **layout 分段计时未进首页内联输出**：pc-server-timing 内联 JSON 只见 decorate / prefetch
   两段，layout 段未出现（疑为布局与页面分属不同请求级收集器实例）。不影响已埋点两段的
   对比价值，修法是把收集器改为跨 layout/page 共享的请求级存储，建议随下一批小修处理。
5. **core-pages.scss（209 KB）与 pages-source.scss（94 KB）未拆**：两者选择器跨多域
   （订单/支付/会员、商品详情/会员退货），是首页剩余 1.58 MB CSS 的大头；
   建议按域切分专项处理（先做选择器归属全量盘点，再分批迁移，每批做对应页面视觉回归）。
6. **LCP/FCP 未能给出可信的前后结论**：本次测量环境（多一跳本机转发代理、时段不同）
   噪声覆盖了指标差异。建议在与基线一致的网络路径下（或以 RUM/真实用户数据）复测，
   尤其验证 HP-04 首图优先级对 Slow 4G LCP 的实际收益（产物与 HTML 层面的机制已确认生效）。
7. **INP 仍缺测**：需带交互脚本的测量（点击/筛选/轮播切换），建议与第 3 项的扩大采样一并做。
8. 请求数上升（173→202）主要来自模块 chunk 拆分；如后续发现小文件请求成为瓶颈，
   可评估按「模块组」合并少数高频小 chunk，但不要回到单体打包。

## 五、提交与 CI 证据索引

| 阶段 | 提交 | build-pc run | 结论 |
|---|---|---|---|
| 三 | e0974c5e（+修复 5d9f135f、bf76d932、346a8947） | 48504291725（head 346a8947） | success |
| 四 | adb6123a | 48505077134 | success |
| 五 | 4e003d15 | 48505630309 | success（即部署构建） |
| 六 | 本报告批次 | — | 部署 BUILD_ID i1SFA7pc8Y7LIlNoab2D4，回滚点 /www/backup/pc_pre_perf6 |
