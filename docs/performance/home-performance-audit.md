# PC 商城首页性能架构审计报告（阶段一 · 现状基线）

> 审计对象：`lanline123/NexTrade-Postgres` 仓库 `pc-semi`（Next.js 14 + React 18）首页链路。
> 基线提交：`0b08b6cb14b0324f48c42b7fac87a155a7c119dc`（2026-12-10，当前 main HEAD）。
> 线上对应构建：build-pc run `48357920415`（head `12e1b568`，BUILD_ID `ZtmRetItAuyk6cW5snY_Q`）——线上首页 HTML 引用的 chunk 哈希与该产物逐一相同，**线上跑的正是这份产物**，故资源基线以该产物为准。
> 本阶段只审计、不改业务代码。所有结论均附代码/产物/实测证据；待验证事项不作缺陷认定。

## 取证边界（先说清）

- **原版源码 `java-b2b2c-overseas/view/pc` 本机、GitHub 账号与生产服务器上均无源码副本**（已逐一查：本机工作区无 `view/pc` 目录；`lanline123` 名下无该仓库；服务器 `/www/wwwroot/tigshop-b2b2c/` 只有 jar、SQL 与构建分发包）。原版机制的证据来自两处，报告中逐项标注：
- **（原版构建产物）** 服务器原版分发包 `public/pc/_nuxt/`（354 个 JS chunk）：压缩代码中的字符串字面量、prop 名与函数体可直接读出机制，是本报告原版侧的一手证据。
- **（仓内注释转述）** 我方 `modules.tsx`、`page.tsx` 文件头注释逐字引用了原版源码路径与行为（移植时读过原版源码的一手转述），与构建产物互证后采用。
- 性能实测的网络路径为「本机 VM → 出口代理 → 公网 → 生产服务器」，非用户真实网络；实测章节已写明方法与局限，数字只用于本项目前后对比，不作对外口径。

---

## 一、原版对照：机制逐项与承接状态

原版 `DecorateRenderer` 在构建产物中是独立 chunk（`Dgk6ewbO.js`，98,564 B），其函数体可读出：props 为 `{modules, criticalModuleCount}`；setup 内 `new Map` 做异步组件定义缓存；两张注册表（一张 kebab 类型映射、一张契约映射）+ 两个 resolver；chunk 内含 8 处动态 `import()`。`homeStyleVersion` 与新旧判定函数也在同一 chunk。

| # | 原版机制 | 证据 | 我方现状 | 判定 |
|---|---|---|---|---|
| O-1 | **关键模块优先**：首页传入 `criticalModuleCount=4`，渲染器按关键数区分关键/普通模块 | （原版构建产物）`props:{modules:{},criticalModuleCount:{}}`，`Math.max(0, criticalModuleCount?? 0)` | `app/page.tsx` 与 `DecorateRenderer`（modules.tsx:6034）无任何关键模块概念：全部模块同等 SSR、同等预取、同等 hydration | **丢失** |
| O-2 | **模块异步加载 + 组件定义 Map 缓存**：`defineAsyncComponent` 按需加载，渲染器自身是独立小 chunk，模块按类型拆分在 354 个 chunk 中 | （原版构建产物）`new Map`、8 处 `import()`、chunk 拆分形态 | 全部模块写在一个 288,310 B 的 `'use client'` 单文件 `src/decorate/components/modules.tsx`，静态 import、零 `next/dynamic`；构建后形成单个 210,232 B 的 chunk（3636）整包进入首页初始 JS | **丢失** |
| O-3 | **首页数据服务端获取**：`useAsyncData` 取装修数据写入 home store 后渲染 | （仓内注释转述 + 方案 §2.1C） | `getHomeDecorate` 在服务端获取并 SSR（page.tsx:110）；另有原版没有的服务端预取注水（server-prefetch） | **承接并扩展** |
| O-4 | **数据与渲染解耦**：home store 管理模块数据与加载状态 | （方案 §2.1D） | 无 store 层：page.tsx 一个组件同时承担取数、预取调度、新旧分流、布局分区与渲染组织；渲染器是纯同步 map | **部分丢失**（职责集中） |
| O-5 | **新旧首页分流 `isNewHome`**：`homeStyleVersion` 优先，缺失时按模块 type 是否含 `-` 兜底 | （原版构建产物）函数体逐字：`s==="new"→true；s==="old"→false；否则 h.some(type includes "-")` | 见第三节专节 | **走样** |
| O-6 | **模块级失败降级**：异步组件有独立加载/失败态 | （原版构建产物）异步组件形态 + 方案 §2.1B | 预取层失败隔离合格（单模块失败回落客户端取数）；但渲染层 `DecorateRenderer` 内**无逐模块 ErrorBoundary**，任一模块渲染抛错可冒泡整页 | **部分丢失** |

