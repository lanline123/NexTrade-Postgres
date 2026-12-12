# seller 重构盘点 B：页面复杂度 + 共享件

- 对象：`~/workspace/tigshop-seller-demo/seller/assets/`（136 文件，2,857,270 B；清单见 `~/workspace/tigshop-seller-demo/INVENTORY.md`）
- 对照：`~/workspace/b2b2b-import/src/view/uniapp`（本地 v6 消费者端 uniapp 源码）
- 日期：2026-12-13；只读盘点，未改任何源码/产物

## 0. 前提结论（已核实）

**b2b2b v6 包内无 seller 源码、也无 seller 构建产物**：`src/view/` 只有 `Tigshop-Pc / admin / uniapp`，`src/public/` 只有 `admin / mobile / pc`。因此 seller 只能按**编译产物还原**路线重构：以演示站 chunk 的大小、中文文案、API 路径、依赖表（`__vite__mapDeps`）为据逐页重写，本地 uniapp 只作同栈脚手架与同名件借用来源（见 §4），不存在「把 seller 源码拷过来改」这条路。

方法说明：每页「自有 CSS」由主包 `index-CBed1qx7.js` 的 `__vite__mapDeps` 依赖表判定（该页 preload 列表中不属于共享组件配对的那份 CSS）；「共享依赖」为同一 preload 列表里其余 JS+CSS 合计（不含主包与全局 CSS，运行时已加载/缓存）。大小均为压缩后字节，非 gzip。

## 1. 每页大小与复杂度分级（38 页）

分级口径（自有 JS+CSS 为主，特征修正）：**XL ≥40KB / L 15–40KB / M 6–15KB / S <6KB**；含内嵌第三方库或多子组件的页在特征列注明（其 JS 虚高、实际业务代码量小于字节数）。分布：**XL 4、L 10、M 10、S 14**。38 页自有 JS 合计 621,954 B、自有 CSS 合计 210,267 B。

