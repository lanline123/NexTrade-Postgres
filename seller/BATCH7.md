# 批7：数据中心

完成日期：2026-12-13。范围 1 页从占位还原：`dataCenter/index`（XL，uCharts 图表）。至此全站 38 页占位清零（`page-stub` 全站 0 处）。未本地构建、未推送、未部署。

正本：`~/workspace/tigshop-seller-demo/seller/assets/pages-dataCenter-index.Cvgl4-Tl.js`（147,801 B：内嵌 uCharts v2.5.0-20230101 约 129KB + tig-chart 组件 + 内嵌 dayjs + 页面业务）与 `index-B-FJhLk_.css`（2 scope）。CSS 机械换算 `rem × 32 = rpx`、去 `data-v-*`（无 `:deep`）；数值、类名、文案、路由、接口参数、图表配置照抄原产物，不自创功能（全部为原版有）。

## 文件清单（2 个 Vue 文件 + 依赖/声明各 1 处）

### tig-chart 组件（scope 7b9728ef，新建共享件）
- `src/components/tig/tig-chart/tig-chart.vue`：落 easycom `tig-(.*)` 映射，页面以 `<tig-chart>` 引用（原产物同为 resolveComponent 回退本地件）。props 照抄：`canvasId` 默认 `$u.guid(16)`、`type` 默认 `"mix"`、`chartData` 无默认、`opts` 默认 `{}`、`height` 默认 240；容器高走 `$u.addUnit(height)`（uView 默认 px，页面传 300 即 300px，非 rpx，照抄）。
- 图表配置照原 chunk：色板 `#5B8FF9/#3FC8BE/#FAC858/#EE6666`、padding `[15,12,0,4]`、dataLabel/dataPointShape 开、hollow 点型、legend 不显示（自绘图例）、xAxis（disableGrid、fontSize 11、`#86909C`、itemCount 7、scrollAlign left）、yAxis（dash 网格、dashLength 4、`#F2F3F5`、splitNumber 5、data min 0）、extra mix/line/area/tooltip（column width 20、area gradient opacity 0.08、line curve width 2、tooltip fontSize 12），`...opts` 最后覆盖；categories > 7 开 enableScroll。
- 行为照抄：series 补 `legendShape:"circle"`、data 按 categories 长度截断；createSelectorQuery 量 canvas 尺寸，宽高为 0 时 60ms 重试至多 10 次；`uni.createCanvasContext(canvasId, proxy)`、pixelRatio 1、canvas2d false；watch chartData deep，有实例走 updateData（同步 enableScroll 与 xAxis itemCount 7），无实例且未在创建中则创建；touchstart/move/end 转 scrollStart/scroll/scrollEnd+touchLegend+showToolTip；onMounted 创建、onUnmounted 置空；series > 1 时自绘图例（线+空心点，色按序取色板）。
- uCharts 库本体不抄进仓：`package.json` 新增依赖 `@qiun/ucharts: 2.5.0-20230101`（与原产物内嵌版本字符串一致），`src/env.d.ts` 补 `declare module "@qiun/ucharts"`（沿 crypto-js 先例）。

### dataCenter/index（scope ee94ffa1）
- `src/pages/dataCenter/index.vue`：tig-layout need-safe-top；头部 `panel/bg.png` 背景 + ShopHeaderBar（add 切换菜单、openShopDrawer 开抽屉）+ 三项汇总（支付金额/支付订单数/访客数，昨日对照，源 panel/index 的 realTimeData）；`data-panel-rev="dv-seller-0017"` 指标九宫格（支付金额/支付买家数/支付订单数取 realTimeData，其余六项取 salesDetail.salesData，均带日环比 rate，rateClass flat/up/down 三态同色 `#9a9a9a` 照抄、空 rate 显示 `--%`）；金额明细/商品明细两张图表卡共用日期 tab（今日/近7天/近30天，默认 30days，切 tab 重拉、点当前 tab 不重拉），tig-chart type=area、height 300、canvas-id `dcAmountChart`/`dcViewChart`。
- 图表数据照抄：categories 由 horizontalAxis 经 formatCategory 转 `M/D`；金额图双 series（支付金额 formatter 非零才显、退款金额 formatter 恒空），浏览量图单 series；两图 opts 除 color（双色/单色）外相同（area straight、opacity 0.25、addLine、fontColor `#5B8FF9` 等，照原 chunk，与组件默认 extra 的 curve/0.08 差异靠 opts 覆盖，照抄不调和）。
- 日期范围用 dayjs（原 chunk 内嵌一份，还原走既有 dayjs 依赖）：today 当天、7days subtract 6 天、30days subtract 29 天，`YYYY-MM-DD`；接口走批1 API 定义 `getSalesDetail`（page 域）与 `getPanelIndex`（main 域），无新增端点。
- 底部固定「返回首页」跳 `/pages/index/index`；加号菜单四项（发商品/扫一扫/优惠券/我的店铺，图标 common/*.svg）与首页同构但过滤不同：本页仅恒假函数排除扫一扫（主包 `RE = () => false`，照抄 `alwaysFalse`，scan 分支不可达），无自建/权限过滤；发商品开 ProductTypePicker，confirm 跳 `/pages/product/edit` 带 act=add+productType；我的店铺走 openShopHome；其余有 path 跳 path、无 path toast「功能开发中」（本页实际不可达）。ShopSwitchDrawer v-model:show。
- onShow：有 token 才 getShopInfo + 拉 panel（取 realTimeData）+ 拉 salesDetail，两路各自 try/catch 吞错照抄；`hasAuth("orderManage")` 计算未用照抄保留。

## 静态验收（脚本 `/tmp/seller7/verify.py`，对照原产物）
- CSS 声明多重集对账：2 scope 逐一比对（选择器+声明，rem→rpx 归一），**共 168 条声明（tig-chart 34 + 页面 134），缺失 0、多余 0**。
- 类名（CSS 类名在模板+脚本中命中）：46/46，无死 CSS。
- 路由命中：4/4（product/edit、order/verify/index、coupon/list、index/index）。
- 中文文案命中（业务段 CJK 串提取，含 utils 共享定义）：25/25。
- 图表关键数值逐项命中：四色板、padding、itemCount 7、splitNumber 5、dashLength 4、opacity 0.08/0.25、column width 20、fontSize 11/12、两 canvas-id、dv-seller-0017、guid(16)、addUnit、height 默认 240 与页面 300、subtract 6/29、默认 30days、alwaysFalse。
- import 全部可解析到文件（`@qiun/ucharts` 为新增依赖、dayjs 为既有依赖）；template/script/style 及 view/text/canvas 标签平衡、括号平衡；无 `<redacted>`；全站 `page-stub` 残留 0。

## 遗留项
- 未本地构建（纪律），Vue 编译、easycom tig-chart 解析、`@qiun/ucharts` 包的默认导出形态与 canvas 实绘、uView `$u.guid/addUnit` 契约待批8构建与真机实证；若该包导出形态不符，备选为把原 chunk 内嵌 uCharts 段抽为本地 vendored 文件（版本已核对一致，优先走依赖）。
- 静态资源走 `staticResource` CDN 路径（panel/bg.png、common/*.svg），文件本体不在本地，与原产物一致。
- 恒假/未用形态照抄保留：扫一扫恒假排除、orderManage 权限计算未用、rate 三态同色；若后续版本产物变化需复核。
- 真机渲染对照（截图逐块，含图表 canvas）未做，待出包后验收。