### 原版能力丢失清单（汇总）

1. 关键模块优先加载机制（O-1）——首屏与非首屏模块无差别。
2. 模块组件异步加载与按类型拆分（O-2）——全部模块 JS 恒进首页初始包。
3. 页面级数据/状态层（O-4）——职责集中在 page.tsx 与 modules.tsx 两个大文件。
4. 渲染层逐模块错误隔离（O-6）。

---

## 二、方案 §四 五条线索逐条审计

### 4.1 `export const dynamic = 'force-dynamic'`（app/page.tsx:14）

**结论：坐实「不能直接删除」，同时坐实「它不是唯一的动态来源」——真正的动态根源在根布局的按请求个性化。**

证据：

- 首页自身确有动态需求：`searchParams.previewId`（page.tsx:104-106）支持装修预览，读 searchParams 的页面在 Next 14 本就按请求渲染。
- 更根本的是根布局 `app/layout.tsx` 对**每个请求**做个性化注入：读 `currentCurrencyData` cookie 定 SSR 货币（layout.tsx:206-218）、按访客 IP + `userProvinceId` cookie 算地区种子 `getRegionSeed`（layout.tsx:222）、读 `x-locale`/`x-forwarded-for` 请求头。只要这套布局级个性化在 SSR 关键路径上，首页（及全站）就不可能静态化，删掉 `force-dynamic` 也不会变成静态页。
- 该标记的实际副作用是把本路由 fetch 默认改为 no-store；仓内关键 fetch 都显式写了缓存选项（见 4.5），故其对数据缓存的影响有限。
- 正式/预览分策略：预览模式（带 previewId）天然动态；正式模式要缓存化，前置条件是把布局级个性化移出 SSR 关键路径——这是阶段二要做的架构决策，不是改一行标记。

**修改方案（阶段二）**：先决策布局个性化的承载方式（客户端注入 / 边缘分流 / 保持动态但优化链路），再谈渲染策略；在此之前保留 `force-dynamic`。
**验收方式**：正式模式与预览模式分别验证 HTML 缓存命中、预览数据不污染正式缓存、个性化字段（货币/地区/语言）不串访客。

### 4.2 根布局服务端初始化链（app/layout.tsx）

**依赖图（代码实证）**：

```
generateMetadata: Promise.all[getHeaderBootstrap, getOpsCodeSettings]
generateViewport: loadTheme()
RootLayout:
Promise.all[getHeaderBootstrap, loadTheme, getOpsCodeSettings] ← 第一批（三者无依赖，并发正确）
→ cookies()/headers() 解析
→ await getRegionSeed(ip, cookieProvinceId) ← 串行尾巴 A
→ await loadServerLocale(serverLang) ← 串行尾巴 B
```

- 第一批并发正确，且三处入口（metadata/viewport/layout）重复调用同一批函数——靠 fetch 请求备忘 + Data Cache 去重（见 4.3），不产生重复网络请求。
- **尾巴 A 可并发未并发**：`getRegionSeed` 只依赖 headers/cookies，与第一批无数据依赖，却排在其后串行等待。其内部又是串行链：省份列表（revalidate 300）→ IP 定位（`cache:'no-store'`，**每请求必走后端**，3s 超时）→ 地区路径（revalidate 300）。无 `userProvinceId` cookie 的访客，每次页面请求都要在布局关键路径上等一次不可缓存的 IP 定位往返。
- **尾巴 B 可并发未并发**：`loadServerLocale(serverLang)` 只依赖语言判定，同样被串行排在最后；且对 zh-CN/en-US（翻译已内置于构建产物，见 `src/i18n/server.ts:22-31`）也无条件发一次请求（fetch 本身 revalidate 300，稳态下是缓存命中，代价主要是关键路径上的一次 await 顺序）。
- 阻塞首屏的构成：HTML TTFB = 第一批（缓存命中时快）+ 尾巴 A（IP 定位不可缓存，最坏 3s 超时）+ 尾巴 B + 页面自身链路（4.4）。