| 页（chunk 前缀） | JS B | 自有 CSS B | 合计 B | 级 | 共享依赖 B（个数） | 形态/特征（文案与控件证据） |
|---|---:|---:|---:|:--:|---:|---|
| pages-product-edit | 132,519 | 40,349 | 172,868 | XL | 69,120（29） | 商品编辑大表单：类目/品牌选择器、相册图/视频上传、规格桥、商品类型分支（普通/虚拟/卡密等）；input/radio 密集，多子组件内嵌本 chunk |
| pages-dataCenter-index | 147,801 | 4,476 | 152,277 | XL | 40,717（14） | 数据中心：今日/近7天/近30天指标 + 图表；JS 含内嵌 **uCharts v2.5.0-20230101**（canvas），业务代码占比远小于字节 |
| pages-order-index | 33,796 | 16,943 | 50,739 | XL | 60,851（25） | 订单列表：状态 tab、日期筛选弹窗、排序/批量/标记、OrderCard+orderActions |
| pages-product-index | 30,282 | 15,668 | 45,950 | XL | 54,828（26） | 商品列表：筛选/排序/批量、改标题/改编码/审核/回收站、SelectProductPopup |
| pages-order-aftersale-index | 21,373 | 10,023 | 31,396 | L | 34,109（12） | 售后处理：同意/拒绝退款表单、退款金额校验、留言+凭证上传 |
| pages-message-chat | 20,381 | 10,545 | 30,926 | L | 19,739（12） | 客服会话：消息流、图片上传、AI 帮回（生成/换一条/填入）、接入/转接摘要 |
| pages-message-index | 19,172 | 10,420 | 29,592 | L | 31,657（12） | 客服会话列表：在线/忙碌/离开状态、AI 接待中/进行中/已结束/待接入、系统消息 |
| pages-order-info | 23,310 | 5,272 | 28,582 | L | 43,152（14） | 订单详情：状态头、地址/自提、核销/发货/备货动作、orderActions |
| pages-login-index | 18,230 | 9,610 | 27,840 | L | 9,294（5） | 登录：账号/手机+验证码双模式、滑块拼图安全验证、协议勾选、密码显隐 |
| pages-im-index | 14,048 | 13,782 | 27,830 | L | 12,863（11） | 旧 IM 聊天页（在线客服、发送宝贝、相册）；与 message 系并存的另一套 |
| pages-coupon-edit | 17,092 | 4,657 | 21,749 | L | 55,633（24） | 优惠券表单：满减/折扣/无门槛、时间段/领券后生效、会员等级、适用商品选择 |
| pages-product-spec | 14,152 | 4,463 | 18,615 | L | 37,541（11） | 规格/属性/附加服务编辑：规格值增删、批量设置、规格改价（经 specBridge 与 edit 页互通） |
| pages-order-deliver-index | 11,067 | 5,929 | 16,996 | L | 31,346（10） | 订单发货：物流/商家/无需配送、电子面单、选发货商品、拆单提示 |
| pages-shippingTemplate-freight | 11,843 | 4,316 | 16,159 | L | 24,236（8） | 运费规则：地区树选择、按件/重量、默认运费+指定地区规则、满额免邮 |
| pages-search-index | 11,325 | 3,446 | 14,771 | M | 41,958（18） | 聚合搜索结果：营销/商品/订单三段、OrderCard 复用 |
| pages-allFunctions-index | 9,785 | 3,540 | 13,325 | M | 22,578（7） | 全部功能宫格：商品/交易/营销/发货/其它分组、首页展示增删+长按拖动排序 |
| pages-index-index | 7,524 | 3,362 | 10,886 | M | 40,717（14） | 工作台首页：支付金额/买家数/订单数、待付款/待发货/待售后/待回复、功能入口 |
| pages-im-page | 6,261 | 4,542 | 10,803 | M | 19,744（6） | 消息中心（旧 IM 系）：订单通知/站内消息/资讯、全部已读 |
| pages-coupon-list | 6,234 | 4,179 | 10,413 | M | 33,912（14） | 优惠券列表：进行中/待生效/已失效、类型选择、删除确认、上拉加载 |
| pages-shippingTemplate-edit | 8,056 | 1,975 | 10,031 | M | 31,906（12） | 运费模版表单：包邮/不包邮、按件/重量、发货时效 picker；运费明细跳 freight 页 |
| pages-address-edit | 6,602 | 1,471 | 8,073 | M | 29,362（9） | 收/发货地址表单：省市区+详细地址+联系方式 |
| pages-message-queue | 4,407 | 2,859 | 7,266 | M | 26,337（9） | 待接入队列：排队时长、接入/删除会话 |
| pages-shippingTemplate-list | 4,402 | 2,573 | 6,975 | M | 32,885（14） | 运费模版列表：搜索、设默认、删除、上拉加载 |
| pages-order-verify-manual | 3,907 | 2,102 | 6,009 | M | 362,044（10） | 手动核销：输入/粘贴核销码；共享依赖含 336KB 扫码库（见 §2），页本身小 |
| pages-message-orderSelect | 3,900 | 1,787 | 5,687 | S | 25,273（11） | 会话内选订单发送（列表+发送态） |
| pages-login-selectShop | 3,617 | 2,041 | 5,658 | S | 114（2） | 选工作台：店铺/门店/平台管理后台入口列表 |
| pages-message-productSelect | 3,730 | 1,904 | 5,634 | S | 25,246（11） | 会话内选商品发送：搜索、多选（≤3）、已选计数 |
| pages-im-list | 2,667 | 2,794 | 5,461 | S | 19,744（6） | 旧 IM 消息列表（薄壳，逻辑多在 im api/主包） |
| pages-order-writeOff-index | 3,443 | 1,913 | 5,356 | S | 34,204（12） | 订单核销确认（详情摘要+确认弹窗） |
| pages-message-transfer | 3,453 | 1,871 | 5,324 | S | 21,723（8） | 转接客服：搜索客服、当前接待人数、确认转接 |
| pages-search-common | 3,217 | 1,659 | 4,876 | S | 19,343（5） | 搜索入口：商品/订单/售后三种搜索、搜索历史 |
| pages-message-detail | 2,977 | 1,841 | 4,818 | S | 20,896（6） | 客户资料：会话总结/备注编辑（自动保存） |
| pages-marketing-index | 2,660 | 2,099 | 4,759 | S | 21,256（7） | 营销工具入口宫格（多为「功能开发中」占位） |
| pages-address-list | 3,025 | 1,450 | 4,475 | S | 20,447（8） | 地址管理：默认收/发货地址两行入口 |
| pages-order-verify-index | 2,572 | 1,843 | 4,415 | S | 357,210（8） | 扫码核销入口：摄像头扫码（336KB 扫码库）+手动核销入口 |
| pages-user-index | 1,034 | 1,199 | 2,233 | S | 0（1） | 「我的」占位页：商家账号/账号安全/设置（无共享依赖，疑未完成） |
| pages-webviewPage-index | 998 | 832 | 1,830 | S | 0（1） | webview 壳 |
| pages-404 | 1,092 | 532 | 1,624 | S | 19,343（5） | 404：返回上一页/首页 |