**修改方案（阶段二）**：尾巴 A、B 与第一批改为同批并发启动（仅保留真正的依赖顺序）；IP 定位评估移出布局关键路径或加进程级短缓存（同一 IP 短时复用）。
**验收方式**：改造前后同条件测 TTFB 中位数；构造后端慢响应/超时场景验证不拖垮整页。

### 4.3 PcHeaderWithData 与 getHeaderBootstrap 重复请求

**结论：证伪（网络层不重复）。**

证据：`PcHeaderWithData.tsx:17` 确实在页面层又调了一次 `getHeaderBootstrap()`，布局层 `generateMetadata` 与 `RootLayout` 也各调一次；但 `getHeaderBootstrap` 内部是 7 个固定 URL 的 GET fetch、统一 `next: { revalidate: 300}`（api.ts:57-86）。同一请求渲染内，Next 对相同 URL+选项的 fetch 做请求备忘；跨请求有 300s Data Cache。故稳态下每个子接口每 300s 至多回源一次，三处调用只是函数级重执行（组装/解析），不产生额外后端请求。**不需要为此引入共享状态**；仅登记为 P3 观察项：若将来某个子 fetch 改了缓存选项导致备忘失效，此结论需复核。

### 4.4 首页模块预取（src/decorate/server-prefetch.ts）

逐项结论：

| 审计点 | 结论 | 证据 |
|---|---|---|
| 非首屏模块阻塞首屏 | **坐实** | page.tsx:137 `await prefetchDecorateModules(moduleList)` 在返回 JSX 前等待**全部**模块预取完成，无首屏/非首屏之分 |
| 无差别全量预取 | **坐实** | server-prefetch.ts 末尾：对每个可见模块 `Promise.all` 并行预取，含页面底部模块；每个 fetch `cache:'no-store'`（文件头注释明示不做跨请求缓存），即**每次首页请求都全额重付这笔预取成本** |
| 无限制并发 | **坐实** | 模块间 `Promise.all` 全并发；单模块内推荐模块又是串行（见下），整体无并发上限、无优先级 |
| 不必要的串行链 | **坐实（局部）** | `prefetchRecommend` 智能模式按 cohort → hot → 普通三条流**串行**拉取（每条 3s 超时，单模块最坏约 9s），而它 await 在整页关键路径上 |
| 请求重复 | **基本证伪** | 预取与客户端 hook 共用 `prefetch-shared.ts` 的参数构建器，客户端首屏消费 `__initialData`，设计上不重复；登录个性化模块挂载后刷新是既定口径（文件头注释明示），不算缺陷 |
| 失败拖垮整页 | **证伪** | 每模块 try/catch、fetch 失败返回 null → 不挂 `__initialData` → 客户端回落原取数路径（server-prefetch.ts 文件头与实现一致） |
| 缓存配置 | **坐实问题** | 预取 fetch 一律 no-store + 3s 超时：匿名口径数据（商品列表/优惠券/秒杀等公共数据）本可按查询参数做短时跨请求缓存，现完全没有 |

正面结论也要记：这套注水机制是当前首页 CLS 实测良好（0.007，见第五节）的主要原因——模块首屏即有数据、无「先壳后卡片」的高度塌陷。阶段三动它时必须保住这个收益。

**修改方案（阶段二/三）**：预取分层——只有首屏关键模块的预取可以阻塞 SSR，其余改为非阻塞注水或客户端按需；给匿名预取结果加按查询参数的短时跨请求缓存；给并发设上限；推荐模块三条流改并发或只预取首条流。
**验收方式**：TTFB 与 LCP 前后对比；后端请求日志核对单次首页访问的预取请求数与总耗时；CLS 不退化。

### 4.5 首页接口缓存逐项核（src/lib/api.ts）

| 接口 | 配置 | 生效与粒度判定 |
|---|---|---|
| `getHomeDecorate`（api.ts:40-51） | 正式+默认语言：`next.revalidate 60`；带 previewId 或非默认语言头：`no-store` | **生效**。缓存内容为匿名装修数据（无个人字段），跨访客共享安全；预览绕缓存正确；非默认语言一律不缓存是防语言串味的刻意口径（`serverDecorateLocaleCode()` 默认 zh 返回 undefined），代价是非中文首页每次全额回源——粒度偏粗，登记 P2。**无 cache tag、无按需失效通道**：装修发布后靠 60s TTL 自然过期 |
| `getHeaderBootstrap`（api.ts:57-101） | 7 个子 fetch 均 `revalidate 300`，3s 超时，单项失败降级 null | **生效**。全部为公共配置（base/语言/货币/价格显示/购买样式/字体/系统模式），无用户数据误共享 |
| 省份/国家/地区路径（api.ts:119-141） | `revalidate 300` | **生效**，公共数据 |
| IP 定位 `getLocationByIp`（api.ts:161-164） | `no-store` | 配置正确（按访客），问题在它位于布局关键路径（见 4.2），不在缓存本身 |
| `loadServerLocale`（i18n/server.ts:53-70） | `revalidate 300` | **生效**；问题是无条件调用+串行位置（见 4.2） |
| 主题 `getThemeSettings` / 运营代码 `getOpsCodeSettings` | `revalidate 300`；主题另有进程内 60s 备忘（theme-server.ts） | **生效** |

未发现「错误的 no-store 把本该缓存的公共数据打回每请求回源」的大面积误用；no-store 集中在用户态接口（api.ts 其余函数）与预取（4.4），前者正确、后者已单列。

---

## 三、isNewHome 兼容性专节

原版判定（构建产物逐字）：`homeStyleVersion === 'new'` → 新版；`=== 'old'` → 旧版；**字段缺失时**才看模块 type 是否含 `-`。

我方实现（page.tsx:119-128）：读出 `declaredStyle = data?.pageModule?.homeStyleVersion` 后**再未使用（死变量）**；实际分流只看模块形态：含 kebab 或含 camelCase 模块 → 走 `DecorateRenderer`（新版注册表 + contract 适配器渲染），两者皆无或接口失败/模块为空 → 回退静态 `LegacyHome`。

兼容性结论：

1. **数据协议兼容**：新版 kebab 模块与旧版 16 个 camelCase 类型都有渲染路径（contract.ts 适配器齐全），现行生产装修数据两种形态都能正常渲染，这一点已被现网运行证实。
2. **口径走样（P2）**：`homeStyleVersion` 被显式设置且与模块形态矛盾时，原版以版本字段为准，我方以形态为准，结果可能不同。当前数据下未触发，属潜伏差异。
3. **旧版分支实现不等价**：原版 old 分支是 index.vue 里一整套专用组件链；我方用适配器把旧数据映射到新版组件渲染（注释自述为结构等价），视觉以适配器还原度为准，非同一代码路径。
4. **兜底不等价**：原版在数据异常时仍走旧链渲染；我方回退到与店铺装修数据无关的静态营销页 `LegacyHome`（硬编码文案与商品列表）。

**修改方案（阶段二顺带）**：让分流真正消费 `homeStyleVersion`（版本优先、形态兜底，与原版逐字对齐），死变量随之消除；LegacyHome 的定位降级为「接口失败兜底」并在报告中与旧链兜底明确区分。
**验收方式**：构造 version=new/old/缺失 × kebab/camel/混合/空模块的组合用例，逐一对齐原版判定表。

---

## 四、资源基线（build-pc 产物，head `12e1b568`，即现网构建）

### 4.1 首页初始 JavaScript

| 项 | 数值 |
|---|---|
| 首页初始 JS 文件数 | 14（app-build-manifest `/page` 清单，另加 polyfills 112,594 B） |
| 初始 JS 总量 | **1,599,782 B 原始 / 约 463.6 KB gzip**（不含 polyfills） |
| 其中根布局层（全站每页都付） | 1,349,686 B 原始 / 378.1 KB gzip |
| 最大 chunk | `8990`（Semi UI 等）：642,088 B / gzip 172.1 KB——**在布局层，全站每页加载** |
| 装修模块 chunk | `3636`：210,232 B / gzip 76.1 KB——modules.tsx 全部模块的单体打包（首页专属） |
| 其余大 chunk | `2685` 273,728 B（布局层）、`fd9d1056` 172,834 B、`2117` 123,886 B |

浏览器实测口径（第五节）首页 JS 实际传输 487,059 B（gzip 后含 polyfills 等），与产物口径互相印证。