读表要点：

- 真正的施工大头只有 2 页：**product-edit**（表单+选择器群）和 **dataCenter**（图表页，但 JS 大头是 uCharts 库、引入现成库后业务量降为 L 级）；其次 order/product 两列表页（XL，筛选+批量+卡片动作）。
- 客服域占 9 页（message 7 + im 3 中的 index/list/page，合计 message-index/chat/queue/transfer/detail/orderSelect/productSelect + im-index/list/page = 10 页），单页多为 S/M，但共享 socket/AI 帮回/emoji 基础设施，须成组还原。
- verify 两页自有代码 S/M 级，却拖 336KB 扫码 chunk——还原时该库选型（见 §2）决定体积，不决定工时。
- user-index、webview、404、marketing 为占位/壳页，S 级照抄文案即可。

## 2. 共享 chunk 与组件（非 pages 的 JS/CSS）

非 pages JS 共 37 个、1,704,644 B，其中主包+扫码库占 1,611,318 B，其余 35 个业务共享 chunk 合计仅 93,326 B。CSS 共 59 个、473,306 B（全局两份 229,648 B，页+共享组件 243,658 B）。

### 2.1 主包与大库

| chunk | B | 是什么 |
|---|---:|---|
| `index-CBed1qx7.js` | 1,275,242 | 应用主包：Vue 3.4.21（`@dcloudio/uni-h5-vue v3.4.21`）、uni-app H5 运行时、**Pinia 2.2.0**、vue-i18n、dayjs、marked、**uView Plus**（easycom 映射 `^u--/^up-/^u-` → `uview-plus/components/u-$1`，且全局 CSS 含大量 `.u-/.up-` 类）、tig 组件 easycom 映射（`tig-(.*)` → `@/components/tig/tig-$1`，与本地 uniapp 同约定）、路由/pages 配置、store（theme/user/config 等）、request 层、locale（en/zh 打包进 JS）、utils。压缩混淆，内部不可再精确拆分 |
| `index.CSzqt3sG.js` + `index-7PYmYPjO.css` | 336,076 + 1,099 | 扫码组件库：含 ZXing 码制枚举（QR/AZTEC/CODE_128/EAN/PDF_417 等）、Html5Qrcode、BarcodeDetector、getUserMedia——即 **html5-qrcode（内含 ZXing）** 一类摄像头扫码库；仅 verify 两页引用 |
| `index-DFb3DEwl.css` | 193,741 | 全局 CSS：uni 基础样式 + uView Plus 全量组件样式（`.u-` 2063 处、`.up-` 1267 处）+ iconfont 三套 @font-face 与图标类 + App 全局样式（`uni-page-body{--general:#3D5EFE;...}`） |
| `uni.41c14b63.css` | 35,907 | uni-app 官方组件样式（uni-video-icon 字体等） |

图表不在共享 chunk 里：**uCharts v2.5.0-20230101 内嵌在 dataCenter 页 chunk**（canvas 绘制，默认色板 `#1890FF/#91CB74/#FAC858/...`），还原时单独引入该库即可，不要为它建共享层。