### 4.2 首页 CSS

- 根布局 `app/layout.tsx` 直接 import **24 个样式文件**，且 `globals.scss`（223,171 B 源码）尾部再 `@import` 8 个大文件（header-source 52.5 KB、modules-source 109.0 KB、decorate-source 211.4 KB、pages-source 96.7 KB、modern、cart-modern、product-detail-styles 46.9 KB、auction）。`app/` 下 scss 源码总量 **1,529,480 B**。
- 方案点名的 9 个文件逐一核实：`member-pages.scss`（98.2 KB）、`member-order.scss`（29.5 KB）、`member-home.scss`（9.0 KB）、`core-pages.scss`（209.5 KB）、`shop-page.scss`（61.6 KB）、`join-page.scss`（72.0 KB）、`exchange-page.scss`（20.5 KB）、`chat-page.scss`（38.4 KB）、`catalog-page.scss`（7.3 KB）——**全部在根布局全局引入**，会员/店铺/入驻/聊天等与首页无关的样式一并进首页。
- 构建产物口径：首页实际加载 **14 个 CSS 文件、原始 2,014,633 B / gzip 约 270 KB**，全部在 `<head>` 渲染阻塞。最大单文件 658,139 B（Semi 样式）与 577,917 B（globals 编译结果）。

### 4.3 图片加载口径

- `modules.tsx` 全文 52 处 `<img>`：`loading="lazy"` 37 处、`loading="eager"` 2 处、**`fetchPriority`/`priority` 0 处**，未使用 `next/image`（全为原生 img，无优化管线、无尺寸占位属性体系）。
- **首屏 LCP 候选被懒加载（坐实）**：营销通栏主 Banner 图 `dec-pc-home-hero__banner-img`（modules.tsx:2055）为 `loading="lazy"`；契约 Banner 主图（:5242）同为 lazy。仅 Banner2（:3297）与 GroupBanner（:3588）的轮播图用 eager（且是为轮播门控逻辑，非首屏优先级设计）。
- 线上 HTML 实证：SSR 输出 96 个 `<img>`，其中 lazy 93 个、eager 0 个、带 fetchpriority 0 个；轮播后续帧图片与首帧同等 lazy。
- 轮播口径：所有帧图片同等对待，无「首帧优先、后续按需」的区分（方案 §四资源层点名项，坐实）。

### 4.4 HTML 体积

首页 HTML 原始 **597,746 B**（gzip 传输约 130 KB）。构成含：内联的 header bootstrap JSON script、全量模块的 RSC flight 数据与 `__initialData` 注水数据。体积本身是 SSR 注水策略的直接成本，阶段二/三优化预取与渲染时需一并盯住。

---

## 五、性能基线（实测）

### 方法（可复现）

- 工具：chrome-headless-shell 160.0.8195.19 + puppeteer-core 脚本（PerformanceObserver 采集 paint / largest-contentful-paint / layout-shift；Network 域统计请求与传输量）。
- 环境：本机 VM 经出口代理访问公网生产站 `https://battery.recy.cc/`（与真实用户网络不同，**TTFB/FCP/LCP 绝对值不可直接对标用户侧**，仅作本项目同方法前后对比基线）；视口 1440×900；页面数据为 2026-12-10 上午现网首页（装修含营销通栏 + 商品模块）。
- 两种网络档：**LAN 档**（不节流）；**Slow 4G 档**（CDP 节流：下行 1.6 Mbps / 上行 750 Kbps / RTT 150 ms，CPU 4× 降速）。
- 冷缓存 = 禁用浏览器缓存全新访问（n=3 取中位数）；热缓存 = 同浏览器二次访问（n=2 取中位数）；每次导航后留 3.5s 采集迟到的 LCP/CLS。
- 另以 curl 对首页做 3 次 TTFB 采样作为服务端冷/热参考。

### 结果（中位数）