### 2.2 共享业务组件（JS+配对 CSS，按引用页数）

| 组件 | JS B | CSS B | 引用页数 | 用途 |
|---|---:|---:|---:|---|
| tig-button | 2,765 | 52 | 33 | 基础按钮（确定） |
| tig-layout | 9,154 | 7,372 | 32 | 页面壳：自定义导航栏（`--nav-height`、返回图标）+ 登录/协议相关逻辑（微信授权、手机/账号登录文案在此） |
| tig-button2 | 3,851 | 983 | 16 | 主题按钮（theme/plain/disabled、水波纹类动效） |
| tig-confirm | 4,859 | 1,618 | 12 | 确认弹窗（提示/确定/取消） |
| empty-box | 681 | 146 | 12 | 空态（暂无数据） |
| format-price | 2,251 | 607 | 12 | 价格格式化展示（登录查看/实名查看占位态） |
| tig-image | 1,066 | 302 | 8 | 图片（空图占位 `common/empty-img-bg3.png`） |
| loading-box | 753 | 155 | 8 | 加载态（loading.gif） |
| tig-input | 4,989 | —（样式在页 CSS） | 5 | 输入框（`tig-input.vue_vue_type_script_setup_true_lang` 命名，script-setup 组件） |
| ProductTypePicker | 2,127 | 1,108 | 4 | 商品类型选择：普通/虚拟/卡密/付费内容/实体·电子礼品卡 |
| SelectProductPopup | 6,593 | 3,866 | 3 | 选商品弹窗：搜索、上拉加载、已选确认 |
| tig-radio | 1,037 | 1,148 | 3 | 单选（dot 形态） |
| tig-select-product | 3,968 | 1,706 | 2 | 已选商品回显+添加触发器（配 SelectProductPopup） |
| ShopSwitchDrawer | 6,756 | 3,424 | 2 | 店铺切换抽屉：综合体验分（宝贝质量/物流速度/服务保障）、切管理后台、退出登录 |
| OrderCard | 6,043 | 5,085 | 2 | 订单卡片：买家留言/配送方式/物流单号/实收含运费 |
| orderActions | 5,139 | 3,809 | 2 | 订单动作集：标记/备注/取消订单/删除/去发货/完成配送/取消备货/取消发货 |
| emojiHtml | 4,077 | 54 | 2 | 表情面板+图文混排（微笑/龇牙/色…） |
| promptTone | 3,282 | — | 3 | IM 提示音（WebSocket 驱动，script-setup 组件） |
| admin_logo | 114 | — | 3 | logo 资源引用（`admin_logo-DK_MbwV3.png` 23,386 B；另有 `shop_logo-0stPotOH.png` 33,980 B） |

另有 `index.DujdqpvW.js`（1,650 B）+ `index-DNswHVcT.css`（263 B）被 order-index/product-index/marketing/message-index 共用，疑为某共享小组件/工具（无中文文案，无法定性，还原时按引用页对照补）。

### 2.3 共享 API / 工具模块（纯 JS，无 CSS）