| 指标 | LAN 冷 | LAN 热 | Slow 4G 冷 | Slow 4G 热 |
|---|---|---|---|---|
| TTFB | 426 ms（注 1） | 420 ms | 436 ms | 404 ms |
| FCP | 1,376 ms | 1,306 ms | 4,644 ms | 1,672 ms |
| LCP | 1,376 ms | 1,306 ms | **5,112 ms** | 2,134 ms |
| CLS | 0.007 | 0.007 | 0.008 | 0.007 |
| DOMContentLoaded | 1,538 ms | 1,463 ms | 5,885 ms | 2,851 ms |
| load | 1,538 ms | 1,463 ms | 11,733 ms | 6,657 ms |
| 资源请求数 | ≈172 | ≈167 | ≈173 | ≈176 |
| 总传输量 | ≈2.61 MB（注 2） | ≈478 KB | ≈2.61 MB | ≈478 KB |
| 其中 JS / CSS 传输 | 487 KB / 432 KB（注 2） | —（缓存命中） | 487 KB / 432 KB | — |

注 1：浏览器测得的 TTFB 是在服务端 Data Cache 已热的状态；curl 在冷缓存状态下 3 次采样为 **1,012 / 1,047 / 1,562 ms**——冷/热差距即 4.2/4.4 所述布局串行链 + 全量预取在缓存失效时付出的服务端成本，是阶段二的首要观测点。
注 2：个别轮次中 Performance API 的 transferSize 出现 0 值漏报（H2 下的已知口径问题）；JS/CSS/总量取完整捕获轮次的数值，多轮捕获到的 JS 487,059 B、CSS 431,868 B 完全一致，可信。

### 方法局限（如实标注）

- **INP 未测**：需要脚本化真实交互（点击/输入）才能测，本阶段未做，阶段六用交互脚本或 Lighthouse 补。
- **LCP 元素未能归因**：headless-shell 下 LCP 条目的 element 为 null，只能记录时间；LAN 档 LCP≈FCP 提示 LCP 内容在首绘即出现，Slow 4G 档 LCP（5.1s）明显晚于 FCP（4.6s），与首屏 Banner 图 lazy 加载的发现方向一致，但不作为定论。
- 服务端渲染耗时无独立埋点，以 TTFB 为代理指标；阶段二应给首页链路加分段计时（布局链 / 装修取数 / 预取三段）。

---

## 六、问题清单（按优先级）

### HP-01 · 全量预取阻塞 SSR 输出
- 描述：首页返回 HTML 前 await 全部可见模块的服务端预取，非首屏模块与首屏同等阻塞；预取无跨请求缓存、无并发上限，推荐模块内部还有串行三流。
- 涉及文件：`app/page.tsx:137`、`src/decorate/server-prefetch.ts`（全文）、`src/decorate/prefetch-shared.ts`。
- 证据：4.4 逐项表；curl 冷缓存 TTFB 1.0–1.6s vs 热缓存 0.42s。
- 影响范围：首页 TTFB 与 LCP；后端在每次首页访问时承受一轮全量预取请求突发。
- 修改方案：阶段二/三——预取按首屏关键性分层（关键阻塞、其余非阻塞或客户端按需），匿名预取结果加短时跨请求缓存，并发设上限，推荐流改并发/减流。
- 验收方式：同方法复测 TTFB/LCP；后端日志核对单次访问的预取请求数与总耗时下降；CLS ≤ 0.1 不退化。

### HP-02 · 全站 CSS 全量进首页
- 描述：根布局全局引入 24 个样式文件 + globals 的 8 个 @import，会员/店铺/入驻/聊天/商品详情等全站样式无条件进首页，构建后 2.01 MB 原始 / 约 270 KB gzip、14 个文件全部渲染阻塞。
- 涉及文件：`app/layout.tsx:2-27`、`app/globals.scss:7005-7018` 及全部 `app/*.scss`。
- 证据：第四节 4.2 的逐文件体量与产物口径。
- 影响范围：首页 FCP/LCP；全站每页同付此成本。
- 修改方案：阶段四——按路由拆分样式归属（会员/店铺等移出根布局到各自路由组），公共基础样式保留；拆分时保住现有级联顺序与覆盖关系，逐页回归。
- 验收方式：首页 CSS 文件数与 gzip 总量下降且首页/会员/店铺等页面视觉回归通过；以构建产物 + 浏览器 Network 双口径核对（不以源码拆分充数）。