| 模块 | B | 引用 | 内容（路径证据） |
|---|---:|---:|---|
| specBridge | 7,501 | 2（edit/spec） | 商品编辑↔规格页桥 + 商品相关 API：`product/category/getAllCategory`、`product/brand/search`、`product/product/config/detail/auditAgain/shippingTplList`、`o2o/reservationTpl/list`、`promotion/giftCardGroups/*`；规格字段（供货价/一口价/库存/市场价/成本价/规格编码/条码） |
| imKefu | 4,614 | 3 | AI 客服逻辑：转人工原因枚举、会话摘要结构（买家诉求/尚未解决/建议处理） |
| imSocket | 1,775 | 2 | IM socket + AI 接口：`im/auth/ws-ticket`、`im/aiKefu/assist/status|suggest`、`im/aiKefu/config/detail`、`im/aiKefu/summary` |
| useList | 1,661 | 2 | 列表分页 hook（order/product 列表） |
| servant | 1,553 | 7 | 客服会话 API：`conversation/conversation/list|detail|transfer|waitServantList|aiActiveList|aiTakeover|saveRemark|del`、`conversation/message/list|send` |
| couponTypes | 1,523 | 2 | 优惠券类型定义（满减/折扣/新人/会员专享）+ API `promotion/coupon/config|create|del|detail|list|update` |
| order | 692 | 8 | 订单 API：`order/order/list|detail|deliver|setAdminNote|statusCount` |
| product | 665 | 6 | 商品 API：`product/product/list|detail|batch|recycle|updateField|audit|promotion|getWaitingCheckedCount` |
| aftersales | 597 | 2 | 售后 API：`order/aftersales/list|detail|update|complete|receive|record|applyType|returnGoodsStatus` |
| shippingTpl | 496 | 2 | 运费模版 API：`setting/shippingTpl/list|detail|create|update|del` |
| im | 401 | 3 | 旧 IM API：`conversation/conversation/list`、`conversation/message/list|send|setRead` |
| product（vendor）`product.sr8s03Ie.js` | 280 | 3 | 供应商商品：`vendor/product/clientPage`、`product/product/vendorProductImport|getVendorMaxPrice` |
| baseLogistics | 196 | 2 | 物流设置 API：`setting/config/shippingSettings|saveShipping` |
| escapeHtml | 158 | 3 | HTML 转义工具 |
| freightBridge | 59 | 2 | 运费模版 edit↔freight 页间传参桥（极小，状态传递） |

## 3. 样式体系

- **主题色**：CSS 变量 `--general: #3D5EFE`（蓝紫）为全站主色，定义在全局 CSS 的 `uni-page-body` 上（`font-size:.875rem;background:#f5f5f5;color:#333`）；页/组件 CSS 中 `var(--general)` 出现 160 次。主包 theme store 有 `applyPrimaryColor`：由主色派生 `--main-bg/--vice-bg/--tag-bg/--tag-text/--price/--icon/--primary-light/--primary-dark/--ump-*` 等一整套变量（店铺可换肤），另有 `--radius:8rpx`、`--main-font-size/--vice-font-size/--tabbar-height/--nav-height/--status-bar-height/--safe-bottom` 等布局变量。硬编码 `#3d5efe` 仅 9 处（多为 JS 兜底 `themeStyle["--general"]||"#3D5EFE"`）。
- **rpx 口径**：产物 CSS 里 **0 个 rpx**，全部编译为 rem（非全局 CSS 中 rem 3,492 处、px 仅 115 处，后者多为 1px 边框/uView 内部）。换算为 uni H5 标准：`28rpx = 14px = .875rem`，即源码 rpx ÷32 = rem。字号梯队 `.75/.8125/.875/.9375/1rem` = 24/26/28/30/32rpx，`.875rem`（28rpx）最常用（167 处）；间距以 `.75rem`(24rpx)/`.5rem`(16rpx)/`.625rem`(20rpx) 为主。还原时按 rpx 写源码即可与本地 uniapp 同口径。
- **色板**（页+组件 CSS 频次）：底色 `#fff`、页背景 `#f5f5f5/#f7f8fa/#f2f3f5/#f5f6f8`；文字 `#333`(141)/`#1d2129`(82)/`#4e5969`(32)/`#86909c`(58)/`#999`(82)/`#b5b8bd`(34)/`#c9cdd4`(21)——新页面用 Arco 式灰阶（1d2129/4e5969/86909c/c9cdd4），旧页面残留 `#333/#999/#666`；危险色 `#fa3534/#f56b6b`；uView 语义色 `#3c9cff/#f9ae3d/#5ac725/#f56c6c` 只在全局 uView 样式里。
- **iconfont**：三套阿里字体，全部外链 at.alicdn.com——`iconfont`（font_2868362）、`iconfont-h5`（font_4483982）、`iconfont-pc`（font_4389188），全局 CSS 内定义 199 个 `.icon-*` 类。**本地 uniapp `src/static/font/iconfont.css` 是同一批字体 URL**（三套都在），其 210 个图标类与 seller 的 199 个有 186 个重合；seller 独有约 13 个（如 `icon-maijiaxiu/icon-a-maijiaxiu` 卖家秀、`icon-erweima1`、`icon-fasong`、`icon-photograph`），还原时需补这几个类定义（码点可从 seller 全局 CSS 读出）。
- **全局 CSS 规模**：`index-DFb3DEwl.css` 193,741 B（uView Plus 全量样式是大头）+ `uni.41c14b63.css` 35,907 B = 229,648 B，占全部 CSS 的 48.5%；页+共享组件 scoped CSS（`data-v-*`）243,658 B。意味着还原工程只要同栈引入 uView Plus，全局样式自动对齐，真正要逐页写的只有那 210KB 页 CSS + 34KB 共享组件 CSS。
- 字体：正文无自定义 font-family（系统字体，PingFang-SC 仅 2 处），等宽 SFMono/Consolas 2 处（疑代码/单号展示）。

## 4. 与本地 v6 uniapp 的可复用件对照

本地栈与 seller 同源同版：Vue 3.4.21、Pinia 2.2.0、uview-plus ^3.6.4、vue-i18n 9.14.5、dayjs、crypto-js，easycom 约定一致（`tig-(.*)`/`up-`/`format-price`/`empty-box`/`loading-box`）。以下分三档。

### 4.1 同名可直接借（本地有同名组件/工具，借后须核 props/事件差异）

| seller 件 | 本地路径 | 备注 |
|---|---|---|
| tig-button / tig-button2 | `src/components/tig/tig-button/tig-button.vue`（1,953 B）/ `tig-button2/tig-button2.vue`（8,041 B） | seller chunk 分别 2,765/3,851 B，本地 button2 源码更大（含 open-type 等小程序能力），同名不同版，核对 theme/plain/disabled 语义 |
| tig-image | `src/components/tig/tig-image/tig-image.vue`（4,993 B） | 本地版功能更全 |
| tig-layout | `src/components/tig/tig-layout/tig-layout.vue`（4,584 B）+ `tig-navbar`（4,936 B） | seller 的 tig-layout 9,154 B 内含导航栏+登录协议逻辑；本地拆成 layout+navbar+`tig-wechart-login`，需拼装而非整借 |
| format-price | `src/components/format-price/format-price.vue`（4,371 B） | 本地版带货币/B2B 文案逻辑，seller 版有「登录查看/实名查看」态，核对 |
| empty-box / loading-box | `src/components/empty-box/empty-box.vue` / `loading-box/loading-box.vue` | empty-box 本地基于 `up-empty`+staticResource，同构 |
| useList | `src/hooks/useList.ts`（7,246 B，带测试） | seller 版 1,661 B 更薄；本地版含 promotion 列表等消费者逻辑，借骨架删冗余 |
| escapeHtml | `src/utils/escapeHtml.ts` | 同名同义，可直接用 |
| emojiHtml | `src/pages/im/src/emojiHtml.vue` | 本地 IM 页内组件，seller 抽成了共享 chunk；借源码改共享 |
| promptTone | `src/pages/im/src/promptTone.vue`（带测试） | 同上 |
| iconfont 三套 | `src/static/font/iconfont.css` | 同 URL；补 seller 独有约 13 个图标类（见 §3） |
| theme store | `src/store/theme.ts` + `src/utils/themeColor.ts` | 机制同（themeStyle 变量集、缓存），但本地兜底主色 `#ff4444`（红）、seller `#3D5EFE` 且有 `applyPrimaryColor` 派生逻辑——借结构、换默认色、补派生函数 |
| request/utils/i18n 骨架 | `src/utils/request.ts`、`src/utils/index.ts`（staticResource 等）、`src/store/config.ts`、`src/locale/` | seller 静态资源路径（`common/empty.png`、`panel/bg.png` 等）与本地 staticResource 拼接方式同构；接口 prefix 需按商家端调整 |
| websocket 基础 | `src/utils/websocket.ts`（6,024 B） | seller imSocket 是其上的业务封装（ws-ticket/AI 接口），借连接层、重写业务层 |
| 地区选择 | `src/components/region/selectRegion.vue`、`src/store/region.ts` | freight 页地区树（`setting/region/getAllRegionTree`）可借数据/组件形态 |
| 上传 | `src/components/upload/`（index.vue/UploadMedia.vue）、`src/components/tig/tig-upload`、`src/utils/upload.ts` | product-edit 相册/视频、售后凭证、聊天图片共用 |
| 验证码/滑块验证 | `src/components/verificationCode/`、`src/components/verifition/Verify.vue` | login 页滑块拼图（`common/verification/captcha|check`）对照借 |
| 规格选择（消费者侧） | `src/components/product/specification.vue`/`specificationV1.vue` | 与 seller 规格编辑是反向操作，只借数据结构理解，不借 UI |