### HP-03 · 装修模块单体打包、无异步加载
- 描述：全部装修模块在一个 288 KB 客户端单文件里静态定义，首页初始 JS 中装修 chunk 210 KB 原始且整包加载；无关键模块优先级、无按需加载、无逐模块错误隔离。原版的 criticalModuleCount + defineAsyncComponent + Map 缓存机制未承接。
- 涉及文件：`src/decorate/components/modules.tsx`（含 DecorateRenderer:6034）、`src/decorate/components/contract.ts`。
- 证据：第一节 O-1/O-2/O-6；第四节 4.1 chunk 表。
- 影响范围：首页 JS 体积、hydration 工作量（INP 风险）、单模块故障的爆炸半径。
- 修改方案：阶段三——建统一模块注册表（类型→组件→加载策略），关键模块同步渲染、普通模块 `next/dynamic` 异步、非首屏延迟；逐模块 ErrorBoundary；占位尺寸按模块类型与配置给出，保住现有 CLS 收益。
- 验收方式：首页初始 JS gzip 总量下降；断开任一模块数据/组件时其余模块正常；CLS 不退化；全部现有模块类型逐一展示回归。

### HP-04 · 首屏主图被懒加载且无优先级标记
- 描述：营销通栏与契约 Banner 的首屏主图 `loading="lazy"`，全站模块图无 fetchPriority/priority；轮播各帧同等对待。
- 涉及文件：`src/decorate/components/modules.tsx:2055, 5242`（主图 lazy）、`:3297, 3588`（仅有的 eager）。
- 证据：第四节 4.3；线上 HTML 96 图中 93 lazy、0 fetchpriority。
- 影响范围：LCP（Slow 4G 冷缓存实测 5.1s，远超 2.5s 目标线）。
- 修改方案：阶段四（可提前）——按模块在首屏的实际位置给首帧主图 eager + fetchPriority="high"，其余帧与非首屏图维持 lazy；结合模块配置给主图加显式宽高/比例占位。
- 验收方式：Slow 4G 同方法复测 LCP 改善；Network 中主图请求发起时机提前且不被非首屏图抢占。

### HP-05 · 布局串行尾巴：地区种子与语言包
- 描述：getRegionSeed 与 loadServerLocale 与第一批请求无依赖却串行排队；其中 IP 定位不可缓存且在每次无省份 cookie 的请求关键路径上（3s 超时上限）。
- 涉及文件：`app/layout.tsx:187-230`、`src/lib/api.ts:104-179`、`src/i18n/server.ts:53`。
- 证据：4.2 依赖图。
- 影响范围：全站 TTFB（非仅首页）。
- 修改方案：阶段二——尾巴与第一批同批并发；IP 定位评估进程级短缓存或移出关键路径；loadServerLocale 对内置语言（zh/en）跳过请求。
- 验收方式：TTFB 中位数与 P95 改善；后端日志中单请求布局链请求时序图对比。

### HP-06 · 首页渲染策略的真实约束未显式化
- 描述：`force-dynamic` 本身不是问题，但「为什么动态、哪部分个性化挡住了缓存化」没有形成显式决策，正式/预览未分策略。
- 涉及文件：`app/page.tsx:14`、`app/layout.tsx`（cookie/headers 个性化注入）。
- 证据：4.1。
- 影响范围：后续阶段若盲目动渲染策略会踩预览污染与个性化串访客两个坑。
- 修改方案：阶段二先行决策并记录：布局个性化承载方式与正式模式缓存策略；预览保持动态且与正式缓存隔离。
- 验收方式：决策文档落地；正式/预览/多语言/换币/换地区组合用例验证不串数据。

### HP-07 · isNewHome 口径走样与死变量
- 描述：`homeStyleVersion` 被读出后未使用，分流与原版「版本优先」口径不一致；兜底页与原版旧链兜底不等价。
- 涉及文件：`app/page.tsx:119-128`。
- 证据：第三节专节。
- 影响范围：版本字段与模块形态矛盾的边缘装修配置；数据异常时的用户所见。
- 修改方案：阶段二顺带——分流改为版本优先、形态兜底（与原版判定表逐字对齐）。
- 验收方式：第三节所列组合用例全过。

### HP-08 · 非默认语言首页装修永不缓存
- 描述：非 zh 语言的 getHomeDecorate 一律 no-store，防串味正确但粒度粗，非中文首页每次全额回源 + 全量预取。
- 涉及文件：`src/lib/api.ts:47`、`src/i18n/server.ts:88-91`。
- 证据：4.5 表。
- 影响范围：非中文访客的首页 TTFB。
- 修改方案：阶段二评估按语言分键的 Data Cache（fetch 缓存键含语言头时验证隔离正确性后启用），或维持现状并记录决策。
- 验收方式：多语言首页 TTFB 对比 + 语言串味专项用例。