### 4.2 本地无同名、须新写（seller 独有共享件）

tig-confirm、tig-input、tig-radio、tig-select-product、SelectProductPopup、ProductTypePicker、ShopSwitchDrawer、OrderCard（本地仅 `pages/im/src/aiOrderCard.vue` 是 AI 订单卡，非此件）、orderActions、specBridge、freightBridge、couponTypes、imKefu/imSocket 业务层、servant/order/product/aftersales/shippingTpl/baseLogistics 等商家端 API 模块（本地 `src/api/` 为消费者端：cart/member/productCate 等，路径体系不同，商家端 `order/order/*`、`product/product/*`、`conversation/*`、`promotion/coupon/*`、`setting/shippingTpl/*` 均须新写）。主包 easycom 还声明了 `mobile-toggle` 组件（`@/components/mobile-toggle/`），本地无此件、seller 亦无独立 chunk（疑在主包内或未用）。

### 4.3 第三方库对照

| seller 用到 | 本地 package.json | 结论 |
|---|---|---|
| uView Plus（全局 CSS 实锤） | `uview-plus ^3.6.4` | 直接同栈 |
| Pinia 2.2.0 / Vue 3.4.21 / vue-i18n / dayjs / marked（主包内） | pinia 2.2.0 / vue 3.4.21 / vue-i18n 9.14.5 / dayjs ^1.11.11；marked 未声明 | marked 需新增依赖（或确认本地是否经传递依赖引入） |
| uCharts v2.5.0-20230101（dataCenter 内嵌） | 无 | 新增依赖（qiun-data-charts/uCharts 同源），只 dataCenter 一页用 |
| html5-qrcode/ZXing 扫码（336KB chunk） | 只有 `uqrcodejs ^4.0.7`（生成二维码，非扫码） | 须新增扫码库；这是全站最大单 chunk，可考虑按需加载/原生 BarcodeDetector 降级以瘦身 |
| crypto（主包内疑似 crypto-js） | `crypto-js ^4.2.0` | 同栈 |

## 5. 还原施工提示（由盘点直接导出）

1. 脚手架：以本地 uniapp 工程为模板裁剪（保留 tig 组件、uView、theme/request/i18n 骨架），主色默认改 `#3D5EFE`、补 `applyPrimaryColor`；不要在消费者端工程里加 seller 页（路由/tabbar/权限域都不同）。
2. 顺序建议：共享件先行（tig-layout/button/button2/confirm/input/radio + OrderCard/orderActions + SelectProductPopup/tig-select-product + API 模块），再 S/M 页批量，XL 四页（product-edit/dataCenter/order-index/product-index）单独排期；客服 10 页成组（共用 servant/imSocket/imKefu/emojiHtml/promptTone）。
3. 体积预期：同栈还原后主包量级相近（uView 全量样式+运行时是大头）；扫码库 336KB 与 uCharts 是两个可独立决策的体积项。
4. 未定性项：`index.DujdqpvW.js`+`index-DNswHVcT.css` 共享小件、`mobile-toggle` 是否实存、coupon 图标 PNG 的运行时静态前缀（见 INVENTORY.md 未能下载项）——还原到对应页时以文案/API 对照定性，不阻塞开工。