### HP-09 · 装修发布无按需失效通道
- 描述：装修数据只有 60s TTL 失效，无 cache tag / revalidatePath 通道；发布后最长 60s 才对访客生效。
- 涉及文件：`src/lib/api.ts:47`（无 tags）；pc-semi 内无 revalidate 路由（已全仓核）。
- 证据：4.5 表。
- 影响范围：运营发布体验；若阶段二拉长缓存时间，此问题会同步放大，必须先解。
- 修改方案：阶段二——给 getHomeDecorate 加 tag，并在装修发布回调侧预留 revalidateTag 入口（或由后端发布动作调用）。
- 验收方式：发布后秒级生效的端到端用例。

### HP-10 · 性能监测缺口
- 描述：无 INP 实测、无服务端分段计时、LCP 元素无归因手段，后续阶段容易陷入「改了但证不了」。
- 涉及文件：全链路（缺埋点）。
- 修改方案：阶段二起给首页链路加 Server-Timing 分段（布局/装修/预取）；阶段六用带交互脚本的测量补 INP 与 LCP 归因。
- 验收方式：每次阶段交付都附同方法复测数据。

### 观察项（不立项）
- PcHeaderWithData 重复调用 getHeaderBootstrap：网络层已去重（4.3），仅函数重执行，P3 观察。
- HTML 597,746 B：注水策略的成本载体，随 HP-01/HP-03 推进一并观测，不单独动。
- Banner2/GroupBanner 的 eager 是轮播门控逻辑需要，不是首屏优先级设计，阶段四统一梳理时勿误伤。

---

## 七、下一阶段（阶段二 · 服务端数据架构）建议切入点

按收益/风险排序：

1. **布局链并发化（HP-05）**：改动小、全站受益——把 getRegionSeed、loadServerLocale 与第一批请求同批启动，IP 定位加进程级短缓存。先行验证 TTFB。
2. **预取分层与缓存（HP-01 的服务端部分）**：先把「哪些模块算首屏关键」用现有数据定下来（通栏 + 第一个内容模块为界的保守口径），关键模块预取保留阻塞、其余模块预取改非阻塞；匿名预取结果加短时跨请求缓存（键 = 查询参数），并发上限先定 4。
3. **渲染策略决策（HP-06）**：在动任何缓存时间之前，先定布局个性化的承载方式与正式/预览分策略，并写成决策记录。
4. **顺带修正（HP-07）**：isNewHome 改为版本优先判定，消除死变量——小改动、独立可验。
5. **失效通道（HP-09）**：与第 2 项同批——缓存变长之前先把 tag 失效建好。
6. **分段计时埋点（HP-10）**：给以上每项提供前后可比的服务端证据。

阶段二不要碰：模块组件拆分（阶段三）、CSS 拆分（阶段四）、图片优先级（阶段四，HP-04 可作为独立小批提前，但须与阶段三的模块注册表不冲突）。

---

## 附：审计方法与材料索引

- 代码证据：基线提交 `0b08b6cb` 的 pc-semi 源码逐文件审读（app/page.tsx、app/layout.tsx、src/lib/api.ts、src/i18n/server.ts、src/lib/theme-server.ts、src/lib/ops-code.ts、src/components/PcHeaderWithData.tsx、src/decorate/server-prefetch.ts、src/decorate/prefetch-shared.ts、src/decorate/components/modules.tsx、contract.ts、next.config.mjs）。
- 产物证据：build-pc run `48357920415` 产物 `nextrade-pc-linux`（sha256 与 CI 校验文件一致），解析 app-build-manifest / build-manifest 与 chunk 体量；线上首页 HTML 引用哈希与产物逐一比对一致。
- 原版证据：服务器 `/www/wwwroot/tigshop-b2b2c/public/pc/_nuxt/` 构建分发包只读探针（354 chunk；DecorateRenderer 所在 chunk 的函数体切片）；仓内移植注释互证。原版源码仓库不在可达范围内，见「取证边界」。
- 实测证据：chrome-headless-shell 160 + puppeteer-core 脚本（LAN / Slow 4G 两档、冷/热缓存、中位数口径），及 curl TTFB 采样。
