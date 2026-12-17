## 2026-12-17 pc-astryx 完成度补齐（尾巴全做）【我方新增】

### 变更

- 登录滑块验证码/微信扫码/短信/2FA+step-up、结算优惠券积分余额账期礼品卡发票、商详评价收藏领券、店铺/秒杀/拼团/活动/文章/帮助/入驻/客服/pcmobile 长尾页、装修 28 型逐个 1:1 渲染（拆分组简化）、SEO/TDK 全页 metadata+slug 链接消费+sitemap/robots。接口与形态对齐 pc-semi（原版有），皮肤 Astryx neutral。

## 2026-12-17 SEO slug 保存自动生成与公开面字段下发（后端）

### 变更

- **保存自动生成**【原版有】：商品/分类创建与更新时 `seo_identification` 为空按名称自动生成（翻译座位 + `format_english_text` + 全表唯一化 `-2`/`-3` 后缀，与既有批量生成同链）；人工已填不覆盖、改名不自动改标识（入参未传保留原值、显式清空按新名重生成），翻译失败不阻断保存、留空待 `batchUpdateProductLink`/`batchUpdateCategoryLink` 批量补齐。商品复制不再与源商品同标识（唯一化后缀，为空自动生成）。
- **公开面下发 `seoIdentification`**【原版有】：商品列表/搜索 `getProduct`（装修 pcIndex 取品、分类商品、店铺商品列表共用 `ProductVO`）、推荐/猜你喜欢、看了还看/相关排行、收藏/足迹、图搜（`seoLink` 改名称链接）与分类树/热门/相关分类/搜索筛选分类/PC 分类楼层（含子分类树）统一补字段，与详情 `item.seoIdentification` 同名同口径，为空前端回退编号链接。
- **PC 链接带名 + 编号归一**【原版有】：全站商品链接收敛 `productHref`（`/product/{seoIdentification}.{productSn}`）、分类链接收敛 `categoryHref`（`/category/{slug}`）；middleware 不再小写化 product/item/category 的 slug 段（此前 `/product/SN0000007` 被截成小写 SN 后 500）；编号/错 slug 地址经详情页 308 归一到带名规范形态。

## 2026-12-17 PC 装修旧链下线：8 独有迁新链、其余删（pc-semi + admin-semi + pc-astryx）

### 变更

- **8 个原版独有样式迁新链保留**：pcBanner→`pc-banner-hero`、pcCatProductNormal/Wide/Simple→`pc-cat-product-normal/wide/simple`、pcCustomAd1/2→`pc-custom-ad1/2`、pcCategoryNav→`pc-category-hot-nav`、pcRecommendProduct→`pc-recommend-manual`。样式与字段口径不变，类型名换 kebab、去 contract 适配层，组件直读字段；admin 编辑器入口、pc-astryx case 同名同步。
- **6 重复 + 2 子集删除**：pcBanner2/pcGroupBanner/pcSeckill/pcCoupon/pcGroupon/pcCategoryNav3 由新链等价模块（pc-banner2/pc-group-banner/pc-home-seckill/pc-home-coupon/pc-home-groupon/pc-category-nav3）承载，pcImageAd/pcCatWide 为新链子集，一并下线旧 camelCase 类型与 admin 旧入口；pc-semi contract.ts 收敛为店铺装修适配（店铺 11 个 camelCase 适配器保留，不在本裁定范围）。
- **存量数据**：DB 全表扫装修 module type，旧链仅存于演示残留页 155「跨境主题」（pcImageAd/pcSeckill/pcGroupBanner，无引用）已整页删除；328「多语言模板」含 6 类旧 type 待处置（部署前须迁移或删除，否则该页模块走 Fallback）。现网首页 10023 全新链不受影响。

## 2026-12-17 uniapp 价格内联收敛到 FormatPrice

### 变更

- **展示价统一走共享组件**【原版有·我方改口径】：原版 format-price 352 处为主、内联残留仍在；我方把 JSX 展示价内联（¥ 拼接、toFixed(2)、本地 formatMoney/money/formatPrice）17 文件改走 FormatPrice（base + showText={false}，无符号场景 currencyFormat={false}，不触发门控/海外换算，视觉不变）。拍卖千分位、toast/确认框字符串、海报画布、距离/布局/动画 toFixed 非展示价保留。

## 2026-12-17 uniapp 退化三处收敛（弹层 / 底栏 / 空态）

### 变更

- **弹层收回共享座位**【原版有】：原版 tig-popup 共享座位 161 处，我方曾拆散为 NutUI Popup 直用 75 处 / 66 文件。现全部改走 TigPopup（兼容旧 show/showClose 与 NutUI visible/closeable 两口径，另导出 TigBottomSheet 别名）；层级口径（999/9999/10080+）与底部安全区（safeAreaInsetBottom，默认关同原版）一处定，style 原样透传，onClose 只触发一次。形态与显式层级不变。
- **底栏合一**【原版有】：原版 tig-tabbar 一套，我方 CustomTabbar 为无引用死代码（TigTabbar 经 TigLayout 为唯一渲染，含购物车角标/扫码/动画/配色/安全区）。删除 CustomTabbar 两文件及 store 中仅供其用的 tabbarHeight 派生，视觉零变化。
- （推送时已 rebase 到 main `b2e932e0`：吸收组件对齐批 TigPopup 座位口径——旧口径 zIndex 默认 201、round 数值圆角、height 死字段兼容——与类名收敛批 shop-list-empty-*/cart-empty-text 新类名。）
- **空态四套合一**【原版有·我方改口径】：EmptyBox 增加 variant（default/shop/cart/salesman），shopListEmpty、CartEmpty、salesman Empty 调用改走 variant 后删除三套组件文件；搜索结果与装修预览手写空态一并改 shop 形态（按钮保留搜索主题色/12rpx 圆角）。各形态图、排版、按钮与原场景一致。


## 2026-12-17 uniapp 类名错位三档坐实失效 16 项修复

### 变更

- **b 类 9 处补齐本页样式**【原版有】：拍卖我的参拍状态标签改唯一名 `auction-my-tag` 并在 mylist.scss 补同款定义；优惠券搜索历史标题改引用已有 `coupon-search-title`；购物车跳转商品名改引用已加载的 `cart-cart-product-card-name`；分类页补 `.page-loading .ico` 加载圈与动画；拍卖详情富文本 `.v-html` 在详情区块下补同款；礼品卡订单/我的评价/订单详情三处 sku 卡展开原版 App.vue 全局 `.sku-card` 基座（含 `nodata` 白底、`.sku-item` 块级），保留各页原有 margin 与覆盖。
- **a 类 7 项裸名对齐唯一前缀定义**【原版有】：商户入驻共用 FormRow 按企业/个人 variant 引用各自 `form-row` 定义、实名认证引用 `user-user-certification-form-row`；企业/个人表单固定高 textarea 改引用各自 `--fixed` 定义（个人表单基类前缀一并由企业对齐为个人）；装修 product2 与瀑布流 ProductItem 的 `presale-box`/`product-status-box` 定义改唯一前缀名与引用一致。
- **支付页线下截止时间行恢复**【原版有】：原版 pay.vue 线下支付（payTypeId=3）且有 payEndTime 时金额区加 `has-deadline` 间距并显示「请在 {0} 前完成转账（并上传付款凭证）」；我方此前整行缺失，现按原版补回，凭证是否必填按接口 `offlineVoucherRequired`（缺失按须上传）区分文案。

## 2026-12-17 uniapp 样式名错位二档（中置信）处理

### 变更

- **二档 b 类 64 处逐个对照原版判定**【原版有】：修 25 处——引用改回本页已定义类 14 处（分销员头像/姓名/加载、买家秀容器与内容、礼品卡转赠背景、商详规格行标题、安全中心密码/新手机号根类与标题行等）、补唯一名规则 6 处（商详评价/咨询加载图恢复原版全局 loading、买家秀已关注心形字形两处、支付方式纵向堆叠隔离、规格胶囊价格继承隔离）、顶层串扰改唯一语义名隔离 5 处（优惠券详情购买钮、拼团列表容器、订单优惠券弹层内容、买家秀详情商品列表、订单消息页容器）。其余 39 处经核为原版故意无样式的语义名/第三方遗留名/父级或内联承接，保留不动（uni-swiper-dot-box、image-ad-con、steps-line 左右线、订单标签外层等，串扰源均需特定祖先、本页不命中）。
- **二档 a 类 32 个无定义类名判定**【原版有】：修 1 个——分销员资产中心 `van-hairline--top-bottom` 补 Vant cell-group 上下发丝线。其余 31 个经核为原版同为无定义的语义包裹名（gift-title、error-page、card-item-label/value 等）、注释停用（share-item-text）、JS 选择器钩子（product-area）、内联样式承接（uni-rate-inline、level-icon、text-label）或框架修饰名已有视觉承接（u-checkbox--checked、u-number-box--disabled、van-cell--borderless），保留不动。

## 2026-12-17 uniapp H5 组件全量对齐（159 组件逐个对照原版，改 84 文件）

### 变更

- **tig-* 共享组件对齐**：29 个逐个对照原版 uniapp tig 组件，21 个修差异——back-top 尺寸/阈值、button2 全 props 与水波纹、checkbox size 语义、layout 空标题不渲染导航、loadingpage image/mode 生效、map 高度/props/regionchange、number-stepper 原版形态重做、popup maskClick/zIndex/round 半径、qrcode success 语义与 ref、select-lang 货币栏与清缓存、swiper 高度单位/指示点/mode、wechart-login 其他登录开关与弹层等；我方缺失的 tig-select-currency 按原版新建并接回 select-lang。tig-button shape 默认 square 为既定圆角收敛口径保留。
- **非 tig 共享组件对齐**：50 个逐个对照，29 文件改——通用类名改唯一前缀防全局串扰（SplashAd/masonry/navbarContent/order 弹层/DiscountInfo/recommend/shopListEmpty/upload/verificationCode/WholesaleSkuPopup 等，测试选择器同步），skeleton 按原版 2px 圆角+斜切高光重写，imageSearchSourceSheet 取消项灰色、service productId 类型等视觉/props 差异修复。禁改件（TigPopup/CustomTabbar/TigTabbar/EmptyBox/FormatPrice 本体）仅记录未改。
- **装修模块对齐**：customPage/modules 前后半 48 个 + member decorate 13 个逐个对照——banner/bannerA2 类名与吸顶、catNav 搜索文案与 dataset 闭包、categoryNavA3 img-box 背景层字段、commonCountdown 格式口径、countdown/groupSliding 真值门控恢复、groupon style=7 高度、imageNav 等 warp 类名、myService/myServiceV2 过滤条件、userInfo3 圆角；我方独有 20 模块核查全部原版有（编辑器 Preview/Settings 为据），修 account 标题门控、orderEntryV2 picLink/角标、product2 间距圆角字段下发。mixedNotice moduleColor 死设置、orderEntryV2 默认链接映射待裁定未擅改。
- 已知依赖缺口记录未动：`src/static/tianditu-map.html` 与 `src/static/images/common/*.png` 本树缺失（tig-map 天地图分支、tig-number-stepper 按钮图依赖）；product/buy isQuick 直跳结算需补 utils/buyNow，超出本批范围。

## 2026-12-17 uniapp H5 样式名错位一档全修（96 处 + 8 个无定义类名）

### 变更

- **引用改回本页定义**【原版有】：类名收敛时 SCSS 定义按各页前缀改对、TSX 引用却统一成别页前缀的一档真炸点 96 处全修——发票/账户/售后/支付固定底栏与占位、海报离屏画布、表单行/输入框、按钮区/空态/吸顶、line2 两行截断家族（恢复全局 `.line2`）等，引用改回本页已定义的同后缀类。
- **无定义类名补齐**【原版有】：`cart-line2/cart-jump-line2` 改全局 `line2`；商户入驻 `icon-arrowright/icon-info` 改 iconfont 已有字形 `icon-youjiantou/icon-information`（userCertification 边框箭头补偿保留）；批发命中价 `head-price-primary`、秒杀倒计时 `tig-countdown__splitor`、购物车空态 `cart-empty-text`、分销吸顶 `salesman-*-sticky` 补本页定义；文章 `article-center--with-tabs` 改本页展开名；主头部抽屉空 `left-icon` 死节点删除；商详加购飞入动画孤儿样式 `animation/index.scss` 补 import 并改唯一类名 `product-animation-*`；搜索页死类名 `productSort` 摘除。中置信/待人工附录未盲修。

## 2026-12-17 pc-astryx 首页装修渲染与契约对齐

### 变更

- **首页装修 Astryx 渲染器**【我方新增】：同 home/home/pcIndex 数据，新链 kebab 与旧链 camelCase 主要模块（hero/banner/图片广告/快捷导航/分类导航/标题/公告/分割/留白/秒杀/优惠券/商品组/推荐/分类商品）渲染，未知模块降级隐藏；选品按 productSelectType 取数，picLink 路径解析。分类页改 common/pc/getCatFloor，导航改 common/pc/getNav mainNav 形状，订单列表参数按 pc-semi Tab 映射。

## 2026-12-17 pc-astryx 二三期门面与交易链

### 变更

- **门面与交易链复刻**【我方新增】：搜索（search/search/getProduct）、分类、商详（规格匹配 skuData、加购/立即购买）、购物车（勾选同步 updateCheck、改量、删除、去结算）、结算（check/index、地址、submit 幂等键）、收银台（pay/index、create、codeUrl 扫码轮询）、登录（CSRF + user/login/signin、token 双写 localStorage+Cookie）、会员订单/地址/优惠券。接口口径同 pc-semi，后端零改动。

## 2026-12-17 pc-astryx 一期骨架（Astryx 版 PC 并行新端）

### 变更

- **新建 pc-astryx/**【我方新增】：仓库根与 pc-semi/admin-semi/uniapp-react 并列，Next.js 15 + React 19 + Meta Astryx（@astryxdesign/core 锁 0.7.16、neutral 主题、预编译 CSS）。顶栏/导航/页脚骨架、接口层按 pc-semi api/client-api 口径移植（服务端 PC_API_BASE 直连、浏览器同域 /api、信封 code/msg/data、token 同键 accessToken）、登录态顶栏切换。后端零改动共用 /api 与装修数据。
- **构建链**【我方新增】：新增 build-pc-astryx.yml 照 build-pc.yml，构建期 PC2_BASE_PATH=/pc2，精简包 + Release 资产；部署走并行子路径/独立容器 3006，不替换现网 PC。

## 2026-12-17 uniapp 礼品卡兑换页输入框占位位置修复

### 变更

- **卡号/卡密占位文字垂直居中**【原版有】：原版 uni-easyinput 内容区 90rpx 高、文字居中；我方自绘 `.input` 只给 Taro Input 外层 taro-input-core 定高 90rpx，内层 .weui-input 仅 1.47059em 高贴顶，「请输入卡号/卡密」偏在灰框上方。改唯一类名 `gift-card-exchange-input` 并 flex 居中内层，占位与输入文字落灰框正中。

## 2026-12-17 uniapp 我的拼团页空态图与背景修复

### 变更

- **固定菜单占位恢复**【原版有】：占位元素类名 `groupon-list-placeholder` 与样式定义的 `groupon-mylist-placeholder` 对不上，88rpx 占位从未生效，固定菜单压住空态图顶部、图片显示不完全；类名改回样式定义名。
- **空态背景与原版一致**【原版有】：原版空态为透明 up-empty 透出页面灰底 `#f5f5f5`；我方 EmptyBox 默认 300rpx 高白底块、且外层 `.empty-box` 与组件根类名全局撞车，整页背景出现白块。外层改唯一类名 `groupon-mylist-empty`，内层改 `height=auto`/透明背景。

## 2026-12-17 uniapp 站内信页返回键与展开收起修复

### 变更

- **返回键直达兜底**【原版有·我方改口径】：H5 返回原走 history.back()，直达/刷新进入站内信页时无站内历史，点击无反应或退出本站。navigateBack 改为页面栈大于 1 才 history.back()，只剩本页时回首页（与非 H5 空栈口径一致，全站 TigNavbar 返回同治）；返回点击区由图标扩大到整个左栏 100rpx。
- **标题/正文展开收起恢复**【原版有】：原版标题、正文各最多 2 行、超出可展开/收起、展开标记已读，时间在卡片底部行。我方标题单行截断定宽 430rpx、时间绝对定位压标题、正文无限长。改 2 行折叠 + 展开/收起按钮（展开置已读不跳转）+ 底部时间行，与原版一致。
- **空态样式本地化**【原版有】：empty-box 全局样式不随本页加载，直达空态无样式；改本页 msglog-empty-* 本地样式。

## 2026-12-17 uniapp 商家入驻主体类型页与原版对齐

### 变更

- **确认按钮恢复原版组件形态**【原版有】：原版用 `tig-button`（up-button circle 胶囊、normal 80rpx 高、全宽、主题色），我方误用 `TigButton2` 小方钮（8rpx 圆角、内边距撑高约 46rpx），底部固定栏内按钮明显偏矮、协议行绝对定位随之偏移。改回 `TigButton shape="circle"`，字号 28rpx 按原版 `.btn-box .btn` 保留。选项卡片（650×270rpx、选中白底/未选半透、图标+文案）、标题、个人开关显隐、协议勾选拦截、已有申请 redirect、重新申请带 id 跳转与原版逐项一致未动；卡片毛玻璃改回原版 `blur(4px)`。
- **页面裸类名改唯一前缀**【原版有·我方改口径】：`.type-title/.type-box/.icon-size/.agreement*` 原版靠 Vue scoped 隔离，我方全局 SCSS 无隔离，改 `user-merchant-enter-principal-type-*` 唯一名防撞车，形态不变。

## 2026-12-17 uniapp 地址列表页与原版对齐

### 变更

- **新增按钮固定底栏恢复**【原版有】：底栏类名误用编辑页 `address-edit-region-btn-*`，本页样式定义的是 `address-list-btn-*`，直达列表页时固定定位/主题色按钮样式未生效（先访编辑页靠 SPA CSS 不卸载才正常）；类名改回本页，按钮高改回原版 73rpx。
- **卡片标签与操作行对齐原版**【原版有】：姓名/电话/地址标签/默认/最近使用顺序与描边标签样式按原版，补「最近使用」标签；去掉原版没有的「默认地址」勾选（默认只能在新增/编辑页设置，原版口径），编辑/删除图标右对齐；超出配送范围组去掉多余标签、置灰口径与原版一致，并修复裸 `.operation` 全局灰度串扰。
- **选址与加载口径对齐原版**【原版有】：结算选址支持 `from=checkout` + `selectedAddressId` 高亮当前地址；列表一次拉取 500 条不触底分页（原版口径）。

## 2026-12-16 uniapp 分类页顶部背景色修复

### 变更

- **样式二/三根节点白底恢复**【原版有】：原版分类页 `page{background-color:#fff !important}` 整页白底，搜索栏与二级分类条（全部商品处）为透明区、透出白底。我方 index.scss 把白底挂在 `.product-cate-category-layout-{two,three}`，与样式二/三实际根类名 `product-cate-style-{two,three}-cate-category-layout-{two,three}` 对不上，白底从未生效，透明区透出全局页面灰底 `#f5f5f5`，顶部背景色与原版不一致。选择器改实际根类名（滚动条隐藏同组选择器一并修正）；搜索框本体 `#f8f8f8`、全部商品药丸 `#f6f6f6`/激活态与原版一致未动。

## 2026-12-16 uniapp 分类页商品与底部固定栏之间空白修复

### 变更

- **样式二/三根容器高去掉重复扣除的导航高**【原版有·我方改口径】：原版总高口径为导航占位 + 搜索 90rpx + 滚动区（视口 - tabbar - nav - 90rpx）+ tabbar 占位 = 一屏，商品列表底边贴住底部固定栏。我方 2026-12-16 头部固定改版把根容器定高为 `100dvh - nav - tabbar`，但 TigNavbar 的导航占位在本布局根节点内，nav 被重复扣除，商品与底部固定栏之间空出约一个导航高（97rpx）。根高改只减 tabbar（`100dvh - var(--tabbar-height)`），导航占位 + 搜索栏 + 滚动区恰好填满；海外皮肤本就只减 tabbar 不变。顺带修正搜索栏 flex 不收缩选择器为 Search 组件实际类名 `product-cate-search-search-box`。

## 2026-12-16 uniapp H5 类名撞车全量收敛 + CI 门禁

### 变更

- **裸类名撞车全量改唯一前缀**【原版有·我方改口径】：全站 458 个 SCSS 复扫，裸单类选择器在多文件定义且声明互异的撞车 122 个（购物车 `.detail`、商详 `.activity-box`、结算 `.popup-content` 三处炸点，`.btn-box` 27 文件为首的通用类，四活动标题与入驻表单同名类均在内）。116 个类按定义文件路径加唯一前缀改名（如 `cart-detail-detail`），定义、嵌套引用、className/placeholderClass 用法与测试选择器同步；第三方覆盖类（uni-/u-/van-/nut-/iconfont/tig-）与 navigator-hover 白名单保留。改后复扫 differing 裸撞车只剩白名单。
- **CI 门禁防复发**【我方新增】：新增 `uniapp-react/scripts/check-class-collisions.py`（同口径检测，npm `check:class-names`），挂入 frontend-pr-checks 的 h5 job，push/PR 触 uniapp-react 时先跑，撞车即红。

## 2026-12-16 uniapp 猜你喜欢卡片商品名缩进修复

### 变更

- **商品名与价格左缘恢复对齐**【原版有】：猜你喜欢瀑布流卡片商品名类 `.detail` 与购物车明细弹层同名，原版靠 Vue scoped 隔离、我方全局样式无隔离，购物车 `.detail` 的 `padding:0 20rpx`（及 `height:65vh`）串到商品名上，商品名比价格向后缩进 20rpx（购物车页本身含猜你喜欢、同页必串；非装修配置问题，猜你喜欢无边距配置项）。ProductItem 商品名规则收进 `.item-li` 作用域并显式 `padding:0;height:auto`，product2 同款卡片同步显式归零；卡片其余样式与原版 product-item.vue 一致（信息区 16rpx 左右留白、商品名/价格同左缘）。

## 2026-12-16 uniapp 我的订单标题看不到修复（navHeight NaN）

### 变更

- **导航高度 NaN 兜底**【原版有】：Taro H5 的 `getSystemInfoSync().statusBarHeight` 为 NaN（原版 uniapp H5 为 0），`??` 兜不住 NaN，`navHeight` 变 NaN 使 `--nav-height` 失效；订单列表页 static 导航栏高度塌 0、标题行被顶出页面上方（下拉才看得到「我的订单」）。`getSystemInfo` 对 statusBarHeight/windowWidth 做有限数兜底（NaN→0），navHeight 初值改 97rpx 防首帧塌陷；所有用 `--nav-height` 的页面同治。

## 2026-12-16 uniapp 商详优惠券入口收敛为共享组件

### 变更

- **四处紧凑条入口收敛一处**【原版有·我方改口径】：A1 普通 / A1 活动 / A3 普通 / A3 活动四处优惠券入口原各写一套（原版靠 Vue scoped 隔离同名类，我方全局样式无隔离、已因此出过入口撑满事故），现收敛为共享组件 `productCouponEntry`（唯一类名 `pd-coupon-entry-*`，样式只此一处，variant 区分四处位置/券名色），形态紧凑灰条不变，点击仍开共享优惠券弹层；A2 活动卡形态不同保留单独。

## 2026-12-16 uniapp 商详活动态优惠券入口巨大空白框修复

### 变更

- **秒杀等活动态优惠券入口恢复紧凑灰条**【原版有】：A1 活动态（秒杀/折扣/拼团/周期购/次卡/预售/活动背景）优惠券入口内层与优惠券弹层共用类名 `coupon-content`，弹层规则 `height:60vh` + 纵列 flex 未被入口规则覆盖，入口被撑成巨大空白框、券名居中偏下、「更多优惠券」被挤出。入口三类名改唯一名 `vortmall-presale-coupon-bar/title/more` 并显式 `flex-direction:row;height:auto`，形态与普通商品紧凑条（券名 + 更多优惠券>）一致；弹层本身不动。

## 2026-12-16 字段命名全修：后端出参对齐原版 camelCase（确证4+潜伏2+O2O 11处）

### 变更

- **商品评价 / 订单评价页**【原版有】：`getCommentList` 改走现成 `CommentVO` 链（星级/时间/标签/晒图/回复展开恢复，含匿名脱敏与评价开关守卫，排序按 Java 口径）；`user/comment/detail` 平铺 `OrderVO` 并回填 `commentInfo/isShowed`（商品名/图/规格与提交 id 恢复）；PC 商详评价改读 `commentRank/showPics`。
- **店铺街/搜索店铺卡、收藏店铺、店铺详情内嵌商品**【原版有】：内嵌 Product 实体 snake 出参改共享 camel 序列化包装（图/价/点击 id 恢复，PC 店铺街与收藏店铺同治）；收藏店铺与店铺街补 `tipNames` 真实回填。
- **分销素材分类**【原版有】：public 分类与素材内嵌分类改现成 camel VO（tab 名/点击 id、admin 素材列表分类列恢复；`addTime` 为格式化字符串，H5 不读）。
- **商品可用性**【原版有】：`data` 改原版所选 SKU 规格对 `[{name,value,attrPicThumb}]` 并补 `sku` camel 对象（原为全 SKU snake 数组、无消费者）。
- **O2O 十一处**【原版有·我方改口径】：自提模板改数组摊平（自提时段生效）；混合配送选项接真实勾选购物车（弹窗可出）；门店搜索卡 `shopTitle/address/hitProductCount/collectShop/tipNames/shopStarNum` 补齐；同城/上门强制拍照字段补齐并前端改读对齐名；IP 定位去掉无数据源的 centor 硬要求（有 regionId 即应用、不伪造坐标）；结算自提点/配送商品改 camel 子集（自提点可选、弹窗图与勾选联动）；自提联系人改 PageResult 形状；预约库存日历改 `dateStockList` 时段形状（enable 以可用库存判定，表无启停列）；骑手详情/列表补地区名与服务费、买家进度补取消原因、已取消页签与计数、结算同城/上门配送规则 `storeShippingRule` 按店组装。

## 2026-12-16 admin 授权信息弹窗底部留白加大

### 变更

- **授权码与弹窗下边缘保持合理距离**【我方新增组件的样式修复，原版无此弹窗】：用户实测 build141 授权弹窗高度仍可再高、授权码贴近下边缘。弹窗正文底部留白由 4px 加大到 24px，弹窗按实际高度撑开，授权码块与下边缘不再贴边；字段与授权判定口径不变。

## 2026-12-16 admin 授权信息弹窗高度续修：实例标识不再被遮

### 变更

- **授权弹窗自适应高度 + 正文滚动**【我方新增组件的样式修复，原版无此弹窗】：用户实测右上角授权信息弹窗高度不够、底部实例标识 UUID 被遮住。弹窗内容改按实际高度撑开、最高 `calc(100dvh - 32px)`；正文区设为 flex 列唯一可收缩项（`flex:1 1 auto` + `min-height:0` + `overflow-y:auto`），超出时内部滚动而非被容器裁掉；滚动内容底部留白，实例标识代码块最小高 42px、文本 flex 收缩，UUID 与复制图标完整可见可复制。字段与授权判定口径不变。

## 2026-12-16 uniapp 商详优惠券领取按钮过宽修复

### 变更

- **「马上领」按钮贴合文字宽度**【原版有】：按钮原为无宽度约束的块级 flex View，宽度靠父级 flex 收缩决定，右栏被拉伸时按钮跟着变宽（原版 tig-button/up-button normal 是 padding 撑宽的胶囊钮）。内联样式与 SCSS 双处加 width:fit-content + min-width:140rpx + white-space:nowrap + flex-shrink:0；券卡左右栏补 box-sizing:border-box 与 min-width:0，60%/40% 为真实占比、左侧长券名不再挤压右栏。

## 2026-12-16 uniapp 商详优惠券弹层底部遮挡修复

### 变更

- **「我知道了」不再盖住最后一张券**【原版有·我方改口径】：底栏原为 fixed 覆盖在滚动列表上且列表无底部留白，优惠券多时最后一张被盖住一部分。改为布局流内底栏：弹层 flex 列（标题 + 列表 flex:1 min-height:0 + 底栏 flex-shrink:0），底栏移出 ScrollView，滚到底最后一张完整可见。

## 2026-12-16 admin 顶栏消息弹窗 + 角标改红、摘新订单角标

### 变更

- **消息点击出弹窗**【原版有·我方改口径】：顶栏消息图标点击弹出消息中心面板（400px 弹窗：分类 Tab + 消息列表，点条目关弹窗跳详情页，不跳页面找消息）。触发由 custom + 手动 toggle + onClickOutSide 改为 Semi Popover click 触发受控（onVisibleChange 走原清零/重连口径），懒加载期间先出弹窗壳占位，不再点击无反应。
- **角标**【我方改口径】：新订单数字角标不再标在消息图标上（状态与橙色角标一并摘除，title 只留「消息中心」），消息图标只显消息未读数；未读角标由 Semi Badge 默认 primary 蓝改 danger 红（#fa4350，与面板/菜单未读 pill 同一红）。

## 2026-12-16 admin 顶栏右侧纯图标化

### 变更

- **顶栏右侧去掉全部文字**【我方改口径】：授权徽标、消息、播报、查看商城、切换语言、账号六入口统一纯图标，交互样式全采用播报入口口径（灰蓝 icon 22px、40px 方钮、圆角 5px、hover 浅底 #fafcff），语义靠 title 提示；消息未读角标保留，新订单改为橙色数字角标（title 含「新订单 N」），授权图标按状态着色（绿/红/灰，title 含授权状态），账号只留头像。
- **播报 icon 改小喇叭**：铃铛广播换喇叭 + 声波，全关静音斜杠变灰不变。查看商城图标常显，窄屏账号下拉里的重复「查看商城」项摘除。

## 2026-12-16 uniapp 登录成功回跳来源页补齐（直跳入口全覆盖）

### 变更

- **现状核查**【原版有】：原版回跳靠权限拦截存目标页 URL + 登录页 `?url=` 存来源，登录成功读存储回跳、无来源回首页。我方守卫（guardPage 存目标页）、handleLogin（带 `?url=` 来源含参数）、登录页存 URL、BaseLogin 成功 redirectAfterLogin 均已移植；缺口是大量入口直跳 `/pages/login/index` 未带 url（拍卖详情/我的拍卖、拼团、客服 IM、礼品卡领取、分享门控、页头登录、询价登录等），从这些页进登录成功后回首页而非原页。
- **修复**：登录页加载时来源优先级改为 `?url=` 参数 > 页面栈上一页（含参数，守卫拦截时上一页即被拦目标页）> 此前存下的 URL，统一存入 URL 供登录成功回跳，一处收敛覆盖全部直跳入口；注册/找回/绑定手机等认证流程页不作回跳目标（保留此前来源，无来源回首页，与原版一致）。currFullPath 支持取栈中上一页并过滤 Taro H5 内部 stamp 参数，回跳地址不带 stamp。

## 2026-12-16 uniapp 商详优惠券卡左侧空白修复：getCoupon snake_case 字段全映射

### 变更

- **根因**【原版有·我方改口径】：`product/product/getCoupon` 接口返回 snake_case（coupon_id/coupon_name/coupon_desc/send_type/use_end_date epoch 秒等），组件 normalizeCouponItem 只映射了金额/折扣/类型/限领几项，券名、描述、有效期、couponId 全丢——卡片左侧整块空白、领取传 id 0。原版 Java 接口返回 camelCase 故原版无此问题。
- **修复**：normalize 补全 coupon_id/name/desc/send_type/use_day/delay_day/min_order_amount/shop_id 映射，use/send 起止日期 epoch 秒格式化为 `YYYY-MM-DD HH:mm:ss`；「我知道了」底栏按钮补 flex 居中（原文字贴边）。卡片绿色为站点主题色（--tag-bg/--main-bg），按用户确认保留不改蓝。

## 2026-12-16 admin 字号与表格行高对齐原版

### 变更

- **字号**【原版有】：一级菜单 rail 13→14px、图标 17→18px，表格表头/单元格 13→14px，页签 tabs 13→14px，卡片标题 15→16px，与原版 Java admin 正文主力 14px 口径拉平（基础字号两边本同为 14px，小的是我方自有样式层下移 1px 的内容区）。
- **表格行高**【原版有】：单元格上下内边距 12→16px（原版 $table-padding 口径），行不再过矮过密；横向 8px 不变。全局样式段收敛修改，不动页面。

## 2026-12-16 admin 悬浮窗「概览」与「订单管理」左对齐修复

### 变更

- **根因**【原版有·我方改口径】：悬浮窗叶子项（概览）是 `.submenu-item`，被 admin-java-shell.css 的 Java 框架规则拉到 padding-left 2px / 40px；分组行（订单管理）不在那条规则内，仍是 styles.css 的 padding 0 10px / 36px。图标与文字左缘因此差 8px（复刻现网 CSS 量实：图标 13 vs 21、文字 41 vs 49），行高也差 4px——此前按 styles.css 单文件算的「左缘同为 34px」漏了最后加载的 java-shell 覆盖。
- **修复**：admin-java-shell.css 内把悬浮窗分组行一并拉到 Java 几何（40px、padding 0 3px 0 2px、400 字重），叶子项去掉常开栏的 margin-top 5px；复刻量实两行图标左缘同 13、文字同 41、行高同 40。

## 2026-12-16 PC pcmobile path 参数随 H5 内导航同步回写

### 变更

- **根因**【原版有·我方改口径】：原版 pcMobile 与我方旧实现都是静态 iframe，`path` 只在进页时读一次拼 iframe 地址，iframe 内 SPA 跳转从不回写父页，地址栏永远停在入口页（如 `path=/pages/index/index`），刷新/分享也回入口页。
- **修复**（pc-semi pcmobile 页）：H5 与父页同源（h5Domain 同域 `/mobile`），父页定时读 iframe 当前地址，剥 H5 部署前缀后把 `path` + 其余参数 `replaceState` 回父页 URL；不重渲染、不重载 iframe，刷新/分享可直达当前 H5 页。`src` 模式同步 `src` 全址；跨源读不到时静默跳过、保持旧行为。

## 2026-12-16 uniapp 商详「更多优惠券」弹层整屏变灰修复：zIndex 改走 Popup 属性

### 变更

- **根因**【原版有】：原版 tig-popup 的 `:z-index="999"` 传给 up-popup，遮罩与内容同层级体系；我方移植时把 `zIndex: 999` 写进 NutUI Popup 的 `style`，只压低了内容层，遮罩仍是 NutUI 默认更高层级，弹层内容被遮罩盖住——点「更多优惠券」整屏变灰、优惠券卡在灰罩下样式发暗。优惠券卡 SCSS 与原版 productCoupon.vue scoped 样式逐项一致，非卡片样式本身问题。
- **修复**：`zIndex={999}` 改走 Popup 属性（与 coupon 页规则弹层同口径），遮罩与内容层级一致；领取/「我知道了」按钮圆角 12rpx 改回原版 tig-button 默认 circle 胶囊形。

## 2026-12-16 admin 商城「概览」两形态修复：常开栏被 flex 压到 0 高 + 悬浮窗对齐

### 变更

- **根因（常开栏看不到）**：概览是无子项的叶子按钮，常开二级栏 `.submenu-list` 为 flex 纵列滚动容器；分组 div 有内容撑高不能压缩，叶子按钮因 `.submenu-item` 的 `overflow:hidden` 自动最小高为 0，商城合并订单/商品后列表超高，概览被单独 flex 压缩到 0 高。悬浮窗列表为块布局，故悬浮能看见、常开看不见，与滚动回顶无关（同类叶子项营销概览/分销概览/主题风格/客服工作台/收银工作台同受影响）。
- **修复**：`.submenu-list > *` 与 `.submenu-flyout-list > *` 一律 `flex-shrink: 0`，子项不再被压缩、列表正常滚动。
- **对齐（悬浮窗）**：叶子项原 40px 高，悬浮窗分组行 36px，高 4px 不对齐；改叶子项与分组行同几何（悬浮窗 36px、常开栏 40px + margin-top 5px + padding 0 4px 0 10px、500 字重），标签左缘两形态同为 34px（10 内边距 + 16 图标 + 8 间隔），与其他二级标题对齐。

## 2026-12-16 admin 商城「概览」二级菜单又不见修复：组内落首项回顶

### 变更

- **根因**：概览（dashboard）一直在商城组首项、未被权限过滤，语音引导条在内容区也不遮挡二级栏；build130 的回顶 effect 只监听一级组变化，人在商城组深处（二级栏已滚下）点一级「商城」落到首项概览时组不变、不回顶，概览仍在可视区上方。另非 default 布局滚动容器是二级栏外层而非列表，原回顶只重置列表。
- **修复**：effect 改监听组+页，落到组首项时列表与外层容器一并回顶，其余页把当前项滚进可视区（nearest，不打扰组内浏览位置）。

## 2026-12-16 uniapp 会员中心设置 icon 偶发超级大修复：图标尺寸抬权重

### 变更

- **根因**：会员中心 userInfo 装修模块右上角「设置」图标（现网装修配了自定义图标图，走 TigImage）尺寸类 `.dec-user-info__shortcut-icon{32rpx}` 与 TigImage 根节点 `.base-image-box{width/height:100%}` 同为单类选择器同权重，胜负取决于 CSS chunk 加载顺序（进入路径不同顺序不同）；顺序不利时 100% 胜出，图标撑满整行变得超级大，pcmobile 嵌入时最显眼。无自定义图时走 iconfont 28rpx 不受影响，故偶发。
- **修复**：userInfo 设置/签到图标、userInfo3 设置/通知图标、orderEntry/orderEntryV2 订单入口图标（同类缺陷全扫）改后代选择器抬权重并 `flex-shrink:0`，尺寸与加载顺序无关。

## 2026-12-16 admin 语音播报样式对齐原版：引导条 + 顶栏入口

### 变更

- **引导条**【原版有】：由扁黄条（#fffbe6、仅下边框、36px 行高、只在首页、喇叭图标、按钮序 不再提醒/立即开启/暂不）对齐原版浅橙圆角卡片条（底 #ffefe6、边 #ffe6d7、圆角 6px、最小高 52px、内边距 13×20px、14px 文案、橙色 #ed6a18 麦克风图标）；按钮序改 不再提醒 / 暂不（白底描边）→ 立即开启（主色实心最右），窄屏按钮换第二行靠右；显示范围由只首页改全站页面，位于页面标签栏下方、与内容卡左右对齐。
- **顶栏入口**【原版有】：Semi 喇叭按钮改原版铃铛广播 SVG（22px）+「播报」，灰蓝字 #788d9b、高 40px、圆角 5px、hover 浅底 #fafcff；全部播报开关关闭时换带斜杠静音图标并变浅灰 #b6becc；窄屏只留图标（沿用 .topbar-text-btn 1280px 断点）。功能增量（待审核退款类、记录角标等）不在本批。

## 2026-12-16 admin TDK 独立三级入口「TDK与分享」+ 页面卡片现代化

### 变更

- **菜单**【我方改口径，用户令】：TDK 模板与分享设置原埋在「设置 › SEO › SEO设置」页下方（体量比 SEO设置本体两个链接开关大得多，查找路径不通），现独立为三级入口「TDK与分享」（短名，用户令优化长名）与 SEO设置并列；SEO设置只留链接开关。新增 key `seoTdkManage`，菜单/预加载/knownPages/页面标题登记齐。
- **页面**：SeoTemplateEditor 从 seoSettings 页拆出独立成页，接口不变（`/setting/seo/templates` 读写、`/setting/seo/preview` 预览，不动后端）；接入 AdminPage 基座，卡片现代化：基础分享卡（网站名称/默认分享图双列 + 分享图预览）、模板卡（五类页签、变量 pill 标签）、搜索结果与分享卡片双预览、长度进度提示。

## 2026-12-16 uniapp 删除旧版商详 productV1，全部到新商详

### 变更

- **删除**【原版有·我方改口径，用户令】：原版新旧商详双页并存（`pages/product` + `pages/productV1`），我方此前照原版保留旧版整套（index/comment/consult/groupBuying 及 src 组件共 26 文件，站内无入口）。现整套删除，`app.config.ts` 摘除 4 条 productV1 路由注册，商详只剩新版一套。
- **旧链接改写**：全仓扫 productV1 引用，站内跳转无一处写旧路由（仅路由注册与注释）；存量装修自定义链接/站内信等数据若写旧路由，由链接中央格式化 `urlFormat` 整段改写 `pages/productV1/` → `pages/product/`（新商详有同名 comment/consult/groupBuying 子页，商品参数透传），不留兼容页。

## 2026-12-16 uniapp 商详闪切修复：装修配置纳入 loading 闸

### 变更

- **根因**【原版有】：商详风格（A1/A2/A3）只来自装修接口（pageType=8），原版与我方均为异步拉取不等、loading 闸只等详情+规格双闸；装修接口慢于双闸时首帧先按兜底风格（非跨境 A2）渲染，配置到达后切到 admin 设置的风格（现网 A1），形成闪切。原版环境装修接口快、闪切被遮罩盖住，现网装修接口约 320–520ms 慢于详情，竞态暴露。
- **修复**【原版有·我方改口径，用户选推荐方案】：`fetchDecorateConfig` 完成（成功或失败都算，失败走 catch 兜底风格）后才允许打开 loading 闸——新增 `decorateLoaded` 状态，页面显隐与 `TigLoadingPage` 改读 `pageLoading = loadEndStatus || !decorateLoaded`。风格决策口径不变，代价为 loading 最多多等装修接口时长。

## 2026-12-16 uniapp 分类页头部固定：搜索栏+分类栏不随页滚动

### 变更

- **核对结论**【原版有·我方改口径】：现网分类页为样式三（cateCenterV2 styleType=3），原版样式二/三结构为搜索栏在滚动盒外、横向分类栏（SelectCate）在商品列表滚动区上方，靠 JS 算高（windowHeight - tabbar - nav - 搜索 90rpx）定高；我方移植同构，但 JS windowHeight 在 H5 地址栏收放/pcMobile 嵌入时大于实际可视高，整页多出可滚距离，搜索栏与分类栏随整页滚动被顶走。样式一搜索条与左栏本为 fixed，不受影响。
- **修复**：样式二/三改 CSS 视口高定高 flex 列（100dvh，100vh 兜底；国内减 nav+tabbar、海外减 tabbar），搜索栏与分类栏 flex 不收缩固定在头部，scroll-box/list-content 改 flex 占满剩余高，只有左侧菜单与商品列表盒内滚动，并加 overscroll-behavior 防滚动链传到整页；删 JS 内联算高（height prop 保留兼容父级传参）。

## 2026-12-16 admin 商城「概览」二级菜单恢复可见：二级栏切组回顶

### 变更

- **根因**：商城一级下二级菜单「概览」（`dashboard`，首项）一直在菜单树与现网包中，未被权限/模式/授权过滤；但二级栏列表 DOM 跨一级组复用、滚动位置保留且滚动条隐藏，商城合并订单/商品后二级栏变长，从滚到底的其他组切过来时「概览」被顶到可视区上方，看起来不见了。
- **修复**【我方新增口径】：AdminLayout 切换一级组时二级栏列表回顶（`submenuListRef` + effect 依赖 `activeGroup.key`），组内导航不回顶；菜单结构、key、路由不变，「概览」仍挂商城一级下首位。

## 2026-12-16 退款审核三件补齐：菜单挪位、页签角标、批量与删除

### 变更

- **菜单**【原版有】：对齐原版 v6 菜单重组（V20261127_1000）——`refundApplyManage` 从财务「退款管理」挪到商城 › 售后管理（售后申请之后）改名「退款审核」；财务「退款管理」分组去掉，交易日志改名「交易对账」，退款日志改名「退款流水」并入交易对账页签（菜单隐藏，`refundLogManage` 路由保留）。item/child key 全保留，权限过滤不变。
- **页签角标**【原版有】：退款审核页补待审核/退款中（带角标）/已退款/已拒绝/全部页签；后端补 `GET /finance/refundApply/tabCount` 与列表 `refundTab`/`keyword`（售后编号或订单编号）过滤，口径同原版 RefundApplyMapper（待审核=status 0 且非线上在途，退款中=status 1 或 status 0 且 is_online=1）。
- **批量与删除**【原版有】：页面接行删除与勾选批量删除（确认弹窗），走既有后端 `finance/refundApply/del` 与 `batch`（type=del）。

## 2026-12-16 admin 一级菜单调整：概览组改名「商城」，订单/商品并入

### 变更

- **菜单结构**【我方新增口径，用户令】：一级菜单「面板」（概览所在组，key 仍 `panel`）重命名为「商城」；原一级组「订单」「商品」取消，其二级栏整体并入商城，顺序为概览 → 订单管理 / 售后管理 → 商品管理 / 批量操作 / 库存管理 / 询价管理 / 拍卖 / 商品对接。
- item/child key 全保留，路由、权限/授权/模式过滤（均按 item key）、角标（商品询价未回复 pill 等按 child key）不变；AdminLayout `defaultOrder` 同步摘除 `product`/`order`，存量拖拽顺序中的旧 key 自动失效过滤。

## 2026-12-16 admin 补齐「营销配图」三级菜单入口及页面

### 变更

- **营销配图**：tigshop v6 菜单为 营销 › 营销样式（分组）› 营销配图（authority `promotion` › `promotionStyle` › `promotionStyleManage`），页面 `view/admin/src/views/promotion/productStyle/{List,Info}.vue`，后端 `/promotion/productStyle/*` 我方 Rust 已有。我方此前「营销样式」是二级叶子页、无三级子项，现补三级入口「营销配图」（key `promotionStyleManage`）挂 营销 › 营销样式 下，旧 `promotion2` 路由保留兼容。
- **页面字段对齐原版**：列表补配图缩略图列，活动状态改读 `activityStatus`（1 未开始/2 进行中/3 已结束）、是否开启改读 `status`、起止/创建时间按 epoch 格式化；筛选补活动名称（keyword）/活动类型/活动状态。编辑抽屉补边框图·H5背景图（styleImage，图库上传）、PC背景图（pcImage）、活动起止时间、是否开启单选、适用商品/分组/品牌 ID，详情走 `detailApi` 回填，提交经 `toPayload` 归一为后端 DTO 字段。

## 2026-12-16 admin 样式三批收敛（orgOverview 同类全站扫）

### 变更

- **第一批（同型 10 页 + 批发汇总统计卡）**【原版有·我方改口径 / 我方新增页同口径】：投流管理、购买按钮样式、配对审批、后厨出单、分销小店、外卖聚合、批发汇总、我的推广、店铺标签、店铺小程序接入 `framework/AdminPage` 基座，删自带 Title 与根 `padding:16`（标题行与外部留白归 AdminLayout，操作按钮/说明/催单徽标保留）；批发汇总统计卡 `Row/Col span=4` 改 auto-fit 等分网格，与 orgOverview 同形。
- **第二批（删重复标题）**：拍卖设置、价格显示、站点搬家、门店分布图、APP版本、系统更新、客户端发版登记、服务协议/隐私政策/售后服务（同一组件）、AI 操作日志删与布局标题行重复的自带标题，说明文字与操作保留，日志总数改为次要文本。
- **第三批（删根 padding）**：拍卖四页+代理大厅（padding:16），装修/财务/礼品卡/招商/授权/抽奖/店铺/海外/打印/促销/语音等 26 页（padding:20），selfService 资金组与直写页约 13 路由，删根 padding 消除与 `.page-content` 的双重留白；卡片内/弹窗内 padding 不动，布局外全屏页（客服工作台等）豁免。
- 数据与接口不变，纯样式收敛；基线 main `360c3704`。

## 2026-12-16 admin 左栏对齐 v6：摘「帮助与文档」、一级菜单固定 112px

### 变更

- **帮助与文档**【原版没有·我方摘除】：新版 Java admin 左侧固定栏底部无此模块（b2b2b `view/admin/src/layouts/base/lib/components/src/pageLeftMenu.vue` 一级菜单底部仅 80px 空隔，全仓无「帮助与文档」文案）；我方 AdminLayout side-footer 的帮助入口（含收起态 rail-help 与版本号）对齐摘除。
- **一级菜单宽度**【原版有】：原版 `.main-menu` 固定 112px；我方 rail 原为 max-content 自适应（随文案/角标撑宽），改回固定 112px，rail-item 内边距 12→8、间距 8→6，标签超长省略，二级菜单自适应不变。

## 2026-12-16 admin orgOverview style convergence

### Changes

- orgOverview page (our addition, federation P1) carried its own Title and padding:16 inside AdminLayout page-heading + page-content padding, causing double title and double spacing; stat cards Row span=4 x5 occupied only 20/24 columns.
- Fix: adopt framework/AdminPage base (variant=detail, loading state), drop own title/padding, stat cards auto-fit equal grid, federation settings summary via Semi Descriptions. Data and API unchanged.

## 2026-12-16 · PR #14 工作单落地 main（H5 聊天页 v6 整页移植）

### 变更

- **落地方式**：PR #14（分支 `feat/h5-im-v6` @ `6a0bf6bf`，1 提交 / 11 文件）按工作单口径将内容落到 main，未合并 PR、未关闭 PR；落地时 main 基线 `2efde00f`（PR base `38ea0e3d` 后新增 4 提交为发票/pcMobile，与本 PR 11 文件零重叠），10 文件逐 blob 对齐 PR head，本条为落地追加、PR 自带条目见下。
- **内容**：聊天页 v6 整页移植（AI 客服会话面 + 类型解析层 + 接口补全），细节见下方条目。

## 2026-12-16 · H5 聊天页 v6 整页移植（AI 客服会话面 + 新布局类体系）

### 变更

- **AI 类型与解析层**：`types/im/aiKefu.ts` 补齐 v6 全量类型（AiSession/ImMessage/AiAction/AiTypingEvent/AiCardUpdateEvent/AiAsrTicket 等）；`utils/aiChat.ts` 自 Java 661 行等价移植（normalizeAiSession/visibleChatMessages/normalizeQuickEntry/senderProfile/welcomeCardOf/orderCardOf/assetsCardOf/guessCardOf/productsCardOf/handoffCardOf/queueText/normalizeCardUpdate/normalizeTypingEvent/createAiTyping/showChatTime/formatChatTime/mergeImHistory/agentConfirmConflictCard 等），保留既有 `aiCardOf/assetsCouponUrl/splitPrice/pointsText` 兼容导出；新增 `utils/aiImage.ts`（选图校验 + 上传响应解析）。
- **AI 接口**：`api/im/im.ts` 补齐 `getAiSession / getAiOrders / handoffAi / leaveMessageAi / continueBotAi / feedbackAi / agentConfirmAi / uploadAiImage`，路径按我方后端适配（`/api/ai/*`、`/api/ai/kefu/handoff`、`cancel|refund/decide`、`user/user/uploadImg`），`getAiOrders` 归一 `{ list }`。
- **聊天页（`pages/im/index.tsx + index.scss`）**：按 Java v6 新布局类体系（`chat-page/chat-head/chat-nav/chat-main/message-scroll/chat-item/msg-row/msg-body/msg-bubble/chat-footer/chat-input-bar/chat-plugin`）整页重写，支持小T接待会话、欢迎卡/猜你想问/快捷入口/服务时间条、正在回复三点、卡片消息与气泡按钮、没人在线留言/继续问小T、代办确认、待发图片（先传后发）、视频进度占位、语音输入（沿用整段上传转写）、新消息浮标、编辑态已读/未读；样式自 Java v6 style 换算（px→2rpx）。
- **后端消息适配**：Rust 消息（小T `extend.ai` 无 `senderType`、卡片落 `content.card`、数值 `sendTime`、简化 `aiTyping {typing}`、`aiCardUpdate` 无 `shopId`、代办回执无 `order`/`status=submitted`）在页面/接口层归一为 v6 口径。
- **Rust 补口**：`ContentVO` 增加 `card` 字段（skip_serializing_if none），避免消息列表/发送回执序列化丢弃 AI 卡片。
- **组件更新**：`AiFeedback` 默认直连 `feedbackAi`（不再要求父级注入 onRate）；`OrderPicker` 改走新 `getAiOrders`；`renderTextWithEmoji.ts` 补 `messageText`（人工旧 HTML 转纯文本）。
- **校验**：`tsc --noEmit` 全绿；SCSS dart-sass 编译通过（本地 node_modules 缺 SWC 原生绑定，H5 build 交由 CI 验证）。

## 2026-12-16 · PR #13 工作单落地 main（H5 样式对齐 + 批发 UI 八批）

### 变更

- **落地方式**：PR #13（分支 `fix/h5-style-parity` @ `0689385e`，12 提交 / 160 文件）按工作单口径将内容落到 main，未合并 PR、未关闭 PR；main 基线 `5b66942e` 与 PR base 一致，160 文件逐 blob 对齐 PR head，仅本条 CHANGELOG 为落地追加。
- **内容**【原版有】：uniapp-react 样式对齐 Java uniapp（px/rpx 单位换算修正 + 缺失规则补齐）、storeSearchCard 移植、bannerA2 频道跟随、批发 UI 第一至八批；细节见下方各批条目。批发 C 端接口 `wholesale/me`、`wholesale/product/buyRule` 后端 main 已有。

## 2026-12-16 · H5 批发 UI 第八批（购物车批发行接线 + 结算门禁）

### 变更

- **`hooks/useWholesaleCart.ts`**（自 Java `hooks/useWholesaleCart.ts` 等价移植）：`isWholesaleLine(line)` 以稳定字段 `wholesaleScope` 判定批发行（不用 `isWholesaleLine` 动态字段）；`validateCheckout(checkedLines)` 本地校验倍数（`isMultipleValid`，SKU 维度用行 moq、SPU 维度单行时用 moq）+ 起批量（`isMoqMet`，dimension=1 按 productId 合计），返回首条提示或 null，不读后端 `wholesaleHint`。
- **购物车页（`pages/cart/index.tsx`）**：`isRetailLine` 改为批发行返回 false；`cart-num-box` 内批发行渲染 `WholesaleCartStepper`（`multiple=wholesaleMultiple`、`moq=wholesaleMoqDimension===2 ? wholesaleMoq : 0`、`max=stock`、禁用同零售行、改量走 `updateCartItem`、减到 0 走 `handleDel`）；`executeCheckout` 在勾选校验后、预售校验前接入 `validateCheckout(getSelectedGoods())`，不通过 toast 返回。
- **校验**：`tsc --noEmit` 全绿。

## 2026-12-16 · H5 批发 UI 第七批（优惠券详情页批发价 + WholesaleListSpec 宿主）

### 变更

- **`pages/coupon/detail.tsx`**：商品行命中 `isWholesaleCard(item)` 时价格改渲染 `firstWholesalePrice`（否则原 `item.price`）；`handleBuy` 批发卡不设零售 `productId`，改设 `wholesaleProductId=cardProductId(item)` 唤起 `WholesaleListSpec`；`wholesaleLoadEnd` 收到 `wholesale:true` 调 `handleShowPopup()`，`false` 回退零售 `Specification`（`productId` 设回商品 ID）；关闭/加载完成复位 `isCheck`。
- **校验**：`tsc --noEmit` 全绿。

## 2026-12-16 · H5 批发 UI 第六批（商品卡片批发价展示）

### 变更

- **ProductItem 批发态价格区**（`uniapp-react/src/components/masonry/ProductItem.tsx + .scss`）：`firstWholesalePrice` 存在时价格行改为「批发价」标签 + 批发起价 + 「起」后缀，右侧显示「选规格」CTA（唤 `WholesaleListSpec`），隐藏零售价行与零售加购按钮；补齐 `.wholesale-pricenum/.wholesale-label/.wholesale-suffix/.wholesale-cta` 样式（自 Java `components/product/card.vue` 批发态规则平移）。
- **校验**：`tsc --noEmit` 全绿；SCSS dart-sass 编译通过。

## 2026-12-16 · H5 批发 UI 第五批（商品卡片购买按钮接入 WholesaleListSpec）

### 变更

- **ProductItem**（`uniapp-react/src/components/masonry/ProductItem.tsx`）：卡片命中批发（`isWholesaleCard`，即 `firstWholesalePrice` 存在）时，购买按钮不再走零售 `onClickBuy`，改为设置 `wholesaleProductId=cardProductId(item)` 唤起 `WholesaleListSpec` 宿主；`onLoadEnd` 按 `wholesale` 判定打开半窗（`ref.handleShowPopup()`）或回退跳商品详情；关闭时 `wholesaleProductId` 归零。
- **校验**：`tsc --noEmit` 全绿。后续剩余：购物车 `WholesaleCartStepper` 行接线、coupon/detail 与 styleThreeCate 列表页宿主、聊天页 v6、发票 v6。

## 2026-12-16 · H5 批发 UI 第四批（WholesaleSkuPopup 弹层 + 详情页/列表宿主接线）

### 变更

- **WholesaleSkuPopup**（`uniapp-react/src/components/wholesale/WholesaleSkuPopup.tsx + .scss`，自 Java 1342 行组件等价移植）：顶部商品缩略图+多档价横滑（选中命中档主题色，单档区间/多档阶梯）；前 N-1 维图块标签选择（首维选项已选角标）；末维 SKU 列表（缩略图已选角标、当前档单价、库存文案、WholesaleStepper 步进）；实时合计「已选 K 款 J 个 / 商品金额」（`product/product/getProductAmount` 防抖 200ms）；命中档判定混批总额或当前 SKU 数量；`display-change` 广播展示模型给详情页价表；本地校验起批量/倍数（`isMoqMet`/`isMultipleValid`，错误码 5300 段不带 `[错误]` 前缀）；加车 `cart/cart/addToCart` 一次带 `skuItem` 数组 + 刷新角标 + `add-success`；`listMode` 双按钮（批量加车/立即购买），详情态单确定（`handleShowPopup(isQuick)` 决定）。
- **立即购买口径差异（已标注）**：React 结算页尚无 Java v6 的 `buyNow` query 体系，弹层立即购买沿用现网 `components/product/buy` 的 `isQuick: 1` 加车 + `/pages/order/check?flowType=` 跳转。
- **WholesaleListSpec**（`components/wholesale/WholesaleListSpec.tsx`）：列表页宿主，`productId` 变更拉详情；无 `wholesalePriceList` 时 `onLoadEnd({ wholesale: false })` 供回退零售。
- **商品详情页切换**（`pages/product/index.tsx`）：批发态唤起 `WholesaleSkuPopup`（规格/开团入口短路批发弹层）、价表传 `wholesaleDisplayModel`（随弹层选中规格联动）；移除上一批「零售规格弹层兜底」，恢复 `!isWholesaleMode` 互斥。
- **校验**：`tsc --noEmit` 全绿；弹层 SCSS dart-sass 编译通过。

## 2026-12-16 · H5 批发 UI 第三批（数量核心 + WholesaleStepper / WholesaleCartStepper）

### 变更

- **数量核心**（`uniapp-react/src/utils/wholesaleQuantity.ts`，自 Java `hooks/useWholesaleQuantity.ts` 等价移植为纯函数）：`stepOf / snapToValid / plusTarget / minusTarget / normalize / plusTargetWithMoq / minusTargetWithMoq / normalizeWithMoq / isMultipleValid / isMoqMet`（合法值 {0}∪{multiple 倍数}，带起批量时 {0}∪{moq}∪{≥moq 倍数}）。
- **WholesaleStepper**（`components/wholesale/WholesaleStepper.tsx + .scss`）：`value/moq/jumpToMoq/multiple/max/disabled/onChangeValue/onChange`；聚焦本地文本不即时回传、失焦静默吸附后 emit；+ 无合法值 toast「库存不足」；+ 图标以文本 + 颜色替代 uni-icons。
- **WholesaleCartStepper**（`components/wholesale/WholesaleCartStepper.tsx + .scss`）：复用 `.tig-number-step` 外观（静态图路径按 `src/static/images/common/*` 换算）；步长=multiple、先吸附后步进；减到 0 / 手输 0 触发 `onDelete`，减号在只剩一个步长时显示删除图标；到上限禁用加号。
- **校验**：`tsc --noEmit` 全绿；两份 SCSS dart-sass 编译通过；静态图资源已核对存在。下批：`WholesaleSkuPopup` 本体（1342 行）+ `WholesaleListSpec` 宿主 + 商品页规格入口切换。

## 2026-12-16 · H5 批发 UI 第二批（useWholesale + 商品详情页批发价接入）

### 变更

- **`utils/wholesale.ts`**（节选）：`getRepresentativeMoq`（未配置/0 返回 0，阶梯表回退档位门槛）。
- **`pages/product/composables/useWholesale.ts`**（自 Java 143 行组合式等价移植，Vue ref → React state）：`wholesalePriceList / wholesaleProductPriceMode / wholesaleDisplayModel / wholesaleBuyRule / wholesaleBuyRuleLoaded / isWholesaleMode(=showWholesale && priceList 非空) / wholesaleRetailMax（各 SKU 零售价最高，无 SKU 回落 SPU） / wholesaleMoq / populate(从详情原始响应落地批发字段) / loadWholesaleBuyRule(防并发、失败也置 loaded)`；进页 `loadIdentity()`，批发态就绪自动补拉起批规则（兼容详情/身份返回乱序）。
- **商品详情页接线**（`pages/product/index.tsx`）：`onDetailLoaded` 经 ref 调 `populate(result)`；`isWholesaleMode` 由恒 false 改为动态；批发态在 `productDetail-content` 头部渲染 `.wholesale-price-block`（阶梯表 `v-if loaded` + 非海外版商品名，复用既有 SCSS）；页面既有 `!isWholesaleMode` 条件（标题价格、优惠/活动位等）随之自动生效。
- **临时兜底**：`WholesaleSkuPopup` 未移植前，规格弹层保持挂载（不隐藏），点击加购/立即购买仍走零售规格流程，避免批发态下单入口无响应；弹层批次完成后按 Java 口径改回互斥。
- **校验**：`tsc --noEmit` 全绿。

## 2026-12-16 · H5 批发 UI 第一批（身份/起批/报价 API + 批发价阶梯表组件）

### 变更

- **类型与接口**（`uniapp-react/src/types/wholesale/{buyRule,identity,price}.d.ts` + `api/wholesale/{me,product}.ts`，自 Java uniapp 等价移植）：`GET /wholesale/me`（noSkipLogin，未登录返回 isWholesaler=false）、`GET /wholesale/product/buyRule`（仅起批规则）；对应 Rust 后端 `/api/wholesale/me`、`/api/wholesale/product/buyRule` 已实现。
- **批发身份 store**（`store/wholesale.ts`，Pinia→zustand）：`identity / identityLoaded / showWholesale(= globalEnabled && isWholesaler) / loadIdentity(带缓存+并发复用) / reset`，与零售 user store 独立。
- **WholesalePriceTable**（`components/wholesale/WholesalePriceTable.tsx + .scss`，自 Java 297 行组件等价移植）：生效阶梯选择（当前等级优先→通用 gradeId=0→兜底）、同 tierMinQty 取最低价、SKU 过滤（selectedSkuId 保留该 SKU+通用）、单档区间（零售价 ≥ 阶梯价才作上界）、数量文案（moq 首档「N件起批」/ 中间 a~b-1件 / 末档 ≥a件 / 单档 N件）、多档横向滚动条；支持外部 `model`（弹层广播）优先。
- **校验**：`tsc --noEmit` 全绿；新 SCSS dart-sass 编译通过。后续批次：WholesaleSkuPopup（1342 行）、WholesaleStepper/WholesaleListSpec/WholesaleCartStepper、`useWholesale` 组合式与商品详情页接线。

## 2026-12-16 · H5 首焦轮播A2「跟随频道栏」补齐（装修模块唯一功能级缺口）

### 变更

- **频道配色工具**（`uniapp-react/src/utils/channelColor.ts` 新增，自 Java `hooks/useDecorateChannel.ts` 纯函数移植）：`solidColor / mixWhite / mixColor / withAlpha / channelBarEnd / channelBarEdge / channelFadeBackground / normalizeGradientAngle`。
- **首页频道上下文**（`pages/index/index.tsx`）：开启分频道时按 `channel.colorType`（自定义频道色 / 主题 `--general`）解析当前频道栏色、结束色、渐变角度与底边色（频道栏行高 92 设计稿 rpx 换算设备 px），组装 `channelContext` 经 `DecorateModules` 下发给各模块（新增 `channelKey/channelBarColor/channelBarEdge/channelPageBg/isFirstVisible` 五个可选 props，非首页/未分频道不传）。
- **bannerA2 跟随频道栏**（`pages/customPage/modules/bannerA2/index.tsx + index.scss`）：分频道首页、模块为该频道首个可见模块、且未配模糊背景（`bgType !== 1`）时：根节点加 `.bannerA2--channel` 并绘制「频道栏底边色 → 页面背景」220rpx 渐变带（斜角渐变按 Java 双层渐变口径），`.banner-bg` 隐藏（`visibility:hidden`，保留图片 load 测比例）、不画 `.bg-gradient`、`.bar` 透明底 + 0.2s 过渡。非频道/非首块/模糊模式行为不变。
- **校验**：`tsc --noEmit` 全绿；bannerA2 SCSS dart-sass 编译通过。

## 2026-12-16 · 装修模块样式逐项核对（65 个模块）+ catNav 吸顶搜索行补齐

### 变更

- **逐模块核对**：按注册表 65 个主模块（+ 10 个别名、1 个 catNavSticky 变体）对 Java v6 uniapp 逐个比对样式规则（选择器+规范化声明，Java 物理 px 折 2×rpx、等价 rgba 归一）：customPage/modules 47 个有 Java 同目录对照 + 9 个会员模块对照 `pages/member/components/decorate/*`（userInfo3 为类名前缀 `dec-user-info-v3 ↔ dec-user-info` 改名，归一化后 471 行样式等价）；其余 11 个（account/article/categoryNavA3/imageAd2/mixedNotice/orderEntryV2/product2/searchBar2/seckill2/storeNav/storeOrderCard）Java v6.0.1-beta 无对应实现，无对照基准。核对结论：除下面一条外，剩余差异均为有意改名隔离（`.main→.noticea2-main/.combo-main/.countdown-mod`）、组件替换（iconfont→IconPark、navigator→View、TigImage 撑满）、UX 圆角/热区收敛、或 Java 专属条件编译（`#ifdef MP` 150rpx 截断等）。
- **修复 catNav 吸顶搜索行宽度**：`catNav/index.scss` 补 `.module-cat_nav .catNav-warp.fixed .search-lang-box { width: 100% }`（原 sticky.vue 有；React 缺该条，吸顶时搜索行容器作为 flex 子项收缩不到剩余宽度）。

## 2026-12-16 · H5 门店聚合搜索卡片正式移植（storeSearchCard 占位 → 原版实现）

### 变更

- **背景**：`pages/search/result.tsx` 的门店聚合搜索分支（`isStoreStyle`）与 `/o2o/storeSearch/getStoreProduct` 接口均已接好，但 `components/storeSearchCard/index.tsx` 一直是 `return null` 占位（TODO B2-1b），导致门店聚合搜索结果页门店卡片与商品横滑整块为空；Rust 后端 `/o2o/storeSearch/getStoreProduct` 已实现。
- **组件实现**（`uniapp-react/src/components/storeSearchCard/index.tsx` + 新增 `index.scss`，自 Java `components/storeSearchCard/index.vue` 等价移植）：门店头部（门店标签 `store/tag-bg.png` 背景、标题装修色/字号/字重、关注/已关注按钮走 `shop/shop/collect` 并 `Taro.eventCenter.trigger("shopCollectionChanged")`、评分 `formatPadZero` 默认 5.0、起送价/配送费/免配送费、距离 m/km、`showRangeTag` 超出配送范围）；商品横滑（`pickPic`、名称 1/2 行、`FormatPrice` 价格三档字号）。装修配置 px 值按项目口径 ×2 转 rpx；`bare`/`manageListGap`/`applyCardStyle` 同原版；TigImage 根节点自带 100% 撑满，无需 `:deep(uni-tig-image)`。
- **校验**：完整 `tsc --noEmit` 通过（含 result.tsx 调用点 props 对齐）；新增 SCSS dart-sass 编译通过。

## 2026-12-16 · H5 样式与 Java uniapp 对齐（px/rpx 单位修正 + 缺失规则补齐）

### 变更

- **px/rpx 单位口径修正【重要】**：Taro 4（`postcss-pxtransform`，`designWidth: 750`）下 H5/小程序的源码 `1px ≡ 1rpx`（同一 rem 换算系数），而 Java uni-app 源码里的 `px` 是真实物理像素。逐文件比对 Java 对应文件后，把 React 端照抄 Java `px` 原值的声明统一换算为 2 倍 `rpx`（如 `8px → 16rpx`、`12px 14px → 24rpx 28rpx`、`calc(... - 64px)` 内同步换算）：第一批 87 文件 438 条，第二批按类名重叠补捞 31 文件 93 条，两批合计 **118 文件 531 条声明**（与规则补齐合并后共改动 127 个 SCSS）。修正前这批规则在 H5/小程序里整体缩小 50%（AI 客服卡片群、分销、商家入驻表单、商品标题区、售后退款、认证页、上传、主头部等受影响最明显）。
- **缺失样式规则补齐**：按「Java 页面/组件 `<style>` ↔ React 同路径 SCSS（含子目录与 tsx 引入的共享 SCSS）」逐条比对（规则=选择器+规范化声明，Java `px` 先折 2×rpx，跳过 v-bind/:deep/uview 专属/标签选择器，要求类名在对应 React tsx 中真实存在、且同选择器同属性无既存定义以免覆盖我方 UX 调整），补回 23 文件 61 组规则块：会员中心（`.member` 徽标等）、售后协商、聊天页（`.chat-item+`/`.chat-round-btn`/`.message-image`）、登录页 footer-row、购物车/购物车跳转（`.check-item` 内边距/居中、`.product-style-border`、`.cart-row-invalid`）、确认订单卡片右价位对齐（`StoreCardStore`/`ProductItem`）、消息中心、地址列表选中/禁用态、分销列表/分享卡/等级页、礼品卡订单与导航、确认页/发票信息字号、装修模块（bannerA2 bar 过渡、productA1 划线价）。通用短选择器（`.store`/`.user`/`.name`）按页面根类收敛为后代选择器，避免去 scoped 后全局串味。
- **校验**：改动 127 个 SCSS 全部经 dart-sass 1.107 编译通过；未改动任何 TSX/接口/业务逻辑，CI 走 frontend-pr-checks 的 H5 typecheck+build。

## 2026-12-15 · PC 首页提示页缓存缺陷修复（渲染前健康探活）

### 变更

- **探活修复【我方新增】**：五端提示页部署后停后端实测发现 PC 默认中文首页始终出旧缓存首页、提示页不触发——装修 fetch 挂 Next Data Cache（revalidate:60），后端挂时 stale-while-revalidate 供旧缓存、fetch 不抛错，`ApiUnavailableError` 永不命中（未缓存的 /en 路径可正确出提示页）。修复：正式模式首页渲染前加 no-store 轻量探活 `probeApiHealth`（服务端直连 `PC_API_BASE/api/health`，2 秒超时，网络失败/超时/非 2xx/data 非 UP 判接口不可用，口径与 `ApiUnavailableError` 一致），不通整页渲染 `ApiUnavailablePage`；探活成功才走原装修取数，Data Cache 保留。预览模式不探。其它 PC 页面核查：分类/搜索/店铺/商品 SSR 取数均为 no-store，后端挂时为空态/404 形态、不靠缓存冒充正常；头部/页脚/导航/主题 300s 缓存只影响外围区块，本批不扩改，清单登记待后续统一收敛。

## 2026-12-15 · PC 首页 API 不可用独立提示页

### 变更

- **PC「服务暂时不可用」整页提示【我方新增】**：用户裁定 api/adminapi 挂时出单独现代化提示页。PC 首页装修取数新增 `ApiUnavailableError` 分类（5 秒超时，网络失败/超时/HTTP 502·503·504 归接口不可达），命中且非预览模式时整页渲染 `ApiUnavailablePage`（渐变光晕+毛玻璃卡片+SVG 图标+状态点呼吸+深浅自适应，10 秒倒计时自动刷新+立即重试，无技术词）；不再切默认首页，旧提示条摘除。业务错误与数据为空保持原降级。admin/POS/H5/seller 另线。

## 2026-12-15 · H5/seller 服务不可用独立提示页

### 变更

- **API 不可用整页提示**【我方新增】：用户令「如果 adminapi 或者 api 挂了，要出一个单独的提示页面，这个提示页面要现代化」。H5（uniapp-react，/mobile/）与 seller（/seller/）请求层统一拦截不可达错误——网络失败/超时、网关 502/503/504——切全屏独立提示页；业务错误（200 + code!=0）与未登录（401）保持原处理不误伤。提示页现代化居中布局：柔和渐变+光晕、内联 SVG 图标（不用 emoji）、状态点呼吸动画，文案「服务暂时不可用 / 服务正在恢复中，请稍后再试」，10 秒倒计时自动重试探测接口（拿到业务 JSON 含 401 即视为恢复），另有「立即重试」按钮；恢复后 H5 刷新回正常、seller 回首页/登录页。提示页不依赖接口数据。H5 为 App 根部全局覆盖层（仅 TARO_ENV=h5 启用，小程序/App 不变），seller 为独立页 `pages/serviceUnavailable/index` 并入免登录白名单。部署注意：H5 包仍须 mini 树 overlay（dist/static/mini 257 文件未入库惯例不变）。

## 2026-12-15 · admin/POS「服务暂时不可用」独立提示页

### 变更

- **不可用提示页**：admin-semi 与 pos-semi 新增全屏独立提示页（现代化居中卡片、柔和渐变光晕、状态点呼吸动画、内联 SVG 图标），文案「服务暂时不可用 / 后台服务正在恢复中，请稍后再试」，10 秒自动重试倒计时 +「立即重试」按钮，探活（`/adminapi/common/csrf/create`）成功后刷新回原页面；提示页本身不依赖接口数据渲染。
- **触发口径**：请求层统一守卫（各端 `src/serviceUnavailable.ts` 的 `fetchWithUnavailableGuard`）——adminapi 请求网络失败、网关 502/503/504、超时（普通请求 30 秒，导出/上传不设超时只做状态与网络守卫）时整页接管；业务错误（4xx、业务 code 非 0、401 登录过期跳登录、双因素 5010）保持原有处理不误伤。admin 全部 api.ts 出口（登录/验证码/双因素/apiGet/apiPost/apiPut/apiDelete/导出/上传/step-up）与 POS 统一 request 均已接入。

## 2026-12-15 · 前端域名适配 shop.recy.cc 单域名子路径（PC/H5/admin/POS 重打）

### 变更

- **部署形态**【我方新增】：NexTrade 迁 1Panel 新机，单域名子路径全家桶——PC=`shop.recy.cc/`、H5=`/mobile/`、admin=`/admin/`、seller=`/seller/`、POS=`/pos/`、API 同域 `/api`（8181）+`/adminapi`（8080）反代，零新增 DNS、零跨域。DB config 的 pcDomain/h5Domain/adminDomain 须在恢复后改新地址（不在本批代码内）。
- **PC**：build-pc workflow 构建 env 改 `PC_SITE_URL=https://shop.recy.cc`、`PC_API_BASE=http://127.0.0.1:8181`、`PC_ADMIN_API_BASE=http://127.0.0.1:8080`（rewrites 构建期固化；next.config.mjs 的 /adminapi rewrite 改走 adminApiBase，未设时由 apiBase 的 :8181 推导 :8080，公网域名形态不变）；pc-semi 内 env 缺省回落域名 battery.recy.cc 全量改 shop.recy.cc；产物包新增 package.json+package-lock.json（新机先 npm ci --omit=dev，运行期 env 须与构建期一致），仍不带 node_modules。
- **admin**：vite base 改 `/admin/`（路由 ?page= 与 /adminapi 绝对路径不受影响），build-admin 打包步断言 dist/index.html 资源带 /admin/assets/ 前缀；连带修复根绝对引用——origin/?page= 跳转全量改 origin/admin/?page=、编辑器退出回 /admin/、iconpark-catalog 与 admin-assets 图改 BASE_URL 前缀、pcBuyButton.css mask 图标改 /admin/assets/。
- **写死旧域名清零**：装修编辑器 EMBED_ORIGIN、MOBILE_ROOT、H5 decoratePreview ALLOWED_ORIGINS、admin/pc 两处 FONT_BASE 全改 shop.recy.cc（同源后 postMessage 校验更简单）；admin/pos dev proxy 目标改 shop.recy.cc。全仓 sweep 后功能性写死无残留（tools/ 旧运维脚本、rust 测试夹具、placeholder 示例除外，tpl/auth 独立系统未动）。
- **POS 出包通道**【我方新增】：新增 `.github/workflows/build-pos.yml`（手动触发，Node 22，pos-semi npm ci + npm run build，base 默认 /pos/、VITE_ADMIN_URL=/admin/），产物 nextrade-pos.tgz 上传 Artifact（nextrade-pos-dist）与 Release 资产（pos-build-N），打包步断言 index.html 资源带 /pos/assets/ 前缀。此前 pos-semi 无 CI 出包通道。

## 2026-12-15 · seller 出包通道（build-seller workflow 新增）

### 变更

- **seller H5 构建 workflow**：新增 `.github/workflows/build-seller.yml`（手动触发，Node 22，`seller/` 下 `npm install --legacy-peer-deps` + `npm run build:h5`），产物 `nextrade-seller.tgz` 同时上传 Artifact（nextrade-seller-dist）与 Release 资产（seller-build-N），与 build-admin/build-h5 同形态。此前 seller 八批重构入仓后无任何 CI 出包通道、出包构建实证未做，本次为 shop.recy.cc 部署补齐。部署形态与原版 demo 一致：站点 `/seller/` 子路径（manifest h5 router base=/seller，打包步断言 index.html 资源路径带 `/seller/assets/` 前缀），API 同源 `location.origin + /adminapi/` 无写死域名。seller 无 lockfile，首次构建 npm install 生成，`^` 范围依赖版本漂移风险见 seller/BATCH8.md §7。已知外链依赖（原产物同源）：staticResource 图标走 cdn.tigshop.com/seller/、表情图 oss.tigshop.com、iconfont at.alicdn.com，部署环境须可达；login 预填已核当前 main：BaseLogin.vue username/password 均空值、无 demo 预填（BATCH2/BATCH8 记载已过时）。seller 首建实证修复：hooks/useList.ts getCurrentInstance 误从 @dcloudio/uni-app 导入（应为 vue，全仓仅此一处），已修正。产物核验再修：store/tabbar.ts 10 处与 utils/logo.ts 2 处 JS 字面量 `/static/...` 构建不加 base 前缀、/seller/ 部署下会 404，已改 `/seller/static/...`（模板 src 的 /static 由 uni 自动加前缀，不动）。

## 2026-12-13 批次三 · SEO 能力补全（TDK 模板 / 分类品牌落地 canonical sitemap / 对象级编辑 alternate 结构化 H5 注入，3 线）

### 变更

- 功能来源：SEO 专项对照审计缺口 1–8 补齐（SEO-1/SEO-2/SEO-3 三线合并）。**部署顺序硬约束：先执行迁移 090–091 再发后端**（091 商品/文章/分类 seo 列与 seo_issue 表写侧依赖新列新表；090 seoSiteName/seoShareImage/seoTemplates 种子缺行才写）。**部署前核后台 h5Domain/autoRedirect 现值**：autoRedirect 空值兜底为 1，手机 UA 访问 PC 公开页即服务端 302 到 H5，h5Domain 指向未就绪域名会跳走用户。sitemap URL 形态变化（商品 id→sn/标识形态、分类 /search?cat=→/category/*，旧链接 301 兼容），搜索引擎重新抓取期排名波动属预期。PG 基线统一 regen（连带补 068–091，5924 语句）。
- **TDK 模板域【原版有·v6.0.1】**：五类模板（商品/分类/文章/店铺/其他）变量渲染与兜底链、网站名称与默认分享图，后端模板设置/保存/预览端点 + admin 编辑面（变量点选、搜索结果预览）；PC 全站消费模板渲染，摘除 104 处写死站名后缀，根 layout title.template 统一拼站名，商品/店铺/文章对象页 absolute 渲染，og 分享图回落默认图；迁移 090。分类模板在合并时接线分类落地页（自填 seoTitle 优先、模板渲染、absolute），品牌页摘写死后缀走根模板。
- **分类/品牌真落地 + canonical + sitemap【原版有·v6.0.1】**：分类页不再 307 跳搜索，真落地消费 seoTitle/keywords/categoryDesc 与面包屑 JSON-LD，非规范形态 301 归一，未知分类/品牌真 404；品牌落地页新建；商品 id/sn/错标识/item 四形态 301 到规范形态（/product/{标识}.{sn}），metadata/JSON-LD canonical 同步，商品不存在 noindex；未知路径真 404（此前软 404）；sitemap 消费后端四源、分类品牌入列、5000/片分片 index，内链形态统一。装修模块内链散点靠 301 兜底、店铺 sitemap 1000 封顶、文章源无类型区分为明示尾巴。
- **对象级 SEO 编辑 + 内容检查落表【原版有·v6.0.1】**：商品/分类/文章 SEO 标题描述标识可编辑（检查页抽屉 + 表单控件，标识同类型判重），seo_issue 落表、重新检查全量重算（同步，v6 异步改口径），issues/indexing 改读落表；迁移 091。
- **PC↔H5 alternate + 手机跳转 + robots**：共享映射输出 alternates.media，手机 UA 服务端 302（非爬虫+可映射+autoRedirect 控制），robots 读 pcDomain、/mobile 只禁私有子路径保 alternate 可抓。
- **结构化数据补全**：商品 OG type=product、aggregateRating（有评价才出）与 BreadcrumbList，资讯 Article+面包屑+hreflang；brand/shippingDetails/returnPolicy 无数据不伪造、留数据门。
- **H5 meta 注入修复**：robots 真输出、跨页残留清除、canonical 参数白名单扩容、keywords 字段纠正、og:site_name 与 Twitter 卡镜像。

## 2026-12-13 批次二 · v6 能力补缺 12 项 + admin 座位补全 + PC 双语言缓存（5 线）

### 变更

- 功能来源：v6 全量能力对照缺失 12 项补齐（C-INV/C-MID/C-LOW）+ admin 座位补全 + PC 双语言缓存 A 方案。**部署顺序硬约束：先执行迁移 082–089 再发后端**（082 发票新列仓储 SELECT 已引用，后端与迁移必须同批先 SQL；086 商品审核队列两新列同理）。**会员权益生效前先核现网 user_rank discount 配置**：等级折扣/包邮/赠分倍率此前未消费，本批接通后存量会员下单价按配置下降，属权益本义但须先确认配置值。金财红冲未经真实网关联调，部分退款渠道红冲可能全额冲，联调确认前部分红冲建议人工入账。
- **发票全链**：已开票退款自动建红冲单（部分退款累计不超票面），金财自动红冲/人工填号入账；买家更正申请→后台审核→全额红冲自动重开；未开票可作废；归档与开票记录 CSV 导出；充值开票；发票复核；开票主体注册表（平台/店铺多主体与默认主体）；迁移 082。
- **会员权益**：统一解析服务，结算/下单套等级折扣、等级包邮、赠分倍率接通发放链；admin 只读总览与买家权益快照；迁移 083 authority 种子。商品详情/列表价未套折扣为明示尾巴。
- **多包裹一单多运单**：order_shipment 包裹表，发货建包裹、已发追加包裹，家族聚合包裹优先旧快照回落，admin/PC/H5 多包裹展示；迁移 084。部分发货保留既有拆单。
- **AI 未匹配问题池**：接待 miss 收集、忽略 30 天、解决转知识、手动合并与相似候选，admin 待补充面板；迁移 085。无 embedding 不伪造向量自动合并。
- **权限不足点名**：已登记端点无权 403 点名中文菜单/操作，未登记默认拒绝仍通用文案，不泄漏治理口径。
- **治理待办/商品审核队列**：队列四端点与 admin 审核页，治理动作在写拦截精确放行（audit/batchApprove 受限键集），治理待办注入 Dashboard；迁移 086。
- **物流接口日志/履约复核、分销临时订单只读座位**：迁移 087。
- **店铺 AI 数据/试聊、SEO 标识批量同步收尾**：四类店铺资料注入接待（库存只说有/没货），试聊预览不写会话；迁移 088。
- **供应商对账结算单、用户现金日志**：周期生成/审核入账幂等，POS 现金日志独立面；迁移 089。
- **admin 座位补全**：发票更正审核、开票主体管理两页与导出入口，AI 客服形象配置座位，邮件模板/打印日志/推送日志三页。
- **PC 双语言缓存**：非默认语言首页装修与头部恢复 60s 共享缓存（语言并入缓存键防串味），发布秒失效覆盖全部语言；默认语言与 preview 不变。

## 2026-12-13 批次 · 裁定落地 R1–R10 + 时间统一批1 + 三端样式收敛与 AI 客服组件群（19 线）

### 变更

- 功能来源：用户逐条裁定（供应商自助/授信拆腿/治理写拦截/微信发货/半径拦截/试算对齐/短信代编/佣金门禁/默认启用/费率邮箱接消费/时间统一/三端样式收敛），R1–R10、T1、U-S/U-M/U-AI、P-S/P-AI、B-AI、A-S/A-M 十九线合并。**部署顺序硬约束：先执行迁移 075–081 再发后端**（079 费率清零必须先于后端，反序有种子 10% 扣费窗口；清零覆盖运营手填值，部署前先导出 6 个费率 config 留档）。半径拦截默认生效：已配配送半径店铺超距单将被拒，部署前知会商家核半径配置（误填公里数会被误拦），不想拦先开「超距也接」。权限子角色勾选沿上批口径（新权限点未勾选端点 403）。
- **供应商本人自助**：供应商本人可改配送/取消/取消发货自己的订单，平台/商家/跨供应商仍硬拒，前端受限置灰+原因。
- **授信退款拆腿**：账期腿/现金腿分开算可退基数，纯账期单可退可取消，混合单按两腿比例分摊；迁移 075 refund_apply.credit_balance。存量已完成退款积分/额度按裁定不补，只管今后。
- **治理后端写拦截**：隐藏域全拒、只读域读放行写拒绝（审核/下架等治理动作精确放行防夹带）、越权介入三重校验，挂权限内层，拒绝留痕；迁移 076 越权权限种子。前端越权抽屉未做。
- **微信发货信息录入**：发货/改配送/充值三处触发上报，拆单分拆/虚拟商品/最多两次状态机，失败延迟补偿不阻塞主链；迁移 077。店铺独立小程序上报、退款即时重评估为后续项。
- **同城半径下单硬拦截**：超半径拒绝并明示距离，商家「超距也接」开关默认关，无定位不误拦，自提/快递不拦；迁移 078。自营门店坐标补齐后已配坐标+开溢价的存量单开始计距离溢价。
- **购物车优惠券试算对齐**：H5 试算改与结算同口径基数/范围/封顶，两面逐分一致。
- **平台代编商家短信号**：商家管理可代填代改，与商家自填同存储，代改留脱敏审计日志。
- **佣金提现门禁**：开关/方式清单后端校验，提现六字段下发修复，H5 按钱包回显；开关缺行放行防存量误关。
- **更新省略状态不启用**：管理员及同类十余处全量更新省略状态字段保持原值，状态专用端点省略报错，停用账号不再被改名保存悄悄启用。
- **平台服务费率+客服邮箱接消费**：费率快照写入侧补齐（类目加权/门店分档），结算扣费自动生效；迁移 079 清零 6 费率等值现行行为，平台重填后新单才扣。serviceEmail 接新订单/支付/售后邮件通知，未配不发。
- **时间统一批1止血**：目标口径 bigint epoch 秒；统一 now 入口收敛 92 处，时区双轨消灭，平台时区设置（默认 Asia/Shanghai，迁移 080 种子），毫秒落库 7 面改秒，API 出参统一秒，迁移 lint 进 CI 防新增乱列。存量列扩宽留后续批。
- **AI 客服组件群+后端补口**：移动端 13 组件、PC 五组件群落位，session/feedback/leaveMessage/continueBot/orders 接口与卡片下发/typing 推送补齐；迁移 081。
- **三端样式收敛**：uniapp NutUI 主题打通+全局样式补齐+个人中心/订单内联迁回 154 处；PC 工具类去重净删约 6.5k 行重复 SCSS；admin 摘 NutUI 双库、默认蓝清零、UI emoji 换 Semi、decoratePc 重复 CSS 删 20 份、Modal.confirm 104 处迁标准件、巨页内联迁回与 styles.css 首拆。

## 2026-12-13 批次 · admin 接入修复（权限登记与默认拒绝/孤儿入口/插件座位/检索登记扩容）

### 变更

- 功能来源：ADM-A/B 现场排查（新功能 admin 接入与插件座位完整性），用户批准开工；**菜单权限过滤与开关联动菜单显隐按用户裁定明确排除，本批未做**。部署顺序：先执行迁移 072/073/074 再发后端（权限种子先行；存量子角色未勾选新权限点的端点部署后将 403，须在角色管理按需勾选，超级管理员与店铺主账号 all 不受影响）。
- **权限登记补全 + 默认拒绝【我方修复·安全】**：扫描实际路由补登记 1166 条（支付凭据/AI 全域/发票/批发/线下五端点/SEO/语言币种/分销导出/顺丰/治理/IM 客服知识库为显式覆盖，合并时对账补登 AI 接待配置与顺丰状态/规格进货/改约日志五端点）；中间件查不到登记由放行改默认拒绝 403，白名单仅登录与本人自助；根级 /im 同挂权限中间件。authority 种子迁移 072 补 173 个权限名节点使角色 UI 可授权；准入清单 docs/admin-permission-admission.md 与对账测试防再漏登。
- **线下支付越权封堵【我方修复·安全】**：五端点统一作用域（平台/店铺本店/供应商仅本家 vendor_id 单、永不与自营 shop_id=0 比对，Denied fail-closed），供应商不再能看全量或登记/审核自营线下单。
- **第三方直登 TOTP step-up【原版有·v6.0.1】**：九家 OAuth/微信扫码·公众号·小程序/bind_mobile 合并/hub 联邦落既有账号统一过第二步挑战，新建账号直签，未绑定或开关关行为不变。
- **提现键名错位修复【我方修复】**：消费方改读 EP78 camelCase（admin 保存即生效）、snake_case 存量回退；线上提现子开关 onlineWithdrawEnabled 接线。
- **孤儿入口接通【原版有·各版本】**：退运费/合并开票买家入口 PC+H5（额度判定显隐、金额后端核定），admin 售后审核标识退运费单走专用端点（调低/驳回须原因）、发票列表合并标识与自动开票失败原因、订单详情成本价快照与毛利参考；顺丰同城呼叫/取消/查状态操作区与状态回显端点；供应商双模式商品进货开关/规格进货价/入库映射/选品置灰/流程筛选与供应商三菜单接通（后端强制本家作用域、买方动作对供应商关闭）；改约 admin 设置面（次数/截止可配）与订单详情改约记录，迁移 074 种子。询价已回复弹窗关闭不再重发，站内信 link 可达商品详情（PC/H5 消费 link）；汇付延迟入账硬守卫（确认通道未接通拒绝开启、支付侧不冻结，admin 冻结警告与确认路径入口，联调前不得开启）；易宝支付页签接通；订单 fund_mode 列表/详情展示。
- **插件座位补齐【原版有/我方新增·座位整理】**：整组无入口 8 组补设置面（Stripe/Xendit/Antom/YaBand/云支付五页签、会员/佣金提现两页签、售后模板页），云支付字段对齐真正被消费；假开关逐个处置（接线 8、摘除无实现 2：isOpenPscws/alipayDelayAcctEnabled），18 个仅前端开关补后端门/下发收口，汇付分账子开关 huifuProfitSharingEnabled 入判定，EP84/85 门店服务费保存不再静默丢弃；AI 客服翻译改走 langType 双通道座位（百炼源语言 prompt 自报），金财自动开票独立专区，延迟任务管理页（死信可见/重试/取消，迁移 073 权限种子）；EP 无控件 22 字段补控件（分账费率/客服邮箱/平台门店/快递100/新版会员中心），系统/废弃字段标注保持隐藏回写。
- **种子值生效明示（部署前知会运营）**：openWechatPcLogin 种子 0 接线后 PC 微信扫码将关闭，须在登录设置开启；支付宝/汇付分账子开关种子 0，已用对应渠道线上分账须先开子开关；showSendPoint 种子 5，晒图评价开始赠 5 分（原版行为恢复）。
- **检索登记扩容 + 配置日志 + i18n【原版有·v6.0.1 登记口径/我方实现】**：功能检索登记生成器从设置定义静态生成（合并重跑后设置项 526 + 页签 35 + fallback 开关锚点 182，被开关隐藏时闪开关提示绝不自动打开），校验脚本重写实跑通过；配置保存统一记结构化管理日志（只记变更字段名、敏感标注不记值）；菜单 en 缺译补齐至 0（含 AI知识库）。

## 2026-12-12 批次 · AI 客服差距补齐（自动接待/知识库/取消代办·成本守卫·多形式咨询）

### 变更

- 功能来源：对照 JAVA-B2B2B-PRO v6.0.1-beta AI 智能客服差距排查三线（AI1/AI2/AI3），逐项标签见下。部署顺序：先执行迁移 068/069/070/071 再发后端（服务器恢复后；071 图片列先于后端，070 索引顺序不敏感）。
- **AI 自动接待【原版有·v6.0.1·我方改口径】**：平台+店铺两级开关、三档接待模式（AI 优先/人工优先无人兜底/仅人工），买家进客服 AI 先答，转人工条件齐（买家要求/敏感词/退款意图/连续答不了/非文本/渠道失败），人工接入即停不抢答。改口径：存量人工会话冷却可配置（默认 30 分钟，v6 写死 2 小时且静默不接管），每次判定落 ai_reception_log 决策日志可查；humanOnly 第三档我方补齐。默认关，无 AI 配置回落人工口径。迁移 068_ai_reception。
- **AI 客服知识库【原版有·v6.0.1·我方改口径】**：平台/店铺两级条目与分组（v6 单店铺口径）、Excel 与粘贴批量导入、关键词检索（精确命中优先）注入 AI 接待/AI 帮回/AI 导购并带引用标记、命中记录可溯；接待精确命中 verbatim 原样发送不调模型。向量检索预留接口未接（无 embedding 座位，语义召回弱于 v6）；AI 帮写相似问法未做。迁移 069_ai_knowledge。
- **取消订单代办【原版有·v6.0.1】**：确认卡照退款同座位（一次性令牌、归属+状态门预检、走既有买家取消与返还链），退款/取消令牌 action 隔离防跨端点消费；PC/H5 导购入口。无新迁移。
- **AI 成本守卫【原版有·v6.0.1·我方改口径】**：平台/店铺日月 token 预算（v6 金额预算，台账无金额列改 token）+ 帮回/翻译/接待/导购分钟限流，超限 status 置灰分原因并降级转人工；转人工/退款/取消代办恒可用不被挡；接待用量 scene=reception 纳入预算聚合。迁移 070_ai_cost_guard。
- **多形式咨询 + H5 入口【原版有·v6.0.1·我方改口径】**：语音整段转写（v6 流式改 HTTP 上传）、图片理解 vision 判定，无渠道能力置灰不硬发；H5 导购转人工/退款代办入口补齐。PC 语音/图片入口、IM 看图未做。迁移 071_ai_guide_image_url。

## 2026-12-12 批次 · DB 结构整改 P0+P1（schema 治理/资金防线/业务唯一/状态 CHECK 与索引）

### 变更

- 功能来源：NexTrade 库结构自查 × v6 PG 库对照审计（表设计同构、病在结构防线与治理），用户拍板 P0+P1 进队列，DB1–DB4 四线。**部署顺序硬约束：存量预检 → 迁移 063/064/065/066/067 → 后端，不可先发后端**（新代码写 event_key 列，迁移未跑插入报错；服务器恢复后执行）。预检清单：063 文件头三组重复查询、064 对应 19 条重复预检（staging 留档 precheck_business_unique.sql 不入仓）、065/066/067 见 docs/db-structure/db4-precheck.sql；重复处置人工执行，资金/账号记录不自动删改合并，预检非零迁移 fail-closed。065 状态 CHECK 含 DO 块，须 psql 手工执行勿走 auto_migrate 分号切分执行器；067 金额扩容逐表分批低峰执行（lock_timeout 已置）。
- **schema 治理收敛【我方新增·结构治理】**：仓内 PG 基线 DDL 落地（rust/deploy/pg-baseline：baseline.sql + seed.sql 分离 + manifest），新装不再依赖生产 pg_dump；合并时已按规矩重跑 build_baseline.py 刷新至含 063–067 的全量材料（461 表/5796 语句，偏差条目 59 待生产对账销账，基线未经真 PG 执行、首次建库须真机验收；065 的 CHECK DO 块拼装进 seed 注释段，新装仍须执行迁移 065 才有约束）。迁移单轨：新变更只进 rust/migrations 编号，deploy/pg 冻结归档，sys_schema_migration 为唯一登记事实源；双 007 不改号、缺 008 不补用。schema 对账工具 tools/schema_diff.py（仓内基线 vs 生产 dump 四类差异），服务器恢复后跑对账销账。
- **资金结构防线【我方修复·结构防线】**：paylog 加 pay_sn 索引与同单同支付号部分唯一 uq_paylog_pay_sn_order（拆单复用 pay_sn 不受影响，插入冲突取回既有行幂等）；refund_sn 唯一收编正式迁移轨（原 deploy/pg 未执行文件可退役）；四张资金日志（余额/积分/现金/供应商）加 event_key 非空部分唯一，充值/退款/提现/结算佣金/订单赠分/订单取消返还/拍卖保证金等确定性事件带键且流水先行认领，重复入账在结构层被拒；人工调整等可合法重复事件留 NULL。迁移 063_funds_structure_guard。
- **业务唯一补齐【原版有·v6.0.1（lower()）/ 我方修复】**：账号 lower() 唯一（照 v6）、手机/邮箱/第三方绑定、config.biz_code、售后/优惠券/供应商提现/权限单号、商品货号店铺内、SKU 编码商品内、结算出账幂等键共 19 个部分唯一索引（空值/软删不占用）；唯一冲突返回 409 业务文案不透传 SQL 原文。statement.record_sn 与 order.out_trade_no 明示不加唯一（语义可复用/历史残留）。迁移 064_business_unique。
- **状态 CHECK + 引用索引 + 金额扩容【我方修复·结构防线】**：核心域 19 列状态 CHECK 值域（NOT VALID 先行、预检清零后 VALIDATE）；终态不可逆代码守卫 status_guard 落地店铺/会员提现 CRUD 面（updateField 绕终态门已堵）；高热引用列索引 89 + 复合 8（余 354 列二/三批清单在 docs/db-structure）；金额 198 列扩 numeric(15,2)；时间新规矩与存量转换方案成文（存量转换不施工待裁定）。迁移 065_db4_status_check / 066_db4_reference_indexes / 067_db4_amount_widen。C3 新增状态列（sf_status/sf_call_state 等）未纳入本批 CHECK，待后续补齐点名。

## 2026-12-12 批次 · 能力批 C3 + 修复批3（治理与资金模式/改约·顺丰同城·起送价/供应商双模式/双频道装修/P2 小项与邻接收口）

### 变更

- 功能来源：对照 JAVA-B2B2B-PRO v6.0.1-beta 三方审计能力批 C3 四线 + 修复批3 两线，逐项标签见下。部署顺序：先执行迁移 055/056/057/058/059/060/061/062 再发后端（服务器恢复后）；061 清理越限存量后改列类型。
- **平台治理 + O2O 资金模式【原版有·v6.0.1】**：设置→商城设置→平台模式，经营/治理双模式（治理隐藏经营菜单）与门店入账/总部统收资金模式，默认经营+门店入账行为不变；总部统收后新支付门店订单按支付快照只出经营账单、不入店铺余额、退款不扣回、门店不可新建提现，存量订单不回溯。改口径：v6 包内资金开关未接线（currentMode 硬编码）我方接线；治理可用性门与后端写路径拦截未做（仅菜单显隐）；开总部统收前须先关门店线上分账。迁移 055_platform_mode_fund。
- **预约/自提改约【原版有·v5.8.67】**：买家可改预约时间与自提时间（时段容量同事务换占、满额拒绝且旧占保留、同槽幂等），availableActions 新增 reschedule/reschedulePickup，H5 订单详情入口与弹层。改约次数上限（默认 3 次/类）与截止（原时段前 2 小时）为我方默认口径（v6 后端剥离无实证，可配置）。迁移 056_order_reschedule_log。尾巴：PC/后台/收银台改约入口未做。
- **顺丰同城骑手渠道【原版有·v5.8.67】**：carrier_type=3 渠道座位（店铺配置表、delivery_order.sf_* 列、平台配置键默认关），admin 同城配送页配置面，呼叫/取消/查状态/回调验签与幂等；未启用/无凭据呼叫返回明确关闭文案。真实联调需商户 devId/devKey 与门店开通，启用前须校准路径/字段/状态码。迁移 057_sf_city_delivery。
- **同城起送价计算口径【原版有·v5.8.63·我方改口径】**：平台同城配送设置新增起送价计算口径，1=券后金额、2=商品原价照原版，增第三档 3=现行活动价券前口径为默认，存量门槛不变；结算试算与下单校验双处同口径逐店判定。迁移 058_intra_city_min_order_amount_basis。
- **供应商双模式供货【原版有·v6.0.1】**：入驻供应商可开启门店进货（全部组织/仅所属组织），进货价与供货价分离、商品/规格双开关，采购单 flow_type 分流且恒取服务端进货价，入库商品对应关系（无映射明确报错），供应商端采购菜单；默认关闭存量不受影响。改口径：结算走既有对账→应付链，不移植 v6 订单级付款表。迁移 059_vendor_dual_supply。
- **多门店双频道装修 + 模板市场【原版有·v6.0.1】**：多门店版移动首页商城/配送双频道（编辑器双列表、页面设置频道区、整页一次保存发布、买家端频道栏切换），后端保存/发布复核频道规则；模板市场接入 PC 首页/登录/搜索按页型过滤（页型不一致拒绝导入），店铺专属模板档与双频道首页内置模板。无迁移（频道配置存装修 data JSON）。
- **修复批3-A P2 小项【原版有·v6修复移植】**：资金日志支付状态筛选口径修正（已支付=1、补已退款）；待发货列表/计数拼团过滤（待成团/失败单不计入）；供应商规格重量 numeric(10,3) 与写入校验（迁移 061）；大额赠送积分/成长值超 i32 钳制入账并告警；新店装修标题去 tig-shop 预填；收货地址同城可用标识与结算选址超距置底；以图搜 AVIF/HEIC 服务端嗅探与 OSS 转 JPG（非 OSS 明确报错、原图不直送厂商）；汇付延时分账接线（开关默认关现行口径不变，开启且满足单店/未拆单/有效子商户带 delay_acct_flag=Y，确认骨架就绪，迁移 060；联调前生产不得开启）；门店距离残留五处修复（无坐标不再恒 0 误判在范围内）；等保/第三方备案号字段与 PC 页脚展示（EP0/EP1 计数 23）。
- **修复批3-B 邻接收口【我方修复】**：客服转接接待量按店铺隔离更新；买家发消息以会话店铺落消息并补会话属主校验（他人/已删会话拒绝）；前端 isUsing 开关反转四面修正（0=启用/1=停用，客服开关 payload 键修正）；结算页优惠券试算纳入商品适用范围与下单实算同口径；积分兑换订单建单落 is_exchange_order 标记，取消/退款兑换积分返还分支生效；待结算账期订单退款恢复授信额度并扣减待结算额（台账幂等、已结算不重复恢复，迁移 062；现金腿拆分未做，纯账期单退款口径待裁定）；摘除旧令牌信任请求头兼容路径（无 typ 令牌拒绝重登，admin_type 空串脏账号发布前须订正）。

## 2026-12-12 批次 · 能力批 C2（AI 客服/退运费与开票/六家登录与百炼翻译/商家短信·SEO·分销导出·线下收款）

### 变更

- 功能来源：对照 JAVA-B2B2B-PRO v6.0.1-beta 三方审计能力批 C2 四线，逐项标签见下。部署顺序：先执行迁移 050/051/052/053/054 再发后端（服务器恢复后）；054 待审核唯一索引执行前先查存量重复待审核认款单。
- **AI 智能客服补齐【原版有·v6.0.1】**：导购转人工（落既有 IM 会话、三态回执、摘要带入）、退款代办确认卡（一次性令牌、走既有售后申请与审核口径，AI 不绕过审核不直退）、工作台 AI 帮回草稿、客服消息翻译与回复翻译预览；无 AI/翻译配置时入口置灰。改口径：帮回依据仅会话上下文（无 v6 知识库域）、翻译以火山凭据为闸（无 v6 双开关）。迁移 050_ai_kefu_agent_confirm。尾巴：取消订单代办、H5 导购入口、帮回/翻译限流未做。
- **单独退运费 + 成本价快照【原版有·v6.0.1】**：买家可单独申请退运费（开关 afterSalesPartialRefund 默认关），商家人工审核可调低不可调高，额度按运费剩余与订单剩余双封顶、待审占用防并发双申请；订单行成本价下单时点冻结（SKU/商品成本价，供应商行取供货价），存量订单为未知不回填。商品款部分退款（scope=1）不在本批。
- **合并开票 + 金财自动开票【原版有·v5.8.65】**：多订单合并申请、逐单金额核定（扣已处理退款），已全额退款/已占用拦截；金财配置完整时自动开具、失败退避重试、可转手动，未配置保持手动开票不变。改口径：明细单行汇总（无商品税编字段）、无定时调度扫描、红冲未做；金财协议按 v6 包内 SDK 还原、未经真实网关验证，联调需商户凭据。迁移 051_parcel_invoice。
- **跨境六家第三方登录【原版有·v5.8.66】**：Apple/Microsoft/TikTok/Amazon/PayPal/Instagram，默认关、后台配凭据（EP17/EP18）、PC/H5 入口、同邮箱已验证才合并（防抢注接管）。v6 包内只有开关+凭据键与 AuthorizeType 104–109，provider 实现按各家公开 OAuth2/OIDC 自研；真联调需商家自备开发者应用逐家验收。第三方直登绕过 TOTP 第二步，待统一挂 step-up 收口。
- **阿里云百炼翻译【原版有·v6.0.1】**：接口翻译新增百炼通道（langType=2，qwen-plus），与火山可切换；不照 v6 切存量默认（无 Key 站点会静默失效），后台手动选 2 才启用。EP12/EP13 字段计数与样式波 adminBgTranslucent 累加为 58。迁移 052_overseas_login_bailian_config。
- **按店商家短信【原版有·v5.8.67】**：店铺/门店商家短信号码（区号+号码，门店不回退、空不接收）+ 会员下单/支付完成商家短信按所属店铺逐单分发（POS 不发、未付清不发、同店拆单去重、跨店拆单逐店发）+ 平台自营按服务商商家号码 + 发送记录落 sms_log 可查；开关与模板复用消息类型 5/6 的短信座位，默认全关不误发。迁移 053_shop_sms_mobile。尾巴：治理模式自营专号、跨境强制选区号未移植。
- **SEO 收录检查与内容排查【原版有·v6.0.1】**：后台「设置→SEO→收录与内容检查」可一键检查 robots/sitemap/首屏服务端输出/404/站长验证/移动跳转六项，并按商品/分类/文章排查缺标题、标题重复、标题/描述过长、缺描述、缺关键词、缺 SEO 链接；PC 商品页补关键词、资讯详情页标题/描述/关键词服务端输出。v6 SEO 设置域本体（模板渲染/对象 SEO 编辑/slug 重定向）不在本批。
- **分销业绩结算 Excel 真导出【原版有·v5.8.68】**：按当前筛选与勾选记录导出 11 列同列表（上限 10000 条），废止前端拼 CSV 的假导出。尾巴：分销员明细/客户成交两处共用导出后端无真端点，现明确报错，待另线补。
- **线下支付后台确认收款入口【原版有·v5.8.67】**：订单列表/详情按 availableActions.confirmOfflinePayment 显「确认收款」，买家已申报走审核、未申报可后台登记收款（预览本期应收、金额/方式/凭证登记入账、状态门/幂等/店铺作用域），财务审核页保留并同步登记入口。迁移 054_offline_claim_register。
- **分销直属下级统计【原版有·v5.8.63】**：分销首页新增今日新增/累计分销员统计并可下钻直属下级列表（今日/全部），按下级信息开关门控。
- **移动端拼团轮播【原版有·v5.8.67】**：拼团装修新增轮播滑动样式（每 3 个一页+指示器颜色可配），查看更多未配链接默认进拼团列表。

## 2026-12-12 批次 · admin 样式 P0+P1 + 可选外观 + 二级菜单卡片

### 变更

- 功能来源：v6 admin 样式对照审计（P0+P1 用户拍板进队列）+ 整页背景半透明可选外观 + 二级菜单卡片形态（三级单列为用户更正口径）。部署顺序：先执行迁移 049 再发后端（服务器恢复后）。
- **样式清债【我方新增·样式收敛】**：admin 主色双蓝收口为 #1456f0 并全仓改走 token（Semi 主色同步主题色切换）、角色组 emoji 图标换 Semi 图标、侧栏折叠状态持久化、摘除死布局选项「侧边菜单」且 layout-top CSS 只留一代、Toast 全局配置收口（位置/时长/层级；叠放为 Semi 单次调用参数、全局不可设，未伪造）。控件圆角 2px→6px、卡片/弹窗 8px，走 radius token 一处生效（圆角口径与 v6 同）。
- **功能检索三级直达 + 管理日志结构化【原版有·v6.0.1】**：功能检索扩容页面→页签→设置项三级直达（登记表+锚点定位闪烁+键盘导航，权限跟可见菜单走；Ctrl+K 唤起为我方改口径，v6 无全局快捷键）；管理日志结构化筛选（所属/模块/动作/操作人/操作对象/时间）+ 导出（上限 10000），作用域守卫不放松（店铺/供应商传参不能放宽）；迁移 049_admin_log_structured 加结构化列（存量行未标注、筛选只命中新行，操作人靠回查兜底）。ListPage 日期筛选输出格式修正（存量日期筛选由失效变生效）。
- **菜单整理 + 标准件【原版有·v6.0.1 / 我方新增·样式收敛】**：新增「数据」一级菜单，销售/用户统计从面板拆出（路由不变，存量拖拽顺序按相对位置插入；权限目录同步新增「数据」节点并改挂两统计组，权限不足点名路径随新菜单）；供应商商品双入口改名区分（供应商商品（平台）/采购商品关联，不照搬 v6 删除）；空态与确认弹窗抽 framework 标准件（EmptyState/confirmDelete），ListPage 及代表性页面先行迁移，存量渐进。
- **背景图半透明可选外观【原版有·v6.0.1·我方改口径：可选外观】**：全局设置→后台风格新增开关（默认关，现行淡蓝灰渐变逐字不变）；开启后整页 CSS 渐变背景层+顶栏透明+侧栏半透明白渐变毛玻璃，内容卡保持纯白；深色自动回落现行深色，微光随五色主题。不复制 v6 背景图资产、零大图加载（CSS 渐变生成，观感接近非照片质感）。
- **二级菜单 v6 卡片形态【原版有·v6.0.1】**：浮卡（圆角 10px/白边框/轻影）+ 卡头组名与收起钮 + 分组行展开箭头 + 三级单列灰字（当前项主题色无底色，长文案截断+title）；收起态图标栏悬停弹出子菜单浮层，折叠状态持久化（与样式清债线同一 key 只留一套）；与背景半透明外观衔接（开=半透明卡、关=纯白卡、深色=深色面）。

## 2026-12-12 批次 · v6 对照修复第二波 P1 运营修复 + 能力 C1（TOTP/询价站内信/H5 语言币种入口）

### 变更

- 功能来源：对照 JAVA-B2B2B-PRO v6.0.1-beta 三方审计第二波（P1 修复三线 + 能力批 C1），逐项标签见下。部署顺序：先执行迁移 047/048 再发后端（服务器恢复后）。
- **订单运营**：自提单确认收货双守卫（动作下发+买家/后台接口，整单售后进行中同拦），自营门店距离按自身坐标计算不再恒 0 居首；同店多供应商父单不再归属末行供应商，未付拆单子单全视角不进列表，下单新订单通知补齐（店铺去重+逐子单通知供应商）；满额包邮按运费模板下商品金额判门槛；供应商订单后台改配送/取消接口硬拒+动作置灰（无条件版，供应商自助改/取消同样被挡，待用户裁定是否放开供应商本人）；未付拆单子单禁止单独余额支付/后台设已付；拼团价严格解析（明细/SKU/阶梯/参团记录全对齐，不符拒绝，不再回退最低价/客户端价），多规格商品未选规格禁止加购。
- **平台运营**：修复店铺入驻主账号绑定与管理员被写为停用（切换组织看不到新店），同类修复客服创建默认停用（存量停用绑定不自动订正，待预览批准后按报告 SQL 处理）；电子面单按订单所属店铺/供应商读取物流设置与发货人（逐字段覆盖，防清空另一组参数），无租户设置回落平台；在线客服在线判定按店铺作用域，跨店离线正确改派；属性模板按分类筛选包含上级分类模板；店铺装修预览校验归属、优先草稿并统一出参格式，首页预览限平台页防跨店枚举草稿。
- **体验与渠道**：汇付微信支付 wx_data 补 sub_appid 与 sub_openid 成对同源下发，JSAPI/小程序缺 openid 下单前拦截并提示重新授权；后台权限不足提示点名需在角色权限中开通的菜单/操作，不再恒回「参数校验异常」；通用延迟任务落库+补偿扫描（退避重试/死信/stale 重置，迁移 047_delayed_task；模型借鉴 v6、Rust 自研不引 RabbitMQ），内存假 MQ 明确未接线显式失败，Redis 运行期故障自动降级内存重放；微商消费自动开通分销员前查黑名单「成为分销员」限制，命中只跳过开通不阻断下单。
- **双因素认证 TOTP**：管理员/会员双主体、双开关默认关、自愿绑定（扫码+10 个一次性备用码）、登录第二步 ticket 挑战、敏感操作 step-up（业务码 5010 弹窗重试，覆盖改密/改手机/改邮箱/API Token/提现等 v6 同类面）、管理员重置他人绑定；admin/PC/H5 三端绑定与登录校验入口。密钥 AES-256-GCM 加密存储（复用 vault 主密钥 NEXTTRADE_AI_MASTER_KEY，部署前置须已配置）、备用码 HMAC-SHA256 摘要一次性消费；开关走专用端点、二维码服务端本地生成（两处改口径见 provenance 登记）。迁移 048_two_factor_auth。尾巴：微信/OAuth/联邦直登未接第二步、已签发 JWT 不吊销，待后续线。
- **询价回复站内信**：商家/管理员回复商品询价后给询价会员发站内信（标题「询价回复通知」、type=0 通用通知、link 指向询价），游客询价不发，发送失败只记日志不阻断回复；会员回复不通知商家；每次回复各发一条、无去重（原版同）。发送改在回复事务提交后 best-effort（PG 事务适配，口径不变）。
- **H5 首页顶部语言/币种入口**：跨境且多语言或多币种时首页顶部栏右侧显示地球图标，点击打开既有语言弹层（底部可切换货币）；左侧抽屉新增「国家/地区和语言」行（全部 MainHeader 面）；首页装修模块（banner/catNav）语言入口在顶部入口可见时自动隐藏去重；语言弹层货币栏在货币未初始化时不再显示。

## 2026-12-12 批次 · v6 对照修复第一波 P0 资金/安全收口（9 项）

### 变更

- 功能来源：对照 JAVA-B2B2B-PRO v6.0.1-beta（v5.8.62→v6.0.1 CHANGELOG 修复条目）三方审计第一波，修复自 v5.8.61 移植继承的缺陷。
- **资金并发认领**：保证金充值/退还审核、用户提现审核改为事务内锁行+状态条件 CAS 认领后动钱，冻结扣减加下限守卫；汇付支付回调改走 settle_claimed 认领链并校验认领行数（部分付款重复通知不重复累加），汇付退款回调收敛统一 CAS 落点；同类扫仓修复用户充值入账、店铺提现打款凭证、账期结算提交/撤销、保证金赔付扣除的并发认领/丢失更新。
- **拼团失败退款系统直通**：系统退款售后建单后直接审核通过进财务退款流程（不看售后审核开关），存量待审核拼团失败退款单商家不可驳回；已有未关闭售后单不重复建单。
- **积分抵扣退款返还**：售后退款按本单份额×退货数量比例返还抵扣积分（累计封顶、同一退款申请只返一次），拆单子单 use_points 按 points_amount 分摊落库（末子单承尾差、和恒等父单），兑换单按兑换积分返还，主动退款按累计退款额比例、买家取消返剩余份额。
- **取消资产返还与优惠券校验**：买家/超时/后台/改状态取消统一返还抵扣积分、部分余额、优惠券占用、秒杀库存销量（状态 CAS 认领防重复返还）；下单优惠券按用户券 id 验持有/状态/适用范围并去重，核销入建单事务、失败整单回滚，堵无券反复抵扣；POS 券先领后用。
- **拉卡拉沙箱**：沙箱开关贯通网关选择，开启且网关为空/生产默认时自动走测试网关，不再误打生产网关（v5.8.68）。
- **汇付原交易定位**：下单存真实请求日期与收款商户号、回调并入汇付全局流水号，退款/查单优先 org_hf_seq_id 并必带 org_req_date，拆包裹同 paySn 取已支付最早原记录，缺流水号有兜底定位（v5.8.67）。
- **授信逾期拦截**：本账期前有待结算/退款中账期订单即逾期、拦截账期下单；删除授信客户时待结算或退款中订单均拒绝（v5.8.62）。
- **接口安全收口**：数据库/缓存/内部/第三方异常详情不再透传客户端（通用文案+日志留原文，业务错误文案照常）；分销佣金/余额/业绩订单/客户成交等平台级资金读端点限平台账号；管理员/会员出参摘除密码字段名，密钥行结构敏感字段禁止序列化。
- **售后留言修复**：纯留言不再清空已填回寄物流、留言原文落协商记录，留言/物流字段加长度与 XSS 校验（买家与后台同口径）。

## 2026-12-11 批次 · PC 整体宽度恢复原版几何（全站容器 1440/40 覆盖撤销 + 画布宽度对齐）

### 变更

- **背景**：用户实报渲染后整体宽度与原版不一致。两面量测：前台首页通栏全宽、头部（顶栏内联/简约主体作用域）与首页主体（.pc-home > .pc-container 作用域）均为 max1600/两侧38、内容宽 1524，与原版 .container/.home-new-warp 一致；但页脚及其余裸 .pc-container 页面被 modern.scss 末尾覆盖层压成 max1440/两侧40、内容宽仅 1360，与头部/主体错位 164px。home-warp 两列自加 gap 0 16（原版无 gap、space-between 分配）。编辑器画布 .pc-decorate-window 1600px 外加左右 margin 12px，外层按 1600*scale 居中，视觉宽多 24*scale 并整体右偏 12*scale；画布头部预览条左右内边距 24px（前台头部容器 38px），内容边线宽 28px。
- **修复**：modern.scss 全站 .pc-container 覆盖改回原版口径（max-width var(--pc-home-max-width,1600px)、padding 0 var(--pc-home-padding-x,38px)），页脚/搜索/会员等裸容器页面内容宽 1360→1524 与头部主体对齐；≤900px 自造 padding 16 移除（原版无断点、min-width 1264 照抄保留）；home-warp 与画布 warp 的 gap 0 16 移除；画布 window margin 清零、头部预览条内边距 24→38。作用域覆盖（首页/结算/收银台/头部）数值相同保留无害。装修数据未动。
- 功能来源：原版有（恢复原版 .container 1600/38 几何；1440/40 容器与两列 gap 为我方新增偏离、已撤销）。

## 2026-12-11 批次 · PC 头部取消吸顶（不固定、随页面滚动）

### 变更

- **背景**：用户指出 PC 头部模块不应该是固定在顶部的。核查：原版 PageHeader/TopBar/PcHeaderRuntime（简约/跨境/顶栏）各层均无 sticky/fixed，装修配置亦无吸顶开关，头部随页面滚动；我方 modern.scss 有一条自加规则 `.pc-header-runtime { position: sticky; top: 0; z-index: 50 }`，使顶栏+主体整块吸顶，属我方新增偏离。
- **修复**（modern.scss + header-source.scss）：删除该 sticky 规则与随之无用的 `--pc-header-z-sticky` 变量；头部恢复静态布局、随页面滚动，顶栏/主体/导航/分割线/装修口径不变。右下角悬浮工具栏、客服等 fixed 悬浮件非头部，未动。
- 功能来源：原版有（恢复原版头部不固定行为；吸顶为我方新增、已撤销）。


## 2026-12-11 批次 · 全站字体系统性能优化（默认系统字体 + 按需加载 + 画布字体还原）

### 变更

- **背景**：字体功能（多语言/自定义/配置）保留，加载策略改性能优先。现状审计：未配置站点也恒下发网络字体——后端出厂默认全槽位网络字体（普惠体/Inter/Noto/Roboto），且前台解析恒把全站默认字体（普惠体）与所选字体一起下发（选系统字体也照下普惠体切片 CSS）；普惠体 font.css 原始 449KB/压缩约 155KB（500 个 @font-face 分片声明）作阻塞 stylesheet 注入首屏；装修画布继承 admin 字体、与前台不一致。
- **默认策略 v2**（后端 font_settings + 双端注册表）：未明确配置的槽位 = 系统字体（零字体请求），locales 缺槽位 = 继承 storefront.default，不再注入出厂推荐。存量 v1 配置迁移：槽位值与 v1 出厂预置逐值相同视为未明确配置（旧设置页保存整表写回出厂值，无法区分），落系统字体/继承；与出厂不同的明确选择原样保留；设置页保存写 v2，此后选回普惠体等出厂值也生效。现网配置与出厂逐值相同，迁移后前台/后台默认走系统字体，商家在「网站字体」重新选择即可恢复网络字体。
- **只加载当前 locale 一款**：前台 resolveFontForLocale 与后台 buildFontStack/fontCssUrls 不再恒带全站默认字体陪跑，字体栈 = 所选字体 → 系统栈；未知 fontId 回落系统字体。解析结果明确 fontId/fontFamily/fontCssUrls/isSystemFont/preloadUrls（preload 恒空：unicode-range 分片命中不可预知，预加载绕过按需选择并与首屏资源抢带宽）。
- **不阻塞首屏**：PC layout 字体切片 CSS 改内联脚本异步注入（HTML 解析期发起、非阻塞），文字先以系统字体呈现、font-display: swap 加载完替换，失败静默保留系统字体；系统字体时零字体请求。后台字体配置本地缓存首帧应用（无缓存 = 系统字体），消除登录后拉配置的字体切换闪动；后台与前台字体继续完全隔离。
- **装修画布字体还原**：PcDecorateEditor 按编辑页面 locale（语言子页会话/默认语言）复用前台解析口径，只对画布容器注入 --font-family-base + fontFamily 并按需加载对应切片 CSS，菜单/工具栏继续 admin 字体；decorate-editor.css 画布作用域消费该变量。切换编辑语言（整页跳转）随会话重新解析。
- **字体资源现状（未改文件）**：切片 woff2 文件名内容哈希、font.css 缓存 max-age=2592000 + ETag、CORS *、font-display: swap 已具备；font.css URL 无版本号故不加 immutable。未重新生成字体文件、未删多语言/自定义字体/设置入口、未批量覆盖商家配置。
- 功能来源：我方新增（网站字体设置体系为我方新增功能；本批为加载策略与默认口径优化，字体能力与配置入口保留）。

## 2026-12-11 批次 · PC 结算页卡片边距恢复原版（文字贴卡片边缘修复）

### 变更

- **背景**：用户实报结算页文字距左右边缘太近、几乎没有边距。逐层量测：容器层完好（.pc-checkout-page > .pc-container max1600/两侧38，现网产物实锤）；边距丢失在区块层——左栏白卡 .orderConfirmConTop 与右栏金额卡 .money_info 的横向 padding 被移植改成 0（padding:15px 0 / 16px 0），文字直接贴白卡边缘。原版 check.less:457-480 两卡分别为 padding:15px / 16px 四边；mp-check 段 padding 声明与原版逐项比对，仅此两处偏离。
- **修复**（core-order.scss 两行）：.orderConfirmConTop padding 15px 0→15px；.money_info padding 16px 0→16px。全局 border-box 下右栏占位仍 368+16 margin=384 不变，左栏卡内内容宽减 30px 回原版几何；容器 1600/38、左栏大屏 1140 不动。圆角 6px 为全站归一口径，未动。
- 功能来源：原版有（恢复原版 check.less 卡片内边距）。

## 2026-12-11 批次 · PC 会员中心性能专项阶段 4（业务页骨架 + 角标事件补发，专项收尾）

### 变更

- **背景**：性能审计四阶段方案阶段 4 收尾（阶段 1 打点/页脚超时/getNav 注水/loading 骨架/地区非阻塞、阶段 2 Layout 持久化+角标挂载一次、阶段 3 CSS 按域拆分均已落地）。路由级 loading 只覆盖 RSC 到达前，页内客户端取数期仍有整块空白/纯文字加载；角标去 pathname 依赖后，操作后刷新全靠 `member-badges-changed` 事件，发射点此前只有订单列表与评价提交两处。
- **业务页骨架**（`MemberLoadingSkeleton` 新增 GiftList/SecurityForm/CouponGrid/AddressCards/BalanceRows 五个几何骨架，尺寸对齐实际列表：礼物卡 56px 商品行+卡间距 16、安全行高 60+间距 10、券卡两列 min-height 108、地址两列卡、余额行式列表）：礼物页（此前 loaded 前空容器整块空白）与账户安全（此前一行「加载中」）补骨架，失败与空态分开呈现并给重试（此前礼物失败落「还没有收到礼物」空态、安全失败落「未绑定」，均误导）；顺带优惠券（加载期空白）、地址（一行文字）、余额（一行文字）、售后详情（空 div）、售后申请（loading 返回 null）同标准补骨架。已有骨架点名不改：订单列表/评价中心/拼团/发票申请/增票资质（Semi Skeleton）、会员首页与资料卡（Skeleton）、心愿单（Spin）。不改业务逻辑/接口/权限，分页翻页保留旧列表不闪骨架。
- **角标事件补发**：订单详情确认收货/删除订单/取消订单/取消并退款、售后详情换货确认收货/回寄反馈提交成功后补发 `member-badges-changed`（此前停留在本页不刷新左栏待评价数/售后红点）；订单列表 afterAction（确认/删除/取消/取消退款/线下认领）与评价提交既有发射保留。核查确认无需补发的：售后申请/撤销（整页 location.replace 重挂载取数）、领券/用券/下单/支付（均在会员壳外，入壳时 MemberFrame/MemberNav 重新挂载取一次）、跨 (shell)/(auth)/会员首页/noNav 页进出（MemberNav 卸载重挂载取数）。角标仍为挂载一次+事件刷新，切换不重发两请求。
- **业务数据 SSR 注水定性（不做）**：业务 token 主存 localStorage（cookie 仅作 middleware 拦截与守卫回同步镜像），纯用户数据（礼物/安全/订单/券/地址/余额）服务端预取需把 cookie 镜像扩为 RSC 私有取数通道，属鉴权架构变更且每页 force-dynamic 私有请求无缓存收益，不混入性能专项；非用户专属数据已注水齐备（navSeed 开关/系统模式、头部 bootstrap、getNav 种子、页脚、地区种子），剩余页内配置类取数（如售后原因配置）与业务数据同请求期到达、单独注水收益可忽略，本批不做。骨架即本阶段对取数期体感的处置。
- 功能来源：我方新增（骨架/失败态呈现/角标事件补发为我方工程优化；页面业务口径与接口原版有、未改动）。

## 2026-12-11 批次 · PC 装修编辑器画布容器与前台统一 + 分类商品-简约预览对齐

### 变更

- **背景**：核查确认编辑器画布把全部模块直接铺在 1600px 窗口内，未套前台首页内容容器；分类商品-简约预览与原版前台 CatProductSimple 多处差异。不碰装修数据本身，只改代码。
- **画布容器**（PcDecorateEditor + decorate-editor.css）：按前台 app/page.tsx 分区——pcBanner/pcBanner2 通栏渲染在容器外全宽，其余模块进 max1600/两侧38px 容器（内容宽 1524，此前 1600、宽 76px）内的 flex 两列区（wrap、gap 0 16、space-between；横贯模块 pcCustomAd1/2、pcRecommendProduct、pcGroupBanner、pcCoupon 独占整行，口径同前台渲染器 FULL_WIDTH_TYPES）。保持模块原序分段（不像前台把通栏批提到顶部），选中框/拖拽/悬浮条口径不变；登录页（pageType=5）/搜索页（6）前台布局独立，不套首页容器。波及面：容器内模块内容宽 1600→1524，608px 分类商品系可两列并排（此前纵向堆叠），通栏 banner 宽度不变。
- **分类商品-简约预览**（pcCatProductSimple Preview + CSS）：补模块 margin-top:20px、商品卡 hover（阴影+上移 4px）、左图 hover（阴影+scale 1.005）、市场价删除线（前台 decorate-source.scss 同缺，一并补）；活动边框同前台 useProductStyleMap 经 batchActiveStyle 批量取后叠加（180×180 居中）；价格同前台 FormatPrice 口径（符号取 base 配置 dollarSign、现价 .00 省略、市场价 displayPrice 万/亿缩写取 priceDisplay 配置，缺失回落内置默认），不再自写固定 ¥ 两位小数。
- **选品取数同契约**：预览与前台 buildDecorateProductListQuery 对齐——page=1 起步、ids/categoryId/introType/全部商品（type=4 我方新增、前台同有保留）、size 口径一致；摘除预览独有的 productStatus/checkStatus 状态过滤（与前台结果集不一致），补 module.shopId>0 时带 shopId（此前缺失）。空态占位与禁跳转为编辑器专属，保留。
- 功能来源：原版有（容器分区/模块版式/悬停/删除线/活动边框/价格口径均对齐原版前台；画布分段与价格配置缓存为我方工程实现）。

## 2026-12-11 批次 · Admin 购买按钮样式页进不去修复（Semi ColorPicker 传字符串崩页）

### 变更

- **根因**：`admin-semi/src/pages/BuyStyleSettings.tsx` 五处 Semi `ColorPicker` 把 hex 字符串直接喂给 `value`；Semi 2.104 的 ColorPicker 要求 ColorValue 对象 `{hsva, rgba, hex}`，传字符串在 `renderPicker` 读 `hsva.h` 时抛 TypeError，且后台无 ErrorBoundary，整页渲染崩溃——用户实报「这个页面我进不去」。菜单/路由/chunk/接口四层经逐项核实均完好（现网产物五处注册齐全、chunk 与全部依赖 200、配置接口正常），断点只在页面渲染层。jsdom 跑现网 bundle 复现崩溃栈后定位。
- **修复**：`AutoConfigPage` 已有的 `hexToColorValue`（其注释早已写明「传字符串会崩」）抽至共享 `admin-semi/src/utils/colorValue.ts`，新增 `toColorPickerValue`（非法/空值回落白色、仅影响控件显示不改表单原值）；购买按钮样式页五处、移动装修页 `DecorateMobilePages` 同类三处（背景色/选中色/未选色，选「自定义颜色」时同样崩）全部改走转换；`AutoConfigPage` 改引用共享实现并保留再导出。PcDecorateEditor 仅有未使用的 ColorPicker 导入、无实际渲染点，未动。
- 功能来源：原版有·我方改口径（购买按钮样式页为我方新增功能，用户 2026-12-11 裁定保留；本批为崩溃修复，不改页面功能口径）。

## 2026-12-11 批次 · PC 会员中心性能专项阶段 3（会员 CSS 按域拆分）

### 变更

- **背景**：性能审计四阶段方案阶段 3（阶段 0+1、阶段 2 Layout 持久化已落地）。此前 `app/member/layout.tsx` 一次引入 10 份会员样式（源码约 209KB），每个会员页（含登录/注册/找回/绑手机）全量下发会员专属 CSS（现网 2 chunk、gzip 约 22.4KB/解压 146KB）。本批按域拆分，收益上限即该 22KB gzip 量级、且 chunk 有浏览器缓存，不夸大；阶段 4（数据注水/骨架）未动。
- **拆分映射**：公共件 `member-base.scss`（会员内容区壳）+ 新增 `member-common.scss`（自 member-order 逐字搬运的外壳布局两节）随 `(shell)` layout 加载；业务样式随页面组 segment layout 加载——`pages-member.scss`/`member-order.scss`/`member-pages.scss` 三份混合文件按原小节逐字切为 `pages-member-<域>.scss`/`member-order-<域>.scss`/`member-pages-<域>.scss` 切片（小节相对顺序不变、声明零改动），现代化域文件（order/invoice/group/comment/history-modern）与 `member-home.scss` 整份随其使用域（含跨域复用：如订单发票页复用 .mol/.mcc/.mgl、评价页复用 .mol）；会员首页切片随 `(shell)/page.tsx`；auth 四页新增 `(auth)/layout.tsx` 只带绑手机节 + el 控件替身/工具类节（源码约 7.2KB），不再带会员业务 CSS，`member-base` 选择器均以 `.pc-member-shell__main` 为祖先、auth 页无此祖先故不引入。三份原混合文件删除，`app/member/layout.tsx` 只留登录守卫；`gen-member-pages-scss.mjs` 加拆分警告注释。
- **归域依据**：逐域计算页面可达组件类名集合（import 图递归），样式小节以其锚点类是否被该域使用归域，多域共用小节在各域切片中各一份（位置保原序）；无任何页面引用锚点的死样式/旧版复刻回滚样式（.mc-* 首页旧结构、.comment-card/.collect-shop__*/.pin-*/.msg-* 旧结构、.mp-group-*/.mp-orderinvoice-list/.mp-invoice-dialog、memberOrder/.order-list 旧订单卡等）不删除，保留在其名义域切片内随该域加载。
- **级联等价验证**：脚本逐域比对拆分前后生效规则集（1423 条规则展开嵌套后按锚点相关性过滤）：33 个页面组（31 shell 域+首页+auth）相关规则零缺失；唯一顺序变化是 pages-member 切片改在 member-base/member-common 之后加载，全部翻转对经选择器/特异性/属性/目标元素判定无一可改变胜出声明（有害翻转 0）；切片内容逐字搬运校验与括号平衡校验通过。不改视觉，登录态视觉待用户终验。
- 功能来源：我方新增（CSS 按域拆分为我方工程优化；全部样式声明与呈现口径原版有、逐字保留）。

## 2026-12-11 批次 · PC 顶部工具栏整改 P1（单形态收敛 + 入口 variant 化 + 样式单层治理）

### 变更

- **背景**：顶部工具栏审计五阶段设计稿 P1-1/P1-2，用户 2026-12-11 裁定①「顶栏全部收敛为一种形态，不区分简约/跨境风格」（P0 两阶段已先行落地）。P2 头部进 layout 不在本批。
- **顶栏单形态**：PcHeaderTopBar 删除 styleType prop 与全部风格耦合——地区/会员入口/优惠提示/购物车/会员中心/站内消息/我的订单/商户后台/站点导航/语言/货币全风格齐备，入口存在性只由装修开关（showBenefitBar/showTopMenuBar/showTopRegion/showTopUserMenu/showTopMemberCenter/showTopMemberName/showTopMessage/showTopOrders/showTopSiteNav/topMenuCartShow）决定，请求门控随开关；装修颜色/背景（benefitBarBackgroundColor/topMenuTextColor/hover/benefit 标题描述色）照常生效，配置中的 styleType 不再决定形态。
- **主体双形态合并**：PcHeader 跨境主体删除、只做分发，全站统一原简约主体形态（logo/分类/搜索/主导航），右区为统一入口组件 PcMine（我的）+ PcCartEntry（购物车 hover 清单，原跨境主体功能保留）；购物车页 PcHeaderCartContent、底部分割 divider 配置、搜索强调色、主导航间距等装修口径不变。
- **入口组件 variant 化**：PcCartEntry 新增 variant=strip|main（顶栏 16px+红角标 / 主行 20px+hover 清单，同一组件同一数据源）；PcMine 新增 variant=strip|main（顶栏用户名/请登录+资料卡下拉 / 主行「我的」，下拉菜单为两形态并集：余额/订单/优惠券/评价/心愿单/地址/浏览/改资料）；会员中心与站点导航下拉共用 NavMenuEntry 一份。图标统一 IconPark（定位 Local/购物车 ShoppingCart/箭头 Down/消息 Message/订单 Bill），删字体图标 icon-xiaoxi/icon-dingdan 与 mask 购物车/箭头残留。
- **样式单层治理**：header-source.scss 顶部新增顶栏变量表（--pc-topbar-height/bg/font-size/weight/color/hover/icon-size/gap/entry-gap + --pc-header-z-topbar/sticky/popover 标尺），顶栏本体/左右区/弹层改走变量；删 benefit-bar--simple 双形态规则、.language-bar 死样式（主行语言入口已不存在）、重复 benefit-bar-wrap border 规则；modern.scss 头部覆盖（benefit-bar-wrap border、跨境 page-container 玻璃底与分割三态）并入/随主体删除，sticky z 改变量；globals.scss 删 PcLoginHeader 死样式、组件文件删除（登录/注册页早已自绘顶栏，零引用）。
- 功能来源：原版有·我方改口径（顶栏入口/开关/装修配置原版有；单形态收敛按用户裁定偏离原版双风格，入口 variant 化与样式变量表为我方工程整改）。

## 2026-12-11 批次 · PC 会员中心性能专项阶段 2（会员 Layout 持久化）

### 变更

- **背景**：性能审计四阶段方案阶段 2（阶段 0+1 已落地，基线与打点见上一批次）。此前 53 个真实会员页中 50 页各自组装 PcHeader、49 页自组 MemberShell（含 MemberNav）、51 页带 PcFooter，路由切换公共框架整套卸载重挂：左栏展开状态丢失、角标两请求与头部取数每页重跑。
- **Route group 分壳**：会员页迁入 `app/member/(shell)/**`、登录/注册/找回密码/绑手机迁入 `app/member/(auth)/**`（URL 全部不变，22 个别名转发页随迁、相对引用不变，唯 register 别名层级加深一级已修正）；`app/member/layout.tsx` 保留 CSS 与登录守卫，新增 `(shell)/layout.tsx` 服务端取头部配置（getPcHeader 同参）并以 props 注入 PcHeaderWithData + PcFooter，`MemberFrame`（客户端）按 pathname 决定标题/无导航/首页形态/页脚显隐。同组切换只换右侧业务内容，头部/MemberNav/页脚不重挂载；跨组进出会员中心框架整体挂载/卸载。53 个真实页逐页摘除自组框架、只留业务内容与页面数据（业务逻辑/接口/权限/守卫不变）；会员首页无 TopJumpBar/左导航、pin/group 与 usermessage/list 无左导航的既有形态原样保留。头部统一走 PcHeaderWithData（bootstrap 注水，此前仅会员首页如此）。
- **标题路由映射**：改造前逐页 MemberShell title 文案原样搬入 MemberFrame 路由映射表（含别名指向目标页标题），客户端 t() 翻译、语言切换即时跟随；积分页标题的 integralName 取 navSeed（与原服务端 getIntegralName 同源 base 配置），发票详情 reapply 动态标题由页面 MemberTitleOverride 注册、默认「发票详情」字面量与改造前一致。
- **页脚按原版逐页对照**（原版 v5.8.61 pc/pages/member 47 页逐个核实，对照表 `~/workspace/nextrade-member-perf2/FOOTER-TABLE.md`）：原版页脚被注释的账户资料/账户安全/安全弹窗与原版无页脚的申请发票共 6 条路由（含别名）摘除页脚（我方改造前全带，属偏离原版）；原版有页脚而我方缺失的找回密码/绑手机补 PcFooter（卡片之下，与登录页同构）；其余原版有页脚页与我方新增页（礼物/拍卖/礼品卡等）保持页脚随框架持久化。隐藏路由页脚不进 DOM（RSC 载荷仍随 layout 下发，数据 300s 缓存）。
- **MemberNav 角标**：去 pathname 依赖，改为挂载取一次 + `member-badges-changed` 事件刷新（事件机制既有）；框架持久化后切换不再并发 orderNum/memberCenter 两请求。
- **loading 骨架适配**：`(shell)/loading.tsx` 改 content 变体只占右侧业务区（框架已持久化，不再重复画顶栏/左导航几何）；auth 四页骨架随迁不变。阶段 1 的 navSeed 注水、getNav 种子、地区种子、Server-Timing、页脚超时均未回退。
- **force-dynamic 评估**：纯客户端数据页（无 searchParams/服务端取数/语言相关 generateMetadata）40 条路由去掉 force-dynamic（业务数据本就客户端带 token 取数，新鲜度不受影响；根 layout 与壳 layout 仍因语言/头部配置为动态渲染）；保留 32 条并点名原因：searchParams 驱动初始态、服务端取数（账户明细/充值记录/拼团详情/咨询/退款记录/账期/积分名等）、generateMetadata 随语言、auth 页装修取数，别名随目标页。
- 功能来源：我方新增（Layout 持久化/路由映射/骨架适配为我方工程优化；头部/左导航/页脚呈现与业务口径原版有，页脚显隐按原版逐页对齐）。
## 2026-12-11 批次 · PC 顶部工具栏整改 P0 两阶段（开关门控 + header-store 共享数据层）

### 变更

- **背景**：顶部工具栏全站一致性审计（`~/workspace/nextrade-topbar-audit/REPORT.md`）五阶段设计稿，用户批准先行 P0 两阶段；三项裁定（2026-12-11）中购物车角标形态全站统一、店铺头容器对齐 1600/38 并入本批，顶栏单形态收敛（不区分简约/跨境）属 P1 入口收敛大项，未动、待 P1 线。
- **P0-1 开关解析对齐下发形态**：现网开关为数字 0/1、配置 JSON 中 null/"" 普遍存在；此前 Number() 解析使 null/false/"" 判关（showBenefitBar=null 整条顶栏消失），原版 `?? 1` 为缺失/空判开。新增 readHeaderSwitch 统一口径（null/undefined/""→开，0/"0"/false→关），顶栏十开关与主头 showMainNav/showCategory/rightCartShow 全切换。
- **P0-1 请求门控**：顶栏只声明真正要展示的数据——styleType=2 不再照发站内消息请求、benefitBar 关/购物车开关关不发对应私有请求、未登录不发私有请求；GlobalSideTools 排除路由不再先发请求再 return null。
- **P0-1 失败/空区分**：共享层 fetch 查 HTTP 状态与业务 code，失败保留上次值不塌栏、3 秒后下次挂载重试；401/403 清登录态占位。此前 getNav 失败站点导航整项消失、用户请求失败误显未登录。
- **P0-1 不对称修复**：简约分支补传 baseConfig 给顶栏（此前跨境传、简约不传，简约风必多一次 config/base）；3 页裸挂无 config（shopcategory/preview-decorate/search-image）此前 styleType 恒跨境、开关全兜底，现服务端补取全站头部装修配置（PcHeaderWithData 缺省取 getPcHeader、两 client 页经 page 传 headerConfig）。
- **P0-2 header-store 共享数据层**：新建 `src/lib/header-store.ts` 模块级单例，用户/未读消息/购物车数+清单/导航/base 单源去重（消灭单页 getNav 3–4 次、购物车 3 次、用户信息 2 次、config/base 多次）；bootstrap 内联 base 同步种子化，导航种子扩 sidebarNav 且 GlobalSideTools 移入 PcNavSeedProvider 读种子；token cookie 优先+localStorage 兜底回填，监听 storage 跨标签与 auth-changed 页内事件、代次防切号旧响应；pc-cart-change 统一 refreshCart，顶栏/主行/简约主行/悬浮栏/购物车页标题角标同源同步；已登录首帧 authHint 占位（SSR 快照一致、hydration 后同步切换），不再闪「你好,请登录」。
- **裁定并入·角标形态统一**：顶栏购物车文本计数改红底白字胶囊角标，悬浮栏角标规格对齐（#cc4b11/min16/h16/radius100/font10，与主行同规格）；购物车页标题计数为页面标题语义，未动。
- **裁定并入·店铺头容器对齐**：shop-page 两处店铺容器 1700/50 改 --pc-home-* 1600/38 与站点头对齐；商品头 .container-new 1700 非店铺头，未动。
- 功能来源：原版有·我方改口径（顶栏入口/开关原版有；共享数据层/门控/占位为我方工程整改，角标形态与店铺容器按用户裁定偏离原版）。

## 2026-12-11 批次 · PC 会员中心性能专项阶段 0+1（基线打点/消除首屏阻塞）

### 变更

- **背景**：会员中心性能审计（`~/workspace/nextrade-member-perf-audit/REPORT.md`）四阶段方案，用户批准全程；本批只做阶段 0 基线 + 阶段 1 拆阻塞，阶段 2-4（Layout 持久化/CSS 拆分/数据注水）未动。改造前基线见 `~/workspace/nextrade-member-perf/BASELINE.md`（未登录：首页 HTML 597,581 B、/member/login 337,249 B、地区种子 5,271 行随每页、Server-Timing 头缺失、会员页无打点；登录态指标待用户账号终验）。
- **阶段 0 打点**：middleware 透传标准 `Server-Timing` 响应头（middleware 段耗时 + 路由类 member/public）；会员页 HTML 内嵌 `pc-server-timing` 分段 JSON（layout/region），PcFooter 取数段记入收集器并打一行结构化日志。只含段名与毫秒，不含用户/业务数据。
- **页脚超时+停取 currencies**：`getFooterData` 的 fetchJson 补 3s 超时（与头部 bootstrap 同口径），冷缓存/后端挂起不再无限拖页、超时走既有空段降级；currencies 此前取回但 PcFooter 从未消费（消费者核查无），停取，头部货币走 bootstrap 不受影响。
- **头部 getNav 服务端注水**：RootLayout 同批预取 getNav 的 mainNav/topBarNav（300s 缓存+3s 超时，与页脚 bottomNav 同接口同新鲜度口径——导航新鲜度由挂载即取变为最长 300s，与页脚一致），经 PcNavSeedProvider context 注入 PcHeader/PcHeaderSimple/PcHeaderTopBar，SSR 首帧定稿、删三处挂载 fetch；服务端取数失败（种子 null）才回落客户端 fetch 降级。getNav 不随 locale cookie 本地化（现网实测），装修/普通头部共用同一 context。
- **会员区 loading 骨架**：新增 `app/member/loading.tsx`（复用 pc-member-topbar/pc-member-shell 几何、左导航 216px 列），force-dynamic 切换即时反馈、不顶布局；login/register/reset/bindmobilephone 无壳卡片页各段 loading 用居中卡片 auth 变体，不套会员壳。
- **地区定位非阻塞**：手动选择 Cookie 路径 SSR 首帧定稿不变；无有效 Cookie 时 IP 定位拆出 RootLayout 硬等待（种子带 pendingLocate、顶栏首帧显「全国」、挂载后 getUserRegion 补定位更新，省份列表已种子化不再重拉）。XFF 信任链、无效 Cookie 自愈、手动选择优先、定位失败不兜底北京口径全保留（与地区修复批错峰：本批基于其落地后 main，未碰省份列表查询）。
- 功能来源：我方新增（性能打点/骨架/注水/非阻塞为我方工程优化；地区与导航功能本身原版有，呈现与业务口径不变）。

## 2026-12-10 批次 · PC 头部地区定位 bug 集修复（信任链/Cookie 自愈/去北京兜底/精确匹配/省份限默认国家）

### 变更

- **背景**：头部「定位：吉林」完整排查（`~/workspace/nextrade-region-audit/REPORT.md`）确认五项 bug，本批只修 bug 类；手动/自动来源标记、重新定位入口、RegionContext 传播属设计决策，未动。
- **① X-Forwarded-For 信任链**：现网实证伪造 XFF 首段可改定位。后端 `client_ip` 与 PC SSR 种子统一改信任序：nginx 覆写的 `X-Real-IP` 优先，XFF 只认末段（追加语义，首段可伪造）。`getLocationByIp` 的 `?ip=` 无鉴权任意查收口：仅内网调用放行（`X-Real-IP` 为回环，即 PC SSR 经 nginx 回环传访客 IP 的既有通道），外部带参一律忽略、按真实 IP 定位。H5 调用不带参，不受影响。
- **② 无效 Cookie 自愈**：`userProvinceId` 为 0/非数字/地区表无此行时此前恒压 IP、永久锁「全国」。种子校验后忽略并回落 IP 定位，顶栏挂载清 Cookie；无种子时客户端同口径校验。有效手动选择（含城市级、外国省份 id）仍恒优先。
- **③ 定位失败去北京兜底**：内网/IPv6/xdb 缺失/未命中此前返北京市（实测），现返 `data: null` 未定位，前端显「全国」；`getLocationByLocation`/`getRegeoDetail` 同步去默认城市降级。消费者审计：PC 种子/顶栏、H5 store 均已兼容空值（H5 回落 IP 定位）。
- **④ 匹配精确化**：地名回表先精确名再 like 回落并限定层级（国内 level∈(2,3)、国家 level=1），收子串误配面；国内城市行派生省份机制保留。
- **⑤ getProvinceList 限默认国家**：全球导入后返 5271 行、随种子进每页 SSR（首页约 597KB）。现限默认国家（配置未设时回落 CN 国家行）下 level=2，中国 34 行；下拉与跨境国家展示不受影响。
- 功能来源：原版有·我方改口径（地区定位原版有；信任链/自愈/未定位/精确匹配/限默认国家为我方 bug 修复，偏离原版兜底口径系有意）。

## 2026-12-10 批次 · PC 收银台布局几何对原版（容器/金额/渠道卡/按钮/线下 tabs）

### 变更

- **背景**：用户实页对比原版演示站收银台与现网 /order/pay 后指出布局仍不对。源码级逐项对比（原版 pay.vue + PageContainer/global.less vs 我方 PayClient/core-order/globals）确认五处几何偏离，均为移植层问题，业务口径（默认微信、成功弹窗、品牌图、金额口径）未动。
- **容器**：原版单层 .container max1600/min1264/两侧38、margin-top:30；我方外层被 modern 覆盖为 1440/40（宽屏内容宽 1360 vs 原版 1524），main 另叠 padding 16/60（顶部共 46px）。globals 新增 .pc-pay-page > .pc-container 收回 1600/38、main padding 清零（同结算页先例，只作用于收银台）。
- **金额字号**：我方 span.price 为纯文本，无原版 FormatPrice 的 .util/.num 子节点，28px/var(--price) 规则落空、金额按正文 12px 渲染；core-order 把字号/颜色落到 .price 本身。
- **渠道卡**：原版 el-radio-group 换行、.tab 内容盒外框 168x49；我方 flex 不换行多渠道挤压卡片，全局 border-box 又把卡缩为 146x39。恢复 flex-wrap:wrap + content-box（余额卡同）。
- **去付款钮**：原版内容盒外框 106x38，我方 border-box 压成 80x16；恢复 content-box。
- **线下 tabs**：tig-tabs 此前无任何样式（裸链接平铺），按原版 el-tabs--border-card 几何补齐（页签 40px/左右20、激活白底、内容区 15px、边框 #dcdfe6）；tit_row h3/p 边距按原版 reset 清零。
- **有意保留不回退**：pay_type_box/卡片圆角 6px（全站圆角归一，原版 8px）；Apple Pay 参数面板（我方自有展示）；差异 12/13/19 三项有意改动。
- 功能来源：原版有（收银台布局几何）；本批为我方移植几何错误修复。

## 2026-12-10 批次 · 订单状态审计并入：退款回写/后台取消/余额守卫/筛选口径

### 变更

- **背景**：订单状态语义全排查（`~/workspace/nextrade-order-status-audit/REPORT.md`）新增九项并入支付状态误判修复批。自动取消扫描（pay_status IN (0,1)）、销售统计 >=2、新人券计数 >=2 已在上一批覆盖；本批补其余：
- **D admin 按支付方式筛选**：EXISTS paylog 条件误用 order 口径 `p.pay_status = 2`（paylog 已付=1、2=已退款），恒查不到已付单，改 `= 1`。
- **E 退款完成回写 pay_status**：售后/后台取消/主动退款完成点（mark_processed、主动退款自动执行）新增回写——累计已处理退款达到实付额置 4 已退款、部分退款置 3 退款中。此前退完恒显「已支付」。
- **F 后台 cfg 直改取消已付单**：`isPlatformCancelPaidOrder` 裸改 order_status 不退款，改为强制走后台取消售后退款链；未付单取消 patch 同步 pay_status 落 0。
- **G 余额支付补 order_status=0 守卫**：入口校验 + 5 处条件更新对齐 mark_paid，已取消单不可被余额支付复活。
- **I H5 预约块**：订单列表预约信息块显隐由 `payStatus !== 0` 改 `=== 2`（仅已付显示）。
- **H 回归口径**：线下认款 ==0 守卫、后台取消积分返还 ==0 条件随建单改 0 自然复活，无需改码；存量订正后 admin 按 pay_status 筛选口径复验（未支付=0 查得到正常未付单）。
- **存量订正口径**：pay_status=1 且 paid_amount=0 且无已付 paylog → 0（备份表 + 可回滚 SQL）；已完成 6 单（id 64-71）仅改 pay_status 不动 order_status、id 126 已付后取消不自动改，均点名留业务人工确认。
- 功能来源：原版有·我方改口径（paylog/order 两套状态口径混用为移植错误；退款回写与取消落值按统一状态语义收口）。

## 2026-12-10 批次 · PC 头部底线通屏修复（简约风漏线清除 + 跨境风分割恢复）

### 变更

- **背景**：首页头部装修底部有一条线未延伸到屏幕左右两头。现网为简约风（styleType=1）且装修 divider=none，本应无任何底线；实际出线来自 globals 早期通用 `.pc-header{border-bottom:1px solid var(--pc-border)}` 漏进简约风内层 `.pc-header`——该元素在 `.pc-container`（max-width 1600 / padding 38）内，线止于容器内容边缘，且无视 divider 配置照样出线。原版 `PcHeaderSimpleRuntime.vue` 的 `.pc-header` 只有 padding、无底边，分割由全宽层 `.pc-header-simple__header` 的 `pc-header-divider--*` 承载、通屏。
- **改法**：① header-source.scss 在 `.pc-header-simple .pc-header` 作用域内 `border-bottom:0` 清除漏线（通用规则不动，避免波及其他旧头部）；简约风选 border/shadow 时线/阴影在全宽 `__header` 层通屏（既有规则本就正确）。② 跨境风（styleType=2）modern.scss 此前对 `.page-container` 的 divider shadow/border 一律 `!important` 清零，配置选线/阴影也不出；现保留玻璃底、分割形态交回装修配置，线挂全宽 `.page-container` 通屏，颜色/粗细与原版 `PcHeaderOverseasRuntime.vue` 一致（1px #ededed / 双层柔影）。
- 功能来源：原版有（头部底部分割 divider 三态、通屏）；本批为我方移植层级错误修复，呈现口径不变。

## 2026-12-10 批次 · 支付状态误判修复：checkStatus 收口 + pay_status 语义统一

### 变更

- **背景（资金相关，核查报告 `~/workspace/nextrade-f2f-audit/REPORT.md`）**：建单把订单 `pay_status` 写成 1（注释误作「1=未支付」，与状态名映射 0=未支付/1=支付中/2=已支付冲突），`checkStatus` 未付时多处直返原始 `pay_status`，PC 前端以 `status > 0` 判成功——每个未付款订单轮询第一次就被前端判「支付完成」跳转，全部二维码渠道（当面付/易支付/码支付/微信/汇付/拉卡拉/YabandPay）中招。订单 DB 不会被置已付（不发货、不入账），危害为用户被误导以为付完、订单实际仍待付款。原版 `getCheckStatus` 同款直返写法，我方建单写 1 把它放大成必现。
- **① checkStatus 收口**：仅订单已付（pay_status=2）/paylog 已付/渠道查单确认返 1，其余一律返 0；删除全部 6 处原始 `pay_status` 直返与微信分支 `>0?1:0`。
- **② pay_status 语义统一（0=未支付/1=支付中/2=已支付/3=退款中/4=已退款）**：普通建单与拍卖中标建单未付改写 0；待付款自动取消扫描 `find_unpaid_before` 由 `=1` 改 `IN (0,1)`；全部「已付计数/统计」由 `pay_status > 0` 收紧为 `>= 2`（新人专享计数两处、代理购物券计数、销售统计三处、广告投放五处、相似用户推荐五处；Java 原口径 >0，支付中不再算已付）；AI 报表两处误用 `pay_status = 1`（把未付当已付统计）改 `>= 2`。线下认款要求 `pay_status == 0` 本就符合新语义，未动。paylog 表 `pay_status=1`（已付）为另一套口径，未动。
- **③ 前端纵深防御**：PC 渠道页轮询与收银台 Apple Pay 轮询成功判定由 `> 0` 改 `=== 1`（H5 原本即 `== 1`）。
- **④ 当面付网关硬化**：同步响应验支付宝 RSA2 签名（以 `{method}_response` 节点原始 JSON 为待签串，配置了支付宝公钥时缺 sign/验签失败整单拒绝）；precreate/query/refund 核对响应 `out_trade_no` 回显与请求一致。aggpay 头注释出处更正：原版有付款码形态、我方新增主扫 precreate 形态。
- 功能来源：原版有·我方改口径（checkStatus 直返为原版同款写法，本批按接口约定 1=已支付/0=待支付收口；建单写 1 为我方移植错误）。

## 2026-12-10 批次 · PC 商品页优惠券首屏直出（服务端注水）

### 变更

- **背景**：商品页（如 /product/sn0001563）优惠券区块后加载出现、顶动下方布局。根因与会员中心左栏同类：ProductDetailClient 的 coupons 初始为空数组、挂载后才在浏览器请求 `product/product/getCoupon`，首屏 HTML 无券区块。原版 CouponList.vue 在 setup 里直接调用 getProductCoupon() 但未 await（Nuxt SSR 不等它），同样不是首屏带出，且原版券列表主要在「更多优惠」弹窗内、可见面只有促销标签；我方券面板是页面内可见区块，后补的顶动更明显。
- **改法（服务端注水）**：① api.ts 新增 getProductCoupons：服务端无登录态预取 getCoupon（no-store、3s 超时），失败返回 null 与「无券 []」区分；② product-view 与头部/风格同批并发预取、initialCoupons 传给 ProductDetailClient，coupons 以注水数据初始化，首屏 HTML 直接带券区块；③ 客户端 getCoupon 请求只在注水失败（回落旧路径）或本地有登录态时发。
- **登录态边界**：token 只存 localStorage，服务端注水拿不到 isReceive（已领取）与会员等级过滤；登录用户首屏先按通用券直出，挂载后带 token 刷新一次校正按钮状态（只换状态、不再整块后补）；若等级过滤使登录态券单变短，刷新时区块高度可能微调。未登录访客删掉一次客户端请求。
- 功能来源：原版有（商品页优惠券 getCoupon + 领取）；首屏注水为我方既有服务端预取机制的延伸，呈现口径不变。

## 2026-12-10 批次 · PC 会员中心左栏开关项首屏直出（服务端注水）

### 变更

- **背景**：会员中心左栏「发票申请 / 增票资质」（common/config/base 的 canInvoice/invoiceAdded）与「会员实名认证」（common/config/authGate 的 closeAuth）此前由 MemberNav 挂载后在浏览器里发两个请求才补画，首屏先按全关渲染、请求回来 3 项后补并顶动下方菜单。原版 Nuxt 在 app.vue await 配置后才渲染、开关进全局 store 随首屏下发，左栏一次出全；我方服务端其实已把 base 预取进 header-bootstrap（给头部用），左栏未消费、又重复请求了一遍。
- **改法（服务端注水，与系统模式同构）**：① authGate 加进 getHeaderBootstrap 服务端并发预取名单（与 base 同批、300s 缓存，后台改开关最迟 5 分钟生效，与头部配置口径一致），PcHeaderBootstrap 与 readHeaderBootstrap 同步增 authGate 字段；② 新增 src/lib/member-nav-seed.ts + MemberNavSeedProvider：RootLayout 预取后 buildMemberNavSeed(base, authGate, systemMode) 归一化，经 context prop 传给左栏，SSR 首帧与 hydration 首帧读同一份 prop 值、天然一致（首版曾用服务端模块状态注入，冒烟实证 layout 的 RSC 模块图与 MemberNav 的 client 组件 SSR 模块图不共享实例、SSR 左栏仍按全关渲染，遂改 context 通道）；③ MemberShell/MemberNav 接口增可选 navSeed/seed 初始值 prop，缺省读种子；MemberNav 删除挂载后的 base 与 authGate 两次客户端请求，config/closeAuth 首帧定稿——开关开启 3 项首屏直出、关闭首屏即不出现；④ 系统模式同改为首帧同步读种子（原 useEffect 后置，giftcard/mall 模式下有先出现后消失的反向闪现），现网 all 模式无可见变化。连带收益：base 的 integralName（积分明细名）与 productCommentEnabled（评价晒单显隐）亦首帧定稿。
- **不动**：角标数字（评价晒单/优惠券）与售后红点的挂载后补数机制保留（原版同款，只补数字不顶布局）；useAuthGate 其它消费方（价格门控等）未动。bootstrap 预取失败时种子回落全关，与旧客户端请求失败兜底一致。
- 功能来源：原版有（app.vue await 配置后渲染、左栏一次出全）；注水链路为我方既有 header-bootstrap 机制的延伸。

## 2026-12-10 批次 · PC 结算页双层容器拆除，恢复原版单层几何

### 变更

- **背景**：结算页 `/order/check` 布局核查（`~/workspace/nextrade-checkout-audit/REPORT.md`）实锤现网为双层容器嵌套，原版只有一层：外层 `main.pc-checkout-page > div.pc-container`（基础口径 min 1264 / max 1600 / 两侧 38，被 modern.scss 尾部 `.pc-container{max-width:1440px;padding:0 40px}` 覆盖为 1440/40、min 1264 保留），内层 CheckoutClient 的 `div.flex_csb.container` 又带 min 1264 / max 1600 / 两侧 38。双层 padding 叠加使两栏可用宽在视口 ≥1440 时仅 1284px、左栏最宽 900px（原版单层 1600/38 内容宽 1524、左栏约 1140px）；视口 1264–1343 段内层 min-width:1264 超过外层内容宽（视口−80），在设计最小宽度附近反而横向溢出最多 80px。另有死选择器 `.mp-check .order-check-page > .container`（根节点同带两类、后代组合子永不命中，原版 check.vue 同名规则无 `.mp-check` 前缀为活规则）。
- **改法（只动结算页作用域）**：① CheckoutClient 四个渲染分支（加载/未登录/错误/主态）的 `flex_csb container` 摘除 `container` 类，内层容器拆除，两栏直接吃外层内容宽；② globals.scss 在 `.pc-checkout-page` 旁新增作用域覆盖 `.pc-checkout-page > .pc-container { max-width: var(--pc-home-max-width, 1600px); padding-left/right: var(--pc-home-padding-x, 38px) }`（同 `.pc-home > .pc-container` 先例，特异性压过 modern.scss 的 1440/40 及其 ≤900px padding 规则），结算页容器口径与头部容器（1600/38）对齐、恢复原版单层几何；modern.scss 全站 `.pc-container` 覆盖未动，其他页面不受影响；③ core-order.scss 删除死选择器 `.order-check-page > .container` 一条。
- **几何对照**：视口 ≥1600 时内容宽 1284→1524、左栏 900→1140px；视口 1440 时左栏 900→（1440−76−384）980px；1264–1343 视口段横向溢出（最多 80px）消除，视口 1264 时左栏 804px。min-width:1264 本身保留（原版纯 PC 口径，去留待产品裁定）；左栏弹性布局、商品列重排、窄屏单列、赠品 grid 启用等设计改版未做。
- 功能来源：原版有（单层容器几何，check.vue CommonPageContainer + global.less .container）；双层嵌套与死选择器为移植引入的偏离，本批向原版收敛。

## 2026-12-10 批次 · PC 顶部搜索按钮去文字、只留 icon 并改主题色

### 变更

- **背景**：用户点名商品详情页顶栏搜索按钮——去掉「搜索」两字、只保留 icon、颜色改主题色。核查实锤：按钮组件 `PcSearchBox` 本就是纯 icon（aria-label/title 保留「搜索」语义），「搜索」文字由 header-source.scss 中简约风页头（`.pc-header-simple`，现网首页与商品详情页同款）与购物车页头（`.pc-header-cart-content`）的 `.search-submit::after { content: var(--search-btn-text, "搜索") }` 生成，且该口径下 svg 被 `display:none` 隐藏、按钮为主题色底白字。
- **改法（顶栏三套实现统一）**：简约风/购物车页头删除 ::after 文字规则、svg 恢复显示；主头部（`.pc-header-runtime`，含 modern.scss 渐变按钮规则与 globals.scss 基础规则）同步改为透明底。按钮统一为透明背景、44×32 点击区（主头部高 36）、hover 降透明度；icon 颜色取主题色变量 `var(--general)`（后台「装修 → 主题风格」注入，现网 #65c4aa），装修配置了搜索强调色（searchColorType=2）时经既有 `--pc-header-search-accent` 覆盖，`PcSearchBox` 的 accent 内联样式由 backgroundColor 改为 color。`PcHeaderSimple`/`PcHeaderCartContent` 中已无消费者的 `--search-btn-text` 注入一并摘除。
- **残留规则清理**：cart-modern.scss 尾部旧文字按钮规则（自适应宽度 min-width:72px + `.i-icon{display:none!important}` 隐藏 IconPark 外层 span）一并撤销改 44px 纯 icon，否则 icon 会被藏掉只剩空按钮（产物 CSS 核对抓获）。
- **范围**：覆盖全部走 `PcSearchBox` 的顶栏（首页、商品详情等内页、购物车页，简约风与主头部两变体）。店铺页双按钮（搜本店/搜全站，`PcShopSearchInput`/`ShopHeader`）语义不同，未动；搜索输入框、下拉、热词、建议未动。
- 功能来源：原版有·我方改口径（原版 DefSearchNew 为图标按钮，我方此前按购物车页文字按钮对齐，本批按用户指示改回纯 icon 并以主题色着色）。

## 2026-12-10 批次 · PC 首页性能：热访问 CLS 间歇回流定性与修复（HP-CLS）

### 变更

- **定性结论：原有毛病为根源，阶段三模块异步化放大，非阶段三新引入。** 扩大采样（chrome-headless-shell、1440×900、同 context 热缓存、prime 后 12 次×12s 观察窗）：现网改造后版本 3/12（25%）出现单帧 0.27469 的 layout-shift（约 1.4s、受影响 run CLS 0.2815，其余 0.0068–0.0074），shift sources 为 `.decorate-renderer__module.home-warp__item` 多个模块。回滚点旧包（pc_pre_perf6，commit 44d105e / BUILD_ID 1TVuebyAyo5bOq1PBIHI-）本机 next start 同法采样：6/12 出现大 shift、受影响 CLS 0.0746（单帧 0.0146–0.0586、约 950–1240ms、sources 同为 home-warp__item 同一纵带），干净 run CLS 0.0014，呈奇偶交替。两版 shift 元素与机制完全对应，改造后单帧幅度约旧版 3.8 倍。
- **根因机制**：阶段二预取分层下，首页 13 个模块中无通栏模块，关键界只覆盖首个内容模块（pc-home-quick-nav，不取数），其余 10 个可预取模块全部为非关键；非关键模块仅在 30s 模块缓存已结算时才注水（__initialData），缓存未命中/过期时不注水、改走客户端取数，期间各模块临时态高度与数据态不一致（pc-product 仅标题壳 62px → 数据态 420–764px；pc-product-group 骨架 columns×3=18 张约 1311px → 510px；pc-recommend-product 壳 62px → 714px），数据到达整段跳变。逐帧状态 + 文档 __initialData 计数相关性实证：注水 10/10 的 6 次零 shift，注水 0 的 2 次大 shift（约 0.57 / 0.27）；从未出现 Suspense fallback 状态。阶段三 next/dynamic 把各模块的临时态→数据态切换推迟并同步化到同一帧，故单帧幅度放大。server-prefetch.ts 在旧版与现版逐字相同，page.tsx 唯一差异为旧版不传 criticalCount。
- **修复（提交 a0a97737，5 文件，不改变模块展示语义与顺序）**：① `server-prefetch.ts` 非关键预取宽限等待——未就绪条目在 SSR 内最多再等 1200ms（NONCRITICAL_GRACE_MS，Promise.race 封顶）让其结算后注水，超时仍回落客户端取数；文件头与 PrefetchDecorateOptions 注释同步 HP-CLS 口径。② 客户端取数兜底骨架按预期个数占位：`prefetch-shared.ts` 新增 decorateProductListExpectedSize（与取数 size 同口径）；PcProduct loading 时按预期商品数（上限 columns×4）渲染同构骨架卡（photo 1:1 + 两行 dec-skeleton-line，卡高与真实卡差约 4px）；ProductGroup 首次骨架数对 ids 型分组改用 productList 有效个数（productGroup/all 型维持 columns×3）。③ `app/page.tsx` HP-01 注释改宽限等待口径。
- **部署**：build-pc run 48517377964（head a0a97737）success，产物 nextrade-pc.tgz sha256 与包内记录一致、三件套齐备；服务器冒烟（隔离目录 + 线上 package.json/node_modules）冷实例首访 __initialData=10/10、首页/登录 200（旧版同法首访为 0）；换包上线 BUILD_ID zIG01yCgrkQI5dZA84HOO，回滚点 /www/backup/pc_pre_clsfixed（上一构建 csssplit 版 OrwAXBcn1ckZR02gQWiLM），public/ 逐文件 md5 核对一致，服务 active、首页/登录/搜索/HTTPS 均 200。
- **复测闭环（同法）**：trace 采样 8/8 注水 10/10、零 shift（含 30s 静置后冷模块缓存首访，宽限等待生效的直接证据）；热缓存 12/12 CLS 0.0068–0.0074、无 >0.1 间歇 shift（修复前 3/12 为 0.2815）；冷缓存中位 CLS LAN 0.0073 / Slow 4G 0.0075（基线带 0.007–0.009）。代价如实登记：模块缓存过期窗口内的请求 TTFB 上升、封顶约 1.2s（生产冒烟冷实例 10/10 在宽限内结算；本机经代理冷实例 9/10、prefetch 段 1209.8ms 触顶）；复测期 VM 出口代理至 OSS 图片主机路径拥塞（数十图片请求悬挂、load 事件超时），FCP/LCP 本轮不可比、未宣称，goto 改 domcontentloaded 后完成采样（CLS 观察口径不变）。

## 2026-12-10 批次 · PC 首页性能：core-pages / pages-source 大块 CSS 按域切分专项

### 变更

- **core-pages.scss（209,456 B）整表按域拆分、根布局摘除**：该文件 26 个小节全部包在 `.mp-*` 作用域内（生成脚本 gen-core-pages-scss.mjs 产物），按根类实际引用面归属——商品详情 18 节（mp-item/mp-product-*/mp-b2b-*/mp-shop-info 等，引用面 ProductDetailClient/ProductLayouts，item 与 product 两段共用）迁 `core-product.scss`（134,972 B），由 item/product 段 layout 在 product-detail-styles 之前引入；结算/支付 8 节（mp-pay/mp-pay-dialog/mp-check*，引用面 PayClient/CheckoutClient）迁 `core-order.scss`（74,993 B），由 order 段 layout 引入。原文件删除，根布局不再引入。注意：重跑 gen-core-pages-scss.mjs 会重新生成 core-pages.scss，须先同步脚本输出目标（已在两份新文件头注明）。附带核查：exchange/[id] 页头注释称其样式来自 core-pages 的 .mp-item，实查 ExchangeDetailClient 不引用任何 mp-* 类（用 exchange-detail-*/pds-sku__*，分别由 globals/product-detail-styles 提供），注释为移植初期旧述，兑换详情不受本次切分影响。
- **pages-source.scss（96,735 B）按小节归属拆分**：104 个小节逐节以「横幅来源页 + 根类在 ts/tsx 全量引用面 + 组件引用链」定域，88 节迁出为 9 份域文件，由对应路由段 layout 首位引入（在段既有样式之前，级联关系与拆分前逐项保持）：pages-member（37,339 B，会员全组含 mc-* 历史层）、pages-product（22,488 B，.pdp/.pc-product-detail 全组）、pages-search（7,561 B）、pages-auth（6,038 B）、pages-shop（4,713 B）、pages-article（3,346 B）、pages-join（3,302 B）、pages-order（2,360 B）、pages-chat（1,306 B）；全局残留降至 11,057 B。本文件大半小节的根类在现行标记中已无引用（mp- 化与 -modern 文件接管后的历史层），按来源域归位、加载面收窄，不改变现行渲染。
- **保留全局登记（不硬拆）**：滑块验证码 VerifySlide 全组（登录/注册/会员询价跨域共用）、ProductCard 还原组（首页装修亦引用）、空状态 .no-result 组（会员多页 + 结算共用）、:root 设计令牌与 .semi-button 通用圆角、混装四域的移动端溢出修复 @media、优惠券详情与秒杀小节（coupon/seckill 段无 layout 引入点）。另 `.pc-search-tabs` 一条 !important 规则与 modern.scss 同名规则靠级联先后取胜，单独留存全局保序（碰撞扫描实证的唯一真翻转点）。
- **级联等价与逐字性证据**：迁出规则与 modern.scss、globals 尾部、留存全局后段三组做 (media/选择器/属性) 碰撞扫描，除上述已 carve-out 一条外无真翻转（余为同值声明）；pages-source 全部非空行多重集切分前后严格相等，core-pages 规则 1,317 条解析核对全等（仅原 8 行文件头替换为两份定制文件头）；每个输出文件大括号计数平衡。本批只动样式文件组织与引入点，未改任何组件结构/类名/业务代码。
- **验证与部署（同批完成）**：build-pc run 48514328913（head `d9268d0e`）success。产物口径：首页 CSS 1,579,363 B / 205,998 B gzip / 9 文件 → **1,367,135 B / 176,677 B gzip / 8 文件（−13.4% / −14.2%）**；各域标志选择器在对应段 chunk 中逐一命中、首页 chunk 中消失（modern.scss 自有的 .pdp__crumb/.mc-wrap 覆盖规则为原全局内容，未动）。已部署上线（BUILD_ID `OrwAXBcn1ckZR02gQWiLM`）：隔离目录冒烟（产物包 + 线上 package.json + 软链 node_modules，首页/登录 200、三件套齐备、sha 与 CI 一致）后换包，服务 active、HTTPS 首页/登录/搜索 200、会员 307（预期跳转）、首页实引 8 个 CSS 与产物清单一致且均为 text/css；回滚点 `/www/backup/pc_pre_csssplit`。
- 功能来源：我方新增（性能治理）。量化结果以本批 build-pc 产物核对为准，部署后线上抽验。

## 2026-12-10 批次 · 装修发布 → PC 首页缓存失效接线（HP-09 发布侧）

### 变更

- **背景**：PC 侧 `/api/revalidate` 失效入口与 `home-decorate` 标签已在性能阶段二就绪、生产密钥已配置在 PC 服务，但发布侧无人调用，装修发布后首页最坏要等 60 s TTL 自然过期。
- **接线点（服务层汇聚）**：`DecorateService` 新增 `notify_pc_home_revalidate`，在装修数据真正落库生效后 best-effort 通知 PC 失效：`publish`（管理端发布路由、MCP `decorate_publish` 免审核直发、审批中心审批通过后执行三条路径的共同汇聚点，两个落库分支全接）、`set_home`（首页标记变更直接决定前台取哪一页）、`update`（入参触碰 `data`/`status`/`is_home` 时，含新建语言子页带 data 的分支）、`update_field`（白名单字段 `is_home`/`status`）、`create`（新建即已发布或置首页时）。
- **未接路径（逐条核对后不需要）**：`save_draft` 只写草稿、前台只取已发布数据；`copy` 副本恒 `is_home = 0`、不改变首页取数；`binding`/`cancel_binding` 改的是 H5 绑定关系、与 PC 首页装修数据无关；删除类（`del`/`batch del`）非发布动作，维持 TTL 口径；站点克隆为整体导入的低频管理操作，未接。
- **失败口径**：独立 tokio 任务执行、2 s 超时，失败/超时只记 warn 日志，绝不阻断或拖慢发布本身；成功记 info 供日志核对。密钥不进任何日志。
- **配置**：后端环境变量 `NEXTTRADE_PC_REVALIDATE_SECRET`（与 PC 侧 `PC_REVALIDATE_SECRET` 同值，服务器 systemd drop-in 注入、0600、未入仓）与可选 `NEXTTRADE_PC_REVALIDATE_URL`（缺省 `http://127.0.0.1:3005/api/revalidate` 同机直连）；未配置密钥时跳过通知并记 warn，行为与接线前一致。密钥严禁硬编码/入仓/回显。随本批后端部署上线；「真实发布秒级生效」待下一次真实装修发布时终验（本次以入口直调 + 首页重新拉取 + 代码路径核对完成验证，未实际发布装修内容）。
- 功能来源：我方新增（性能治理 HP-09 收尾）。

## 2026-12-10 批次 · PC 首页性能架构优化阶段六：部署与验证交付

### 交付

- **部署上线**：阶段三–五合并构建（build-pc run 48505630309，head `4e003d15`，BUILD_ID `i1SFA7pc8Y7LIlNoab2D4`）已部署至 battery.recy.cc。上线前在服务器隔离目录按生产布局冒烟通过（产物包 + 线上 package.json + 软链线上 node_modules，首页/登录 200、三件套齐备、sha 与 CI 校验一致）；换包后服务 active、HTTPS 首页/登录 200、线上 HTML 命中新 BUILD_ID。回滚点 `/www/backup/pc_pre_perf6`（上一构建 `1TVuebyAyo5bOq1PBIHI-`）。
- **量化结果（产物口径，与阶段一基线同法）**：首页初始 JS 1,599,782 B / 约 463.6 KB gzip → 1,434,579 B / 400,479 B gzip（−10.3% / −13.6%）；首页 CSS 2,014,633 B / 约 270 KB gzip（14 文件）→ 1,579,363 B / 205,998 B gzip（9 文件，−21.6% / −23.7%）；浏览器冷缓存 CSS 传输 432 KB → 366 KB、总传输 ≈2.61 MB → ≈2.26 MB；冷缓存 CLS 保持 0.007–0.009。FCP/LCP 因复测网络路径与基线不同（多一跳转发代理、时段不同）噪声覆盖差异，未宣称改善或退化，详见最终报告。
- **PC_REVALIDATE_SECRET 已配置**：systemd drop-in（0600）注入、服务器本地生成、未入仓；`/api/revalidate` 无密钥 401 / 带密钥 200 实测通过（发布侧调用接线仍未做，TTL 维持 60 s 的决策继续有效）。首轮部署脚本 xtrace 曾把第一版密钥值写进服务器部署日志，该值已即时轮换作废并擦洗日志，现行值为轮换后的第二版。
- **功能回归**：首页 13 个装修模块全部渲染（无空块/错误块/残留占位）；预览模式（previewId）200 + 预览横幅；中英文（lang 属性）正确；/search、/cart、/shop、/login 200，/member 307、/item 308 为预期跳转；SSR HTML 实测含 `fetchPriority="high"` ×2。
- **未解决项（如实登记，详见最终报告）**：发布侧 revalidate 接线、HP-08 双语言 canary、热访问个别次模块高度塌缩型 CLS 回流（成因未定论，建议扩大采样立项）、layout 分段计时未进首页内联输出、core-pages/pages-source 按域切分专项、INP 未测。
- 最终报告：`docs/performance/home-performance-final.md`。功能来源：我方新增（性能治理）。

## 2026-12-10 批次 · PC 首页性能架构优化阶段五：架构整理（克制）

### 变更

- **占位高度查表口径修正**：阶段三渲染器给非关键模块 Suspense 占位时按 `item.type` 查注册表高度，但 contract 旧链模块的注册表键是适配器产出的组件名（如 ContractCatProduct），与 type（pcCatProduct）不一致、恒落默认 200px。现改为适配器命中时按 plan.component 查表；空白模块（pc-spacer / Spacer）的占位改为按其配置 `blankHeight` 给值（与组件实际渲染高度同源），其余仍按类型估算。
- **阶段三 CHANGELOG 口径订正**：阶段三批次中「非关键模块用注册表登记的占位」一句与最终实现不符——next/dynamic 的 options 必须是对象字面量（构建期校验），占位实际由渲染器以 Suspense fallback 实现（向前修复提交 5d9f135f），注册表只登记类型 → 组件与估算高度。本节予以订正，行为以代码为准。
- **单一口径确认（核查无改动）**：模块类型 → 组件的唯一登记点为 `registry.tsx`（PC_LOADERS / CONTRACT_LOADERS 两张表同文件同机制）；拆分前的 PC_MODULE_REGISTRY / CONTRACT_COMPONENTS 已收敛为注册表的兼容导出，仓内其余消费方（ShopHomepageClient、DecoratePreview）经 modules.tsx barrel 引用同一份定义，无第二套类型表。渲染器内的 FULL_WIDTH_TYPES 是版式分类（整行/分列）而非加载口径，不属重复定义，保留。
- **明确不做的登记**：core-pages.scss（209 KB，跨订单/支付/会员多域）与 globals 内 pages-source.scss（跨商品详情/会员退货两域）未在阶段四拆分——其选择器归属非单一路由，强拆的回归风险大于首页收益（两者合计约占首页 CSS 剩余 1.58 MB 中的大头），留作后续按域切分专项；阶段二/三/四无其他临时痕迹（无调试代码、无临时文件入仓）。
- 功能来源：我方新增（性能治理）。本批只落 main 不部署，部署与复测在阶段六统一进行。

## 2026-12-10 批次 · PC 首页性能架构优化阶段四：资源加载（HP-02/HP-04）

### 变更（问题 → 改法 → 影响）

- **HP-04 首屏主图优先级**：问题——营销通栏（HomeHero）与契约 Banner（ContractBanner）的主图 `loading="lazy"`，全模块 0 处 fetchPriority，Slow 4G 冷缓存 LCP 基线 5,112 ms。改法——HomeHero 轮播首帧改 `loading="eager"` + `fetchPriority="high"`、其余帧 lazy + `fetchPriority="low"`；ContractBanner 主图（单图非轮播）改 eager + high，其余配图维持 lazy。Banner2/GroupBanner 的 eager 是轮播就绪门控逻辑所需（图未就绪不翻页），按审计口径未动。尺寸/比例沿用既有 CSS 框体，未新增占位体系，CLS 口径不变。影响——首屏主图不再与非首屏图同等排队；仅通栏模块自身首图受益，不把所有 Banner 一律设最高优先级。
- **HP-02 CSS 按路由拆分**：问题——根布局全局引入 24 个样式文件 + globals.scss 再 @import 8 个，构建后首页背 14 个 CSS 文件、2,014,633 B 原始 / 约 270 KB gzip 全部渲染阻塞，会员/店铺/入驻/聊天等与首页无关的样式全站每页同付。改法——按归属把 21 个根布局 import 与 globals 内 3 个 @import 移出全局，改由对应路由段 layout 引入：member 九件（member-base/order/order-modern/invoice-modern/group-modern/comment-modern/history-modern/pages/home）→ member 段；shop-page → shop/shopcategory 段；join-page → join/joining 段；exchange-page → exchange 段；chat-page → chat 段；auth 三件（auth-page/auth-element-base/auth-modern）→ login/register/oauth 段；search-variants/search-page/catalog-page → search/category/list 段组合；article-help/article-side → article/help 段；globals 内的 cart-modern → cart 段、product-detail-styles → item/product 段、auction → auction 段。拆前逐文件核过选择器归属（文件名域与选择器前缀一致）；段内相对顺序与原根布局 import 顺序一致，段 CSS 在 Next 的级联中位于根布局 CSS 之后，与原「globals 在前、专属样式在后」的覆盖关系一致（cart-modern 须晚于 modern.scss、product-detail-styles 须居尾两条硬约束在新结构下仍成立）。保留全局未拆：semi.css、pc-global-utils、globals 本体及其 header-source/modules-source/decorate-source/pages-source/modern @import（头部与装修样式为首页刚需；pages-source 跨商品详情/会员退货两域、core-pages 跨订单支付等核心页，本批不拆，登记为后续项）。影响——首页 CSS 总量下降（量化数字以本批 build-pc 产物核对后记入阶段六最终报告）；各专属页面的样式改由本段加载，视觉口径不变（阶段六做主要页面样式回归自查）。
- **字体复查（只记录不改）**：网站字体走后台配置的 unicode-range 切片 CSS（`<link rel=stylesheet>` 按语言注入），浏览器按用字分片下载，机制合理；iconfont-pc 为单份外部样式表。未发现字体文件本体阻塞或全量预加载问题，本批不动。
- 本批范围红线：未碰服务端数据链与模块加载架构（阶段二/三已落）、后端协议、模块展示顺序；无新增依赖。功能来源：我方新增（性能治理）。本批只落 main 不部署，部署与复测在阶段六统一进行。

## 2026-12-10 批次 · PC 首页性能架构优化阶段三：模块加载架构（HP-03）

### 变更（问题 → 改法 → 影响）

- **HP-03 装修模块单体拆分**：问题——全部装修模块写在一个 288,310 B 的 `'use client'` 单文件 `src/decorate/components/modules.tsx` 里静态定义，构建后形成单个 210,232 B chunk 整包进首页初始 JS（基线初始 JS 1,599,782 B 原始 / 约 463.6 KB gzip）；无关键模块优先级、无按需加载、渲染层无逐模块错误隔离（原版 criticalModuleCount + defineAsyncComponent + Map 缓存机制未承接，阶段一审计 O-1/O-2/O-6）。改法——机械拆分（逐组件原文搬运、零改写）：共享工具/小组件/取数 hook 进 `src/decorate/components/modules/shared.tsx`，33 个模块组件各拆为 `modules/<组件>.tsx` 独立文件；新建唯一注册表 `src/decorate/components/registry.tsx`（类型 → 组件文件 → 加载策略一处登记），组件经 `next/dynamic` 按类型异步加载、Map 缓存复用同一组件定义（与原版机制同构）；`modules.tsx` 收窄为渲染器本体 + 兼容 barrel（既有导入路径与导出名 PC_MODULE_REGISTRY / CONTRACT_COMPONENTS / countdownParts / PageModule 不变，注册表另以兼容形态保留同名导出）。影响——非首屏模块 JS 不再进首页初始 chunk（量化数字以本批 build-pc 产物核对后记入阶段六最终报告）；模块数据仍走页面层预取注水 + 既有客户端取数路径，模块内部不新增请求；装修协议、展示顺序、多语言、预览模式行为不变；kebab 20 类型与 contract 16 个 camelCase 类型渲染路径全保留。
- **加载优先级与预取分层同口径**：渲染器新增 `criticalCount` 入参，与阶段二 server-prefetch 的 isCritical 同源判定（首页 page.tsx：通栏批全部关键、容器内批首个可见模块关键；装修预览等其他调用方不传 = 全部关键，保持原行为）。关键模块直接渲染（SSR 完整输出、chunk 随 SSR 预加载、无占位）；非关键模块用注册表登记的按类型估算高度占位（占位只出现在客户端导航的 chunk 加载间隙，首页 SSR 路径直接输出完整内容，不参与首屏、不影响现行 CLS 0.007 口径）。未知类型仍走 contract 适配器 → Fallback 降级，不拖垮整页。
- **逐模块错误隔离（O-6 补齐）**：渲染器为每个模块套 `ModuleErrorBoundary`，单模块渲染/加载抛错只降级为该模块空块并打 `[decorate]` 错误日志，其余模块与整页不受影响。
- 本批范围红线：未碰 CSS 拆分与图片优先级（阶段四）、服务端数据链（阶段二已落）、后端装修协议；无新增依赖。功能来源：我方新增（性能治理）。本批只落 main 不部署，部署与指标复测在阶段六统一进行。

## 2026-12-10 批次 · PC 渠道页按原版看齐（核对报告差异 5/6/7/10/16 + 差异 14 评估）

### 修复

- **定性（原版有 · 我方走样，用户 2026-12-10 裁定收银台剩余差异全部按原版修）**：依据 `~/workspace/nextrade-paycheck/REPORT.md` 与原版一手源码（`java-b2b2c-overseas-ref` 的 `view/pc/pages/order/` 各渠道页），本批修各渠道页 `PayChannelClient` 一侧差异及收银台 `PayClient` 的 yunpay 落点与 premium 守卫；与主页线（差异 2/3/4/8/9/11/15）在 `PayClient.tsx` 上交叠，已在该线落 main（head `097107c0`）之后逐处重放本线改动、其签名（品牌图映射/成功确认弹窗/默认微信/线下区恒显）逐一回验保留。差异 12/13/19 为我方有意改动，不动。
- **差异 5 渠道页金额**：原版 `yunpay.vue:10` / `yabanpay.vue:10` 顶部金额绑 `totalAmount`，其余渠道页绑 `unpaidAmount`；我方统一用 `unpaidAmount ?? orderAmount`，现改为 yunpay/yabanpay 两页用 `totalAmount`（`PayOrder` 补 `totalAmount` 字段），其余渠道维持现行兜底不动。
- **差异 6 二维码尺寸**：原版 qrcode-vue 以 size=500 渲染、CSS 显示 300px；我方生成/显示均为 220，现渠道页两处出码改生成 500×500、显示 300×300（img 属性与 `.pc-channel-qr` 同步）。收银台页内出码（260）随差异 10 整段摘除，不再存在。
- **差异 7 右侧示意图**：原版各渠道页二维码右侧为真实图（`assets/images/wechat/`：yunpay 按 type 换 weixin/zfb/yunshanfu 图 270×270、yabanpay 同规则、wechat/huifu/lakala/yeepay 为 phone-bg 手机图 330×420），我方原为虚线框文字占位，现恢复为真实图。图源点名：原版海外仓与 tigshop 演示站均未含此图，最终在 tigshop 官方开源仓 `tigshop/tigshop` master 的 `php/public/pc/_nuxt/` 构建产物中找到同批图（phone-bg/weixin/zfb/yunshanfu 四张，尺寸与原图一致），已落仓 `pc-semi/public/assets/images/wechat/`。我方新增渠道 epay/codepay/alipayf2f 无原版图，保留文字占位。
- **差异 10 yunpay 落点**：原版 `payLink` 中 yunpay 三子渠道（wechat/alipay/yunshanfu）跳 `/order/yunpay` 独立渠道页，我方原走收银台页内二维码兜底（自带轮询、超时 Toast、付款钮 `!!qr` 禁用、「取消扫码」钮均为连带走样），现 `buildPayLink` 补三条 yunpay 跳转，页内出码兜底整段摘除（含其轮询与取消扫码钮）；渠道页自身的二维码超时态现行已是原版同款「已超时，点击刷新」占位，无需改。注：主页线差异 4 刚为页内轮询成功路径补的「订单支付成功」确认弹窗随该路径摘除而失效，弹窗组件本身保留供 Apple Pay 路径使用。
- **差异 16 yunpay 页眉标题**：原版 `yunpay.vue` 的 CommonHeader title 写死 `"YunPay"`，我方走渠道名映射，现 QR 分支页眉对 yunpay 写死 `YunPay`；页内 h1 仍按原版走 `payTypeFormat` 映射，不动。
- **差异 14 premium 高级会员（评估结论：只复刻原版已有的半成品部分）**：原版 `pay.vue` 快照中 premium 相关 ref（premiumOrderCreated/premiumBalanceEnabled/premiumDraft/premiumPaymentStarted 等）只声明、从未赋值，余额支付区与结果区只有 CSS、无模板块。本批只落原版实际生效的守卫：`isPremiumOrder` 判定（`orderType=premiumMember` 或 `premium=1`）、订单号行对 premium 恒不显示（其 v-if 依赖的 premiumOrderCreated 恒假）、线下区对 premium 不显示、付款钮区在 premium 且无在线方式时隐藏、支付区显隐条件补 premium 且余额大于 0 一项（`PayOrder` 补 `balanceAmount` 字段）；余额支付区/结果区模板不自行补完。附带点名：原版 `.premium-balance-box` / `.premium-payment-result` 的 CSS 我方 `core-pages.scss` 已有，但圆角为 6px、原版为 8px（移植时的全站圆角归一），本批未动该文件。
- 登录态点验（渠道页真实出码、金额、示意图、yunpay 跳转）需登录后真实订单触发，本线无登录凭据，部署后仅验四张示意图的公开 URL（200 + image/png + 字节数），页面内渲染如实标注未点验。

## 2026-12-10 批次 · PC 首页性能架构优化阶段二：服务端数据架构（HP-01/05/06/07/09/10）

### 变更（逐项：问题 → 改法 → 影响）

- **HP-05 布局链并发化**：问题——根布局 `app/layout.tsx` 的地区种子（getRegionSeed）与语言包（loadServerLocale）与第一批请求（头部预取/主题/运营代码）互无数据依赖，却排在其后串行等待；其中 IP 定位 no-store 不可缓存，无省份 cookie 的访客每次请求都在布局关键路径上等一次定位往返（3s 超时上限）。改法——五路同批启动（先建 promise 后统一 await，地区/语言仍在 SSR 内定稿）；IP 定位加进程级短缓存（键=IP、只缓存成功定位、TTL 60s、上限 500 条，超时口径与地区正确性不变）；loadServerLocale 对内置 zh-CN/en-US 直接跳过网络请求（翻译已随构建产物打包）。影响——全站 TTFB 的串行尾巴消除；主题/语言/地区无闪烁、无串味；唯一行为变化在畸形货币 cookie 的异常路径（地区种子改为照常解析，此前会被异常吞掉连带跳过）。
- **HP-01 预取分层与缓存**：问题——首页返回 HTML 前 await 全部可见模块的服务端预取，非首屏与首屏同等阻塞；预取一律 no-store、每次访问全额重付、无并发上限，推荐模块智能模式内部还有 cohort→hot→普通串行三流（单模块最坏约 9s）。改法——`server-prefetch.ts` 按「首屏关键模块阻塞、其余非阻塞」分层：首页关键界取保守口径（全部通栏模块 + 首个可见内容模块，page.tsx 经 isCritical 判定），关键模块照旧注水阻塞，非关键模块本次不注水（客户端走既有取数路径，不白屏不丢模块）、预取在后台继续并写入模块级缓存；匿名预取结果按「模块类型 + 配置」做 30s 跨请求缓存（全部为匿名公共口径、不读 cookie/headers，个性化数据不入缓存），后续请求命中已就绪缓存直接注水；全部预取 fetch 经统一并发闸（上限 4）；推荐三流改并发拉取、合并/去重/打分仍按原顺序执行（入池结果与串行口径一致）。影响——SSR 阻塞面从「全部模块」收窄到「通栏 + 首个内容模块」；失败隔离与注水 CLS 收益（基线 0.007）保持不变；冷缓存首访的非关键模块回到改造前的客户端取数形态，暖缓存后全量注水。
- **HP-06 渲染策略决策记录**：新增 `docs/performance/rendering-strategy-decision.md`——定案布局个性化（货币 cookie/IP 地区/语言头）保持 SSR 按请求注入、不客户端化；正式模式保留 `force-dynamic`（删除评估结论：布局个性化与 searchParams 预览任一都使静态化不可能，删标记收益为零且有预渲染误判风险），缓存下沉到数据层、页面 HTML 不进公共缓存；预览（previewId）恒 no-store 与正式缓存隔离；个性化数据与共享缓存的边界逐项列明。
- **HP-07 isNewHome 修正**：问题——`homeStyleVersion` 被读出后从未使用（死变量），分流只看模块形态，与原版「版本优先、形态兜底」口径不一致。改法——page.tsx 按原版判定逐字恢复：版本字段显式为 new/old 时以版本为准走模块渲染（新旧两链均由 DecorateRenderer 渲染、旧链经 contract 适配器），仅版本缺失时按形态判定；declaredStyle 死变量消除；PageModule 补 `homeStyleVersion` 正式字段。影响——现网装修数据（kebab/camel 可渲染形态）渲染结果无变化；仅「版本与形态矛盾」「版本已声明但形态全不认识」两类边缘配置的行为由偏离原版改为对齐原版（判定对齐表见决策记录附表）；LegacyHome 收窄为接口报错/模块为空/版本缺失且形态全不认识时的数据异常兜底。
- **HP-09 失效通道**：问题——装修数据只有 60s TTL 失效、无按需失效通道。改法——`getHomeDecorate`/`getPcHeader` 正式模式 fetch 挂 cache tag `home-decorate`（导出常量 HOME_DECORATE_TAG）；新增 `app/api/revalidate/route.ts` 失效入口（POST/GET + `x-revalidate-secret` 密钥校验，密钥取环境变量 `PC_REVALIDATE_SECRET`，未配置恒 401 fail-closed；next.config 的 /api rewrite 为 afterFiles 形态、文件系统路由优先，不会被转发后端），供装修发布侧在发布成功后调用实现秒级生效。TTL 评估结论——**维持 60s 不延长**：发布侧（后台发布动作/后端回调）尚未接通调用，接通并端到端验证秒级生效后再评估延长（决策记录决策六）。
- **HP-08 处置（维持现状并记录）**：非默认语言装修维持 no-store 不启用按语言分键缓存——Next 14.2 的 Data Cache 键是否稳定包含 fetch init 请求头无官方明文保证，语言串味是正确性事故不拿来换 TTFB；后续以双语言 canary 实测验证隔离后再立项（决策记录决策五）。
- **HP-10 分段计时埋点**：新增 `src/lib/server-timing.ts`（React cache 请求级收集器）——layout 段（根布局数据段总耗时）、decorate 段（首页装修取数）、prefetch 段（关键模块预取）在首页 HTML 内嵌 `<script id="pc-server-timing">` JSON 输出，并打 `[pc-server-timing]` 结构化服务端日志。未用标准 Server-Timing 响应头的原因：Next 14 App Router 无 RSC 侧设置响应头的 API（middleware 在渲染前结束、观测不到渲染分段），改走与头部预取数据相同的内联通道，curl 可采集、与阶段一基线同法可比（决策记录决策七）。
- 本批范围红线：未碰模块组件拆分（阶段三）、CSS 拆分与图片优先级（阶段四，含 HP-04）、后端装修数据协议、模块展示顺序；无新增依赖。功能来源：我方新增（性能治理）。本批只落 main 不部署，线上指标复测待部署后按阶段一基线同法进行。

## 2026-12-10 批次 · PC 收银台主页按原版看齐（核对报告差异 2/3/4/8/9/11/15）

### 修复

- **定性（原版有 · 我方走样，用户 2026-12-10 裁定收银台剩余差异全部按原版修）**：依据 `~/workspace/nextrade-paycheck/REPORT.md` 与原版一手源码（`java-b2b2c-overseas-ref` 的 `view/pc/pages/order/pay.vue` 及渠道页），本批修收银台主页 `PayClient` 一侧的 7 条差异；差异 12/13/19 为我方有意优于原版的改动，不动；差异 1（三渠道后端断链）已于上一批修复。
- **差异 2 默认选中**：原版 `payType` 初值写死 `"wechat"`，加载后仅当当前选中不在可用列表里才改选第一个——列表含微信时恒默认微信（哪怕 `paymentOrder` 把别的排第一）。我方原为「URL `?type=` 优先、否则选第一个」，现改为命中微信即选微信、无微信才选第一个；`page.tsx` 的 `defaultChannel` 传参随之摘除（原版 pay.vue 无此入参）。
- **差异 3 渠道图标**：原版卡片（146×39）内是真实品牌图 `payment_method_*`（`.cont img` max-height 35px）。我方原为手绘 inline SVG 色块单字占位，现按原版 `PAYMENT_ICON_MAP` + `getPaymentIcon` 回退规则（精确映射 → alipay 子串 → 微信图）改用仓内既有品牌图（`pc-semi/public/assets/images/extra/`，wechat/alipay/paypal/stripe/antom/xendit/applepay/yunpay_yunshanfu 等），手绘 SVG 整段删除；我方新增渠道（epay/codepay/alipayf2f）走同一回退规则。
- **差异 4 成功落点**：原版轮询成功走 `ElMessageBox.confirm`（标题「提示」、仅「查看订单」钮、无关闭 X、无取消、点遮罩不关、type=success），点击后才跳 `/member/order/list`；渠道页文案「订单支付成功」、Apple Pay 文案「支付完成」。我方原为 Toast 后立即自动跳转，现两处成功路径（页内扫码轮询、Apple Pay）均改为同款不可关闭确认弹窗（Semi Modal：closable/maskClosable/closeOnEsc 全关），文案逐路对原版。
- **差异 8 渠道页眉页脚自造文案**：`PayChannelClient` 的 `PayLoginHeader`（「欢迎来到收银台」「安全支付 · 请核对订单信息」）与 `PayPageFooter`（「© 万物新生 · 支付中心」「如遇支付问题…」）为我方自造、原版均无，两个占位组件及全部引用整段摘除；原版渠道页只有 CommonHeader + CommonLoginHeader(showLogin=false) + CommonPageFooter，无额外文案。
- **差异 9 页头面包屑**：原版 pay.vue 页头只有 CommonPageHeader + CommonHeader「支付订单」；我方 `page.tsx` 自加的「首页 / 支付订单」面包屑摘除。
- **差异 11 线下区显示条件**：原版 `payTypeId>=3` 时线下区恒显示（`offlinePaymentList` 为空也是空 tabs 框 + 认款钮）；我方原为无线下条目时整区不渲染，现改为 `payTypeId>=3` 即渲染。
- **差异 15 金额兜底**：原版各金额恒显 `order.unpaidAmount`（需支付、认款弹窗付款金额、Apple Pay total 均是）；我方 `unpaidAmount ?? orderAmount` 四处兜底全部摘除，统一恒用 `unpaidAmount`。
- 登录态点验（真实订单扫码成功弹窗、线下空框）需真实订单触发，部署后如实标注未点验项。

## 2026-12-10 批次 · PC 首页性能架构审计报告（阶段一：只审计，未改业务代码）

### 新增文档

- **审计报告落仓**：`docs/performance/home-performance-audit.md`——《PC 商城首页性能架构优化实施方案》阶段一交付物。沿实际调用链逐项坐实/证伪方案 §四五条线索：force-dynamic 的真实约束在根布局按请求个性化（非标记本身）；布局初始化第一批并发正确、地区种子与语言包为可并发未并发的串行尾巴、IP 定位不可缓存且在关键路径；PcHeaderWithData 重复调用 getHeaderBootstrap 经 Next fetch 备忘+Data Cache 去重、网络层不重复（证伪）；服务端预取全量 await 阻塞 SSR 且无跨请求缓存/无并发上限（坐实），但失败隔离合格、与客户端无设计内重复（部分证伪）；接口缓存逐项核完（装修 60s TTL 无按需失效通道、非默认语言永不缓存、预取一律 no-store）。
- **原版对照结论**：原版源码不在可达范围（取证边界已在报告中写明），以原版构建分发包（354 chunk）与仓内移植注释互证——关键模块优先（criticalModuleCount=4）、模块异步加载+Map 缓存两项机制我方**丢失**，数据/状态层与渲染错误隔离**部分丢失**，isNewHome 因 homeStyleVersion 被读出后未使用（死变量）属**走样**（数据协议仍兼容）。
- **基线数字（后续阶段对比基准）**：首页初始 JS 1,599,782 B 原始/约 463.6 KB gzip、CSS 14 文件 2,014,633 B 原始/约 270 KB gzip（根布局全站引入）、HTML 597,746 B；实测（headless Chrome、LAN/Slow 4G 两档）Slow 4G 冷缓存 LCP 5,112 ms、CLS 0.007–0.008、冷缓存 TTFB（curl）1.0–1.6 s vs 热缓存 0.42 s。问题清单 HP-01～HP-10 附优先级/修改方案/验收方式，阶段二切入点已按收益/风险排序写入报告。
- 本批未改任何业务代码；功能来源：我方新增（性能治理）。

## 2026-12-10 批次 · 收银台 stripe/antom/xendit 三渠道后端下发断链修复

### 修复

- **定性（原版有 · 我方移植遗漏）**：原版 `PaymentServiceImpl#getAvailablePayment` 按开关 `useStripe`/`useAntom`/`useXendit` 依次下发 stripe（PayPal 后）、antom/xendit（拉卡拉后、YaBand 前）；我方 Rust `available_payments` 的开关常量表与 services `CONFIG_KEYS` 均无这三键，列表生成永不 push 三值——PC 前端白名单/图标/重定向处理齐备也永远等不到下发，三渠道在收银台恒不出现（收银台核对报告差异 1）。
- **修法（逐项照原版）**：core `models/payment/pay.rs` 补 `CFG_USE_STRIPE`/`CFG_USE_ANTOM`/`CFG_USE_XENDIT` 三常量（bizCode 与原版 `SettingsEnum` 逐字一致），`available_payments` 在原版相同位置补三处 push；services `payment/pay.rs` 的 `CONFIG_KEYS` 同步补三键（41→44）。下发条件照原版：三家**仅看开关**——原版对这三家没有配置完整性校验、也没有终端类型过滤（那是 Apple Pay 一家的口径），故不加任何附加门，微信/小程序环境同样下发；`paymentOrder` 排序与父级映射未动（stripe/antom/xendit 为顶级名、直接命中排序表）。
- **测试**：core 新增 `available_payments_stripe_antom_xendit_switch_only`——钉死开关全开时相对顺序（paypal→stripe→lakala 子项→antom→xendit→yabanpay 子项）、微信环境仍下发三家、开关关/缺失不下发；既有支付列表测试断言不变。
- 本批只落后端 main，未部署（随下一批后端部署一起上）；PC 前端未动。

## 2026-12-10 批次 · 门店工作台摘除 760px 页面级限宽（布局标准化待定项 3 落定）

### 修复

- **定性（用户 2026-12-10 裁定）**：布局标准化盘点待定项 3——`admin-semi/src/pages/StoreWorkbench.tsx` 根节点内联 `maxWidth:760 + margin:'0 auto'` 是全站仅剩的页面级限宽孤例（普通页不限宽、满宽走壳层 `.page-content`；唯一另一页面级例外为微信菜单双栏 1160，已登记为例外布局），用户裁定工作台不做例外、按普通页面走。
- **修法**：根节点摘除 `maxWidth` 与居中 `margin`、横向 padding 4px 一并归零（`padding:'12px 0 32px'`，纵向节奏保留），页面宽度改由 `.page-content` 统一管理（满宽＋左右 20px 留白），与普通页面同一条参照线。页内排布未动：概览卡四格等分（`repeat(4, 1fr)`）、自提核销台、订单/商品卡片流逐项原样。
- **功能来源：我方新增**（门店工作台本身为我方新增页，论坛帖 597800；本次仅为其布局口径归一，无功能变更）。同族点名、本批未动：`FinanceMoreLists.tsx` 的 760 居中块属另一待定项（整页根/详情子区块尚未定性）；`styles.css` 的 `.product-type-selector-wrap{max-width:760px}` 为控件级限宽（表单控件限宽族），不在本批范围。

## 2026-12-10 批次 · YabandPay 按官方协议从零新接入（专属模块全链）

### 变更

- **功能来源：我方新增 · 按官方协议新接入**。原版 tigshop 对 YabandPay 只有配置面（`YaBandPaySettingsVO` 的 UID/Secret/币种/微信·支付宝两子开关与支付列表 `yabanpayWechat`/`yabanpayAlipay` 两子项），registry 未注册、无下单/回调实现；此前我方 yabandpay 走自创通用网关（`generic_channel_create`/`generic_channel_refund` 向自创网关地址发自创 JSON、回调靠 `payChannelNotifySecret` 共享密钥等值比对），与官方协议无一处对应。本批按 YabandPay 官方文档（规范存 `~/workspace/yabandpay-research/YABANDPAY_API_SPEC.md`）新建专属模块 `services/src/payment/yabandpay.rs`，实现 create/notify/refund/refundNotify/query 全链，并从 pay.rs generic 臂（create / create_recharge_payment / create_deposit_payment / refund_via_channel 四处）与 routes paylog.rs 共享回调（notify / refund_notify 两处）中摘除 yabandpay；摘除后共享臂剩余渠道为 yeepay / yunpay，未动。
- **协议口径**：统一端点 `POST https://mapi.yabandpay.com/Payments`（固定、无配置项），信封 `{user, sign, method, time, data}`；签名 = 信封字段与 data 字段打平合并（不含 sign）、参数名 ASCII 升序拼 `k=v&k=v`（值不编码）、HMAC-SHA256(secret_key) 小写 hex；通知验签排除 sign/data 两字段本身、对 data 全部字段同法拼串、嵌套对象按 JSON 字符串整体参与。下单 `v3.CreatePayments`（pay_method=online、sub_pay_method 按子码映射 `WeChat Pay`/`Alipay`、amount 主货币单位字符串、currency 取 `yabanpayCurrency`、notify_url 为专属路径），响应 `data.trade_id` **回写 paylog.transaction_id**（自创 generic 解析顶层 transactionId 取不到此值——必改点已修）、`data.url` 托管支付页以 `url`+`codeUrl` 双形态回前端。通知走专属路由 `/order/pay/notify/yabandpay` 与 `/order/pay/refundNotify/yabandpay`（同一 handler 按 data.type 分流），应答 HTTP 200 + body `ok` 才算成功、拒绝回 400+`fail`；支付 state 仅 `paid` 入账（大小写不敏感），`verify` 等中间态只记录，入账前以通知支付币种金额与 paylog 比对、不符拒绝，幂等走 mark_paid CAS + settle_claimed/outbox。退款 `v3.CreateRefund`（trade_id 必填取 paylog.transaction_id、m_refund_id=我方 refund_sn、金额币种与原单一致），终态靠退款通知/`v3.QueryRefundOrder`，成功落点走服务层 `PaylogService::update_refund_status`（CAS+恰好一次累加，禁直调仓储原语）。查单 `v3.QueryOrder`（仅 trade_id）接入 check_status 兜底（拉卡拉块之后）。
- **配置零新增**：复用既有 `useYabanpay`/`useYabanpayWechat`/`useYabanpayAlipay`/`yabandpayUid`（收银员 UID）/`yabandpaySecretKey`（HMAC 密钥）/`yabanpayCurrency`；自创键 `yabandpayGatewayUrl`/`payChannelGatewayUrl`/`*GatewayKey`/`payChannelCurrency` 对 yabandpay 停读（配置数据不删）。依赖零新增（hmac/sha2/hex 均为 services 既有依赖）。
- **§10 文档不一致的我方口径（按规范登记实现）**：① state 大小写官方两处不一致 → 大小写不敏感比对，联调以真实通知为准；② 退款查询页参数表误写 method 为 v3.CreateRefund → 以其示例的 `v3.QueryRefundOrder` 为准；③ 个别旧分册金额误写 cents → 以统一收单页主货币单位为准；④ 官方无数值测试向量 → 规范 §9 本地生成向量（V1 请求签名 / V2 通知验签）入单测逐字钉死；⑤ 无独立沙箱域名 → 联调靠测试收银员账号（开户后向客户经理索取）。
- **测试**：yabandpay 模块内单测钉死 V1/V2 向量（含 stringA 逐字比对）、篡改金额/缺字段/错误密钥验签拒绝、嵌套对象整体入串、非 paid 态不入账裁决（verify/pending/processing/authorized/failed/expired 只记录，paid 大小写不敏感）、金额不符/无本地单/金额缺失拒绝裁决、退款 state 分类（refunded 成功、refund failed/error/cancelled 失败、其余中间态）、pay_code 家族与 sub_pay_method 映射；`refund_characterization` 的退款分发断言同步更新为逐家守卫（yabandpay 改专属守卫+落点断言、通用臂收窄为 yeepay/yunpay，强度不降）。
- 本批只落 main，未部署。待联调：生产 `yabandpayUid`/`yabandpaySecretKey` 真值与收银员账号状态、退款权限设置须由用户在后台核对；测试收银员账号开通后跑一笔小额单验证签名互通与真实通知 state 大小写；redirect_url 现回站点根，托管页回跳落点联调时确认。

## 2026-12-10 批次 · 拉卡拉退款成功漏累加 paylog.refund_amount 修复

### 修复

- **定性（真漏，outbox 线顺带观察经本线全链核实）**：拉卡拉退款的成功落点只有退款通知一条——同步 `lakala_refund` 只提交 `relation_refund` 受理、不落状态（最终以通知收敛，无退款查单结算路径）；`record_refund` 按 PR7-2 口径发起时不累加。而通知落点 `lakala::apply_refund_notify` 直调的是仓储原语 `PaylogRepository::update_refund_status`（无条件 UPDATE `paylog_refund.status/notify_time`，不累加、不发事件），全链没有任何一层补 `paylog.refund_amount`。结果：拉卡拉退款成功后 `paylog_refund.status=1`，但 `paylog.refund_amount`（PR7-2「已成功累计」单一口径）恒不增加，与其他渠道系统性不一致。
- **修法（与通用臂/outbox 口径对齐）**：`apply_refund_notify` 改走服务层统一落点 `PaylogService::update_refund_status`——仓储 CAS 只允许处理中流转到终态，流转成功时同事务落 `refund_settle` 事件并由其恰好一次累加（快路径立即执行、失败留待 worker 重放）；outbox 表未就绪（迁移未执行）时降级为服务层在流转后直累加，与通用臂降级行为一致。重复通知不重复流转、不重复累加。函数签名改收 `Arc<Repositories>`（构造服务层所需），路由调用点同步改传 `state.repos.clone()`。
- **附带对齐**：原仓储原语为无条件更新，后到通知可覆盖已达终态（如成功后被失败覆盖）；改走 CAS 后终态不再被覆盖，与 PR7 §5 全站口径一致。
- **测试**：`refund_characterization` 新增源码断言 `lakala_refund_notify_settles_through_paylog_service`（钉死必须经 PaylogService 结算、不得直调仓储原语、不得手工累加）与 DB 门控用例 `lakala_refund_notify_accumulates_exactly_once`（同一成功通知投递两次只累加一次、未知单号返回 Ok(false)）。
- 本批只落 main，未部署；汇付的自有守卫+累加路径与通用三家（yeepay/yabandpay/yunpay）的统一累加均未动。

## 2026-12-10 批次 · 访问统计图左侧 Y 轴单位修正（statisticsAccess）

### 修复

- **单位张冠李戴（我方移植缺陷）**：`admin-semi/src/pages/PanelChartPages.tsx` 的 `StatisticsAccess` 渲染趋势图时未向共享组件 `TrendChart` 传任何口径参数，落入其金额图默认值——左侧 Y 轴刻度被格式化为 `¥{value}万`、tooltip 系列名默认为「成交额」。而该接口（`/panel/statisticsAccess/accessStatistics`，对齐原版 `StatisticsAccessServiceImpl`）纵轴是逐日原始计数：`isHits>0` 取 `click_count`（点击量）、否则取 `visitor_count`（访客数），既非金额、也未按万缩放，`¥…万` 与数据语义完全不符。现按本页口径显式传参：`name` 随页签取「点击量」/「访客数」、`yAxisPrefix=""`、`unit` 随页签取「次」/「人」（与同文件订单统计页计数模式 `unit='件'` 的既有用法一致）——左轴刻度与 tooltip 改为原始计数＋次/人。图表数据、接口与页面其他口径未动；该图本就只有左侧单 Y 轴，无右侧轴。同类问题点名：同文件 `StatisticsUser`（新增会员趋势）有同一裸调用，本批按范围未动，待后续批次处理。

## 2026-12-10 批次 · check-rust 最后 2 个测试失败修复（汇付金额格式 + 退款分发特征测试）

### 修复

- **汇付金额格式（实现错，修实现）**：`services/src/payment/huifu.rs` 的 `amount2` 由 `round_dp(2).to_string()` 改为 `format!("{:.2}", amount.round_dp(2))`。原版口径为 `setScale(2, HALF_UP).toPlainString()`，整数金额须输出 `100.00`；`round_dp` 只舍入不补零，整数金额实际产出 `100`，单测 `jspay_data_and_envelope_shape` 因此失败。`trans_amt`（下单）与 `ord_amt`（退款）共用此函数，同批修正。
- **退款分发特征测试（测试口径过期，修测试）**：`services/tests/refund_characterization.rs` 的 `refund_via_channel_dispatch_table` 仍按汇付/拉卡拉拆分前的合并臂扫描 `refund_via_channel` 源码，与现行结构不符而失败。实现侧五家落点经核实齐全：huifu 走专属 `HuifuService::refund`、lakala 走专属 `lakala_refund`（→ `relation_refund`）、yeepay/yabandpay/yunpay 走 `matches!` 臂的通用渠道退款。本批只把测试识别方式更新为逐家守卫 + 落点断言（断言强度不降），生产分发代码未动。

## 2026-12-10 批次 · H5 strict 分阶段收紧（6/6）：子项合并为 strict: true，收紧完成（TD-006 子项 2）

### 变更

- **本批变更**：`uniapp-react/tsconfig.json` 将前五批逐项开启的 8 个 strict 子项（alwaysStrict、strictBindCallApply、noImplicitThis、useUnknownInCatchVariables、strictPropertyInitialization、strictNullChecks、strictFunctionTypes、noImplicitAny）合并为 `strict: true` 并删除逐项行——两者语义完全等价，本批无代码修复、CI 验证等价性。与 admin/pc/pos 三端 `strict: true` 的口径至此对齐（TD-006 子项 2 完成）。
- **全程计量小结**（试运行分支逐项实测，基线 `ffad41d6`、918 个 TS/TSX 文件）：单独开启错误数——alwaysStrict 0、strictBindCallApply 0、noImplicitThis 0、useUnknownInCatchVariables 0、strictPropertyInitialization 0（但须与 strictNullChecks 同开，否则 TS5052）、strictFunctionTypes 2、strictNullChecks 28、noImplicitAny 81（其中 55 个为空值检查关闭导致的推断缺失，累计口径下实修 26）；strict 全开总计 54 个错误 / 37 个文件，已分六批全部修复且逐批 CI 绿。
- **未用抑制手段**：全程零 `ts-ignore`/`ts-expect-error`、零新增 `as any` 转换；修复方式为显式类型标注、空值兜底与一处样本类型订正（StoreDetailData.shopId）。唯一行为变化：`urlFormat` 空对象入参由隐式 undefined 改为返回 ""（与其声明返回类型一致）。功能来源：我方新增（债务治理）。

## 2026-12-10 批次 · 订单管理拆分连带修复 order.rs 源码断言路径（TD-003 后续项）

### 修复

- `services/src/trade/order.rs` 尾部 `post_payment_hooks_tests` 的 `ORDER_ADMIN_RS` 由 `include_str!("order_admin.rs")` 改为 concat 拼接 `order_admin/` 的 mod.rs 与 9 个子模块全文：order_admin 拆分后单文件已不存在，lib test 编译报 couldn't read（check-rust run 48454690931 Cargo Test 失败、Cargo Check 已绿）。断言内容（set_paid 双分支覆盖）不变，与供应链拆分时同类 include 适配同例。

## 2026-12-10 批次 · H5 strict 分阶段收紧（5/6）：开启 noImplicitAny 并修复 26 处（TD-006 子项 2）

### 变更

- **本批开启**：`uniapp-react/tsconfig.json` 新增 `noImplicitAny: true`（strict 子项最后一项）。该子项单独计量为 81 个错误，但在 strictNullChecks 等子项先行开启后，累计口径复测（试运行分支、基线为 4/6 批次提交）仅剩 **26 个错误 / 13 个文件**——单独计量中的 TS7011/TS7018/TS7010 等 55 个错误本质是空值检查关闭时推断不出返回/字面量类型所致，随 strictNullChecks 开启自行消解。本批 26 处全部修复：
- **海报类回调（6 个文件、12 处）**：`canvasToTempFilePath` 等选项对象中失去上下文类型的 `success`/`fail` 回调补显式参数类型——`res` 按实际取用标注 `{ tempFilePath: string }`，`err` 标注 `any`（Taro 失败载荷无稳定结构）：buyerShow/BuyerShowPoster、groupon/Poster、salesman 的 portalPoster/MaterialChoosePoster/Poster/businessCardPoster。
- **IM（1 个文件、2 处）**：两个 `fail: (error)` 回调标注 `error: any`。
- **列表回调（5 个文件、9 处）**：newcomerCombo 的 `filter`/`sort` 参数标注 `number`；notice/noticeA2 的公告列表 `map` 参数标注 `(item: string, index: number)`；noticeA3 的装修数据 `map` 参数标注 `(item: any, index: number)`（模块数据为无类型装修载荷、同文件既有处理函数亦为 any 口径）；productComment 的晒图 `map` 参数按实际取用标注结构类型 `{ picThumb: string; picUrl?: string }`。
- **`src/utils/format.ts`（1 处）**：`formatDate` 的占位符映射表显式标注 `Record<string, string>`，消除字符串索引隐式 any。
- **未用抑制手段**：零 `ts-ignore`/`ts-expect-error`、零新增 `as any` 转换（`err: any` 等为参数显式标注，与隐式 any 的区别即在于显式声明）。功能来源：我方新增（债务治理，无功能变更）。

## 2026-12-10 批次 · 订单管理拆分编译修复（TD-003 后续项）

### 修复

- `services/src/trade/order_admin/vo.rs` 补 `use super::DEFAULT_CANCEL_MINUTE;`：拆分时该常量留置 mod.rs，`build_vo` 在 vo 子模块内以裸名引用，check-rust 报 E0425（run 48454043064 双 job 同一错误）。仅补一行模块内导入，行为与拆分等价性结论不变。

## 2026-12-10 批次 · H5 strict 分阶段收紧（4/6）：开启 strictFunctionTypes 并修复 2 处（TD-006 子项 2）

### 变更

- **本批开启**：`uniapp-react/tsconfig.json` 新增 `strictFunctionTypes: true`。该子项单独计量（试运行分支、基线 `ffad41d6`）为 **2 个错误 / 2 个文件**，修复如下：
- **`src/utils/i18n.ts`**：`t` 的参数类型由 `Record<string, unknown>` 放宽为 `Record<string, unknown> | unknown[]`，与 `CrossBorderTranslate` 的真实契约对齐（`validateInternationalMobile` 确有以位置数组传参的调用点，其默认实现亦是先按 Record 转换）；函数体内相应按 Record 转换后传 i18next，运行时行为不变。
- **`src/utils/index.ts`**：`getElementRect` 的 H5 路径中 `root.querySelectorAll(selector)` 结果显式标注为 `NodeListOf<Element>` 后再 `Array.from(...).map(toRect)`，消除 any 派生数组与回调签名不匹配；运行时行为不变。
- **未用抑制手段**：零 `ts-ignore`/`ts-expect-error`、零新增 `as any`。功能来源：我方新增（债务治理，无功能变更）。

## 2026-12-10 批次 · 订单管理 services/repo 大文件按子域拆分（TD-003 后续项，纯代码搬家）

### 变更

- **背景**：TD-003 后续拆分对象——`rust/crates/services/src/trade/order_admin.rs`（5,454 行）与 `rust/crates/infrastructure/src/db/repo/trade/order_admin.rs`（2,201 行）。审计前置要求「拆分前先补回归基线」已由上一批特征测试落地（`services/tests/order_admin_characterization.rs`，拆分前 CI 双绿）。本批按业务子域拆模块，**纯代码搬家**：不改任何路由路径、方法签名、handler 逻辑、SQL 与入参出参。功能来源：我方新增接线（债务治理，无新功能）。
- **services 拆分结果**：原单文件改为 `trade/order_admin/mod.rs`（模块文档、结构体 `OrderAdminService` 与 `new`、子模块声明、公开面重导出、既有单元测试）+ 9 个子模块——`common.rs`（状态判定/文案/解析等共享助手）、`vo.rs`（订单 VO 组装与可用操作矩阵）、`query.rs`（列表/详情/父单/批量详情/状态计数/页面配置）、`deliver.rs`（发货计划、发货执行、电子面单与物流轨迹）、`actions.rs`（确认/置已付/取消/删除/核销/改状态/催发货/批量操作）、`modify.rs`（改价/改收货人/改配送/改商品）、`print.rs`（订单/面单/批量打印）、`export.rs`（导出列与订单导出）、`import.rs`（批量发货导入全链）。公开路径不变：`OrderAdminService`、`DeliverPlan`、`compute_deliver_plan`、`can_view_supply_price` 与供应价列键常量均在 mod.rs 按原路径重导出，路由层与 services 装配点零改动。
- **repo 拆分结果**：原单文件改为 `repo/trade/order_admin/mod.rs`（`Bind`/`bind_all!` 宏/`OrderPatch`/`ProxyOrderExtRow` 等共享定义、结构体与既有单元测试）+ 5 个子模块——`filter.rs`（筛选构造/排序/日期解析）、`query.rs`（分页/计数/条件查询，`bind_all!` 宏随其唯一使用方同置于此）、`aftersales.rs`（售后占用查询与整单写入）、`write.rs`（订单/明细/日志写入与条件更新）、`lookup.rs`（物流公司/用户/店铺/商品等关联查询）。`OrderPatch`、`OrderAdminRepository` 路径不变，services 层引用零改动。
- **等价性证据**：脚本逐项比对拆分前后——services 94 个顶层条目（46 个方法 + 48 个函数/结构体/常量）与 repo 88 个条目（60 个方法 + 28 个）逐一做函数体文本哈希比对全部相同、签名集合全等、正文非空行多重集全等。差异仅四类：① 各子模块按实际使用裁剪 `use` 导入并新增 `super::` 模块内引用；② 被跨模块引用的私有条目可见性由私有改为 `pub(super)`（services 的 common/vo/modify/import/filter 等助手函数与 `VoInput` 结构体及其字段、`order_actions` 方法；repo 的 `build_filter`/`order_by_clause` 等筛选函数）；③ 新增的 `impl` 分块使闭合括号行相应增加（services +7、repo +4）；④ 特征测试的 `include_str!` 改为 concat 拼接 mod.rs 与子模块全文、其中一处切片结束标记因拼接顺序改取同组后继方法（断言内容不变）。
- **未改**：路由文件 `api/admin/src/routes/trade/order_admin.rs`、models 层 `core/src/models/trade/order_admin.rs` 不在本批范围（零改动）；本批不部署后端，二进制发布由主线决定。

## 2026-12-10 批次 · H5 strict 分阶段收紧（3/6）：开启 strictNullChecks 并修复 28 处（TD-006 子项 2）

### 变更

- **本批开启**：`uniapp-react/tsconfig.json` 新增 `strictNullChecks: true`。该子项单独计量（试运行分支、基线 `ffad41d6`）为 **28 个错误 / 25 个文件**，全部修复（共动 27 个文件，明细如下）。**同时订正 2/6 批次的开启顺序**：`strictPropertyInitialization` 单独开启时 tsc 报 TS5052（该选项必须与 strictNullChecks 同时指定，计量时被文件级错误统计漏计），本批开启 strictNullChecks 后该配置错误一并消除。
- **边框图 `borderImage`（15 处 / 13 个文件）**：守卫式渲染内的 `src={styleMap[id].borderImage}` 统一改 `?? ""` 兜底（守卫已保证运行时为非空串，行为不变）：rec-product、article/ProductItem、buyerShowDetail、cart、cartJump、customPage 的 groupon/product（3 处）/productGrouping/seckill/seckill2、salesman/list、collectProduct、historyProduct、styleThreeCate。
- **其余逐项**：imageSearchEntry 的 ref 改 `useRef<T | null>(null)`（React 类型下 RefObject.current 只读）；commonBuyButton 渐变类型缺省回落出厂默认 `"leftRight"`；imageBox、myService、topCard 的可空图片地址 `?? ""`；StoreCardStore 的 `arr` 显式标注 `DateStockList[][]`（原由空数组字面量推断为 never[]）；TotalCardStore 账期金额条件改 `(creditAmount ?? 0) > 0`（与原真值判断等价）；productComment 的 `renderRate(commentRank ?? 0)`；productGrouponTitle 的 fontStyle 改条件展开（非 vortmall 时不下发 fontSize，与原 undefined 等价）；`types/store/store.d.ts` 的 `StoreDetailData.shopId` 由样本生成的 `null` 订正为 `number | null`；`utils/format.ts` 的 `urlFormat` 补齐空对象入参时的 `return ""`（原隐式返回 undefined、与声明返回类型不符）。
- **未用抑制手段**：本批零 `ts-ignore`/`ts-expect-error`、零新增 `as any`。功能来源：我方新增（债务治理，除 urlFormat 空对象入参由 undefined 改为 "" 外无行为变更）。

## 2026-12-10 批次 · Admin 组件抽取 C5：值格式化收敛（PR #12 治理 C，PR-ui-05）

### 变更

- **新建标准值格式化（framework/valueFormat.ts + ValueText.tsx）**：收敛各页面逐字重复的本地实现——`formatMoney`（¥ + 两位小数，空值按 0）、`formatMoneyOrDash`（非有限数显示 '--'）、`formatDateTimeSec`（秒级时间戳 → zh-CN 24 小时制，空值 '-'）、`formatDateTimeMinute`（秒级时间戳 → YYYY-MM-DD HH:mm 手工补零，空值 '-'），及 MoneyText / DateTimeText 组件（渲染与函数输出一致）。语义逐字取自原页面实现，迁移只换定义位置、不改任何输出。功能来源：我方新增（债务治理，无新功能）。
- **迁移 14 个页面、删除本地重复定义 13 处**：金额组 AftersalesOrders / CreditPages / DeliverOrders（同文件两份）/ OverseasExtraPages / ProxyShopping / ShopFundsPages 与 selfService/CapitalPages（另含 6 处 `render: money` 按引用传函数一并改名）；时间组 AiMcpApprovals / AiMcpLogs / Content（ProductGroups 保留字符串直通包装、数值分支改走共享函数）、MarketingDistribution / RechargeGiftRecords；selfService/index 的一份 money 为无调用死定义，随收敛删除。
- **未合并的同名不同义实现（点名保留）**：Coupons / HubSettlement / GrouponItemEditor / AuctionSettings 的 money、ClientRelease / ShopLabelManage / StaffWithdrawPages / GiftCards / DecoratePcPages 的时间格式化，口径各异，不强行收敛。C3 / C4 与 StatusTag 经 usage inventory 评估后缓抽（ListPage 已覆盖列表主流、其余形态异构），结论存工作区盘点记录。
- **部署状态**：本批只落 main，admin 部署由主线决定。

## 2026-12-10 批次 · 支付/退款事件 outbox + 状态机收口（我方新增，PR #6 6-3 / PR #7 7-4 / PR #8 INV-6）

### 变更

- **新增持久化事件队列 `pay_outbox_event`（迁移只交付未执行）**：四类事件——`pay_settle`（支付成功待结算，与 paylog 置已付**同一事务**落库，键 `pay_settle:{pay_sn}:{transaction_id}`）、`refund_settle`（退款成功待累加，与退款状态 CAS 流转同事务落库，键 `refund_settle:{paylog_refund_id}`）、`refund_execute`（退款执行意图，审核/主动/系统/买家取消四个执行决策点在执行前落库，键 `refund_execute:{refund_id}`）、`stock_restore`（取消订单库存回补，与订单取消流转同事务逐行落库，键 `stock_restore:{order_id}:{item_id}`）。事件状态机：0 待处理 → 1 处理中（认领租约 120 秒、`attempts` 兼作围栏）→ 2 已完成；失败按 `min(15×2^attempts, 900)` 秒退避回待处理，attempts ≥ 10 转 3 死信，可经仓储 `requeue_dead` 人工重放。DB 内效果（退款累加、库存回补）与事件完成同事务提交，即恰好一次；消费者为 scheduler 新增 `pay_outbox_loop`（默认 5 秒一轮、每轮 50 条，`NEXTTRADE_SCHEDULER__OUTBOX_SECS` 可调）+ 各入口的认领快路径。迁移文件 `rust/deploy/pg/2026-12-10_pay_outbox_event.sql` **本批未执行**，待部署窗口；代码侧已做降级：表不存在（42P01）时全部生产点回落现行行为、worker 仅记日志，二进制先行上线不中断支付。
- **行为变化（如实点名）**：① 重复支付通知不再重跑结算链——结算经事件认领串行化，已认领/已完成直接跳过（结算本身幂等口径不变）；② 退款回调终态不再被后到回调覆盖，重复成功回调不再双累加 `paylog.refund_amount`（SUSPECT-6 收口）——退款状态只允许处理中→终态流转，累加与事件完成同事务；③ 通用退款回调（yeepay/yabandpay/yunpay 共享密钥臂）的成功回调新增统一累加（此前该臂只改状态不累加，与微信等专属臂口径不一致）；五条专属退款臂（微信/Stripe/Xendit/PayPal/Antom）删除路由层重复累加，统一走服务层；④ 退款资金执行结果未知（渠道 Err）时不再只停在「处理中」等人工——`refund_execute` 事件由 worker 以同一确定性 `refund_sn`（`RF{refund_id}`）自动重试收敛，多次失败进死信可查可重放；⑤ 取消订单的单行库存回补失败由「只记日志」改为可重试事件，worker 重放收敛。响应时序不变：回调仍同步完成状态落库与应答，结算/累加走认领快路径当场执行，worker 只兜底重放。
- **现行护栏不推翻**：PR #6/#7 已落地的验签、行锁、CAS 与幂等原语（仓储 `update_refund_status`/`add_refund_amount`/`mark_paid_by_pay_sn` 本体）全部保留不动，outbox 只在其外层加持久化与状态收口；汇付/拉卡拉专属服务走仓储原语的路径不受影响（其 paylog 置已付经服务层方法，同样落 `pay_settle` 事件兜底）。
- **特征测试同步（点名）**：`services/tests/refund_characterization.rs` 的 SUSPECT-6 DB 用例按其自身预留口径改写为 `refund_success_webhook_accumulates_exactly_once`（服务层两次成功回调只累加一次），仓储原语无守卫的源码断言保留并注明守卫已上移服务层；该 DB 用例在 CI 无测试库时自动跳过，口径与既有特征测试一致。
- **未覆盖（如实登记）**：渠道退款主动查单（各渠道无统一 query 接口）、四方对账任务、取消链的预约/礼品卡/礼物联动事件化、管理端 outbox 查看/重放 UI、按 paylog_id 的 `mark_paid` 管理路径未接事件。
- **部署状态**：本批只落 main，**未部署**；迁移待部署窗口执行（可与下一次后端部署同批）。

- **编译修复（同批）**：`OutboxService` 执行体与 `run_refund_execution_from_outbox` 的 `std::result::Result<(), String>` 返回类型补全限定——初版误用服务层 `Result` 别名（单泛型）致 check-rust E0107 全红，已修正，行为不变。

## 2026-12-10 批次 · H5 strict 2/6 回退：撤回 strictPropertyInitialization（TS5052 致 CI 全红）

### 变更

- **回退**：`uniapp-react/tsconfig.json` 撤回 `strictPropertyInitialization: true`（TD-006 2/6 批次 5d7f8743af 所加）。该选项在未开启 `strictNullChecks` 时 tsc 直接报 `TS5052: Option 'strictPropertyInitialization' cannot be specified without specifying option 'strictNullChecks'`，`frontend-pr-checks` 的 H5 typecheck 在 5d7f8743af 与 646c403093 两次运行均失败（exit 2）。
- **口径**：2/6 批次自述该检查须 `strictNullChecks` 开启后才激活——即该旗标当前既无检查收益、又阻塞 CI；待后续 `strictNullChecks` 批次再随之重新开启，不单独提前。功能来源：我方新增（债务治理，无功能变更）。

## 2026-12-10 批次 · 拉卡拉按官方协议迁移（原版有 · 从共享密钥通道拆出）

### 变更

- **拉卡拉专属通道落地（替代共享密钥等值核对）**：新增 `services/src/payment/lakala.rs`，按拉卡拉开放平台官方协议（LKLAPI-SHA256withRSA）实现签名/验签与下单/退款/查单全链；`pay.rs` 的下单（订单/充值/定金三处分发）、退款分发与 `checkStatus` 查单兜底改走专属路径，拉卡拉（`lakala`/`lakalaWechat`/`lakalaAlipay`）自 `generic_channel_create`/`generic_channel_refund` 通用网关与 `paylog.rs` 共享密钥回调中拆出。其余渠道（huifu 迁移中、yeepay/yabandpay/yunpay）口径未动。
- **通知验签（专属端点）**：`POST /api/order/pay/notify/lakala` 与 `/api/order/pay/refundNotify/lakala` 改由新 handler 处理——读**原始 body 字节** + `Authorization` 头（`LKLAPI-SHA256withRSA`，通知方向仅 timestamp/nonce_str/signature 三分量），待签串 `timestamp\n + nonce_str\n + 原始 body + \n`，以配置 `lakalaPlatformCert` 平台证书公钥做 SHA256withRSA 验签；验签通过后按原版分流（body 含 `refund_amount`/`origin_out_trade_no` 走退款）、核状态与单号、幂等入账。应答为拉卡拉专属形态：成功 HTTP 200 `{"code":"SUCCESS","message":"执行成功"}`、失败 HTTP 400 `{"code":"FAIL","message":"失败"}`（不回纯文本）。
- **下单/退款/查单（请求方向同一套签名）**：Authorization 五分量（appid/serial_no/timestamp/nonce_str/signature）、待签串 5 行、商户私钥（`lakalaMerchantPrivateKey`）签名，信封 `{req_time, version:"3.0", req_data}`，响应验签两头兼容（Authorization 头优先、缺失查 `Lklapi-*` 头；无验签头仅告警放行，待沙箱联调确认载体）。下单按原版 `LakalaServiceImpl.pay` 分发：支付宝走 labs 预下单（h5 trans_type=81、其余 41），微信按 client_type 走 labs 预下单（trans_type=51，sub_appid 按 wechat/miniProgram 分别取 `lakalaWxSubAppid`/`lakalaWxMiniAppid`），其余走 ccss 收银台创建（counter_url + pay_order_no 回写）；退款走 labs relation/refund（同步 code=000000 为受理成功，最终结果以退款通知收敛）；查单走 labs tradequery（响应码 000000 与 BBS00000 两认、成败看 trade_state——原版 execute 只认 000000 与文档查询线口径不一致，两认是施工线裁量，已点名）。labs 与 ccss 两套通知字段分别建模（ccss 看 order_status=2 / out_order_no），不混读。金额一律分（整数，元转分 HALF_UP 同原版）。
- **照原版不加严**：通知验签之外只核交易状态与单号，**不核金额、不核商户号/终端号**。两处与原版的细微出入如实标注：①状态字段缺失时原版偏宽容（null 不判失败），本实现按「必须核到 SUCCESS」收紧；②退款分发的「交易号缺失拦截」对拉卡拉豁免（原版退款以 origin_out_trade_no 定位、origin_trade_no 仅可选）。
- **时间戳容差为我方暂行口径（如实标注）**：官方《安全统一接入规范》原文未公开获取（需商户签约账号），官方 SDK 与第三方实现均只验签不校窗口；本实现对时间戳偏差超 300 秒的通知仅告警、不硬拒，防重放靠单号幂等，待官方数值回填后收紧（代码注释与模块头注同口径）。
- **平台证书公钥提取未新增依赖**：以最小 DER 结构定位（Certificate → tbsCertificate → SPKI）从 X.509 证书提取公钥，边界全检、单测以真实自签证书钉死；同时兼容裸公钥（SPKI/PKCS#1）形态。
- **测试向量钉死**：规范 V1（通知验签）/V2（请求签名）向量直接入单测——V1 以裸公钥与自签证书两种形态验签通过、篡改 body/时间戳/去掉待签串尾换行必须失败；V2 请求签名与期望值逐字相等（PKCS#1 v1.5 确定性签名）；另覆盖 labs/ccss 通知解析、退款分流、金额分转换与 HALF_UP。
- **待联调（如实登记）**：openid 未透传（当前下单 API 无此字段，微信 JSAPI 的 user_id 留空，原版为空时同样不下发）；付款码（bar-code）因 authCode 未透传明确报错；风控 request_ip 暂用 127.0.0.1 回退（同原版空值回退）；生产 `lakalaPlatformCert` 是否为正式平台证书上线前须核（只查存在性）；时间戳官方容差、响应验签头载体、labs 通知应答原文待沙箱/签约文档回填。
- **部署状态**：本批只落 main，**未部署**，待下一次后端部署上线。

## 2026-12-10 批次 · 首页背景布局修正：渐变改由内容区承载（对齐原版）

### 修复

- **背景锚点（原版有·我方对齐）**：`admin-semi/src/styles.css` 底色配方段——整页渐变此前只挂在 `.app-shell`（100vh 整窗框架）上、`.page-content` 设 transparent 透出：渐变按视口尺寸计算、滚动时静止，内容区左上角被侧栏 280px 与固定顶栏 60px 裁掉渐变起点，长页（首页）下半程卡片永远压在渐变末端色上，背景与内容脱节。原版布局中页面底挂在内容滚动容器上（顶栏 / 左侧菜单为独立主题面），按整页展开。现 `.page-content` 改为承载同一渐变（135deg，#e6ecfa → #edf0f7 48% → #f0f3fa，色值不变）并加 `background-attachment: local`，按内容全高展开、随内容滚动，内容区左上角即渐变起点；`.app-shell` 渐变保留、只为透明的固定顶栏供色，顶栏与内容区仍共用同一套渐变。暗色模式整段不生效、卡片配方与统计卡栅格未动。

## 2026-12-10 批次 · 联邦服务大文件按子域拆分（TD-003 后续，第二批，纯代码搬家）

### 变更

- **背景**：TD-003 后续项——`rust/crates/services/src/hub/federation.rs` 5,839 行（拆分前基线含第一批新增测试共 6,037 行）混装联邦全部子域。本批按文件自带分节横幅（作者原有子域划分）拆模块，**纯代码搬家**：不改任何方法体、SQL、签名与行为。设计存工作区 `~/workspace/federation-split/DESIGN.md`；第一批已先行补 7 个回归测试兜底并跑绿，本批同套测试须保持绿。功能来源：我方新增接线（债务治理，无新功能）。
- **拆分结果**：原单文件改为 `hub/federation/mod.rs`（文件头文档、常量、`FederationService` 结构与 `new/repo/now`、子模块声明、测试模块）+ 13 个子模块——`settings.rs`（开关体系）、`credentials.rs`（凭证管理+受众解析+鉴权）、`catalog.rs`（联邦面商品与元信息）、`pairing.rs`（配对+连接管理+心跳）、`aggregation.rs`（商品上行聚合+模块闸/推送签名）、`members.rs`（会员同步）、`orders.rs`（订单上行）、`config_sync.rs`（出站钥加解密+配置分发）、`xorders.rs`（跨店下单+成员侧被调用端）、`settlement.rs`（跨站结算）、`wallet.rs`（中央账本）、`sso.rs`（登录互认）、`common.rs`（共享自由函数：令牌生成/签名验签/对端 HTTP 客户端等）。类型路径 `hub::federation::FederationService` 与 109 个 pub 方法签名全部不变，`hub/mod.rs` 装配点零改动。
- **等价性证据**：脚本逐项比对拆分前后——155 个顶层项（135 方法 + 19 自由项 + 结构）逐一做函数体文本哈希比对全部相同；109 个 pub 方法签名集合一致；正文非空行多重集（剥 use 行/新增文档头/`pub(super)` 后）全等；测试断言文本除源码加载行外逐字一致。差异仅三类：① 各子模块按实际使用裁剪 `use` 导入并新增模块内引用（`use super::common::*;` 等）；② 7 个被跨子模块调用的私有方法可见性由私有改为 `pub(super)`（`load_credential`/`load_link`/`gate_module`/`encrypt_mobile`/`masked_mobile_of`/`encrypt_secret`/`decrypt_secret`），自由函数同理（`parse_hub_response` 仅 common 内部用、保持私有）；③ 测试的源码加载由 `include_str!("federation.rs")` 改为拼接子模块全文（断言内容不变），迁移 SQL/repo 的相对路径随文件深度加一层 `../`。
- **未改**：models/repo 层同名 federation 文件不在本批范围；本批不部署后端，二进制发布由主线决定。

## 2026-12-10 批次 · H5 strict 分阶段收紧（2/6）：开启 strictPropertyInitialization（TD-006 子项 2）

### 变更

- **本批开启**：`uniapp-react/tsconfig.json` 新增 `strictPropertyInitialization: true`（承接同系列 1/6 批次的四个零成本子项）。该子项在单独计量（试运行分支、基线 `ffad41d6`）时为 **0 错误**，本批仅改 tsconfig、无代码修复。
- **口径说明**：该子项的检查在 `strictNullChecks` 开启后才完全激活；其与空值检查叠加后的增量已包含在全开计量内（strict 全开共 54 个错误 / 37 个文件），将在后续 strictNullChecks 批次中一并处理。功能来源：我方新增（债务治理，无功能变更）。

## 2026-12-10 批次 · 支付设置基础页签清掉易宝支付顺序残留选项（易宝为我方自创渠道、原版无）

### 变更

- **支付顺序选项清掉易宝两项**：`admin-semi/src/pages/PaymentSettings.tsx` 基础设置页签的「支付顺序」选项 `paymentOrderOptions` 删除「易宝-微信支付（`yeepayWechat`）」「易宝-支付宝（`yeepayAlipay`）」两项。易宝页签已于前批摘除（提交 0317a647），此处为摘页签线点名的同文件残留清尾——运营不再能在支付顺序里选到易宝，与摘页签意图（别让运营以为易宝可用）一致。
- **未动**：`yeepayTab` 休眠定义、后端 yeepay 代码与配置键全部保留；其余支付顺序选项与顺序不变；后端零改动。
- **存量配置核查（只读，未改生产数据）**：生产 `config` 表 `paymentOrder` 仅一行且值为空串，从未存过含 yeepay 的支付顺序值；`useYeepay=0`（未启用）。且该值在后端仅用于支付方式排序索引，删选项对存量配置零影响。
- **部署**：build-admin 绿后按既有定式部署 admin，线上产物 PaymentSettings chunk 中 yeepay 字样清零为验收标准（施工报告留痕）。

## 2026-12-10 批次 · 汇付天下按原版协议从共享密钥通道拆出（原版有）

### 变更

- **汇付改走原版官方协议（新增 `services/src/payment/huifu.rs`）**：汇付此前与拉卡拉/易宝/yabandpay/云付共用我方自创的「通用网关下单 + `payChannelNotifySecret` 等值核对回调」通道，原版无此口径。本批按原版 `HuifuPayServiceImpl`（无厂商 SDK、Hutool 手写）逐项迁移：下单 POST `{huifuGateway}/v3/trade/payment/jspay`，信封 `{sys_id, product_id, data, sign}`，`sign = Base64(SHA256withRSA(商户私钥 huifuRsaPrivateKey, data 字符串原文))`；`req_seq_id = paySn + "-" + 8 位 UUID 后缀` 并回写 paylog.transaction_id；业务字段（req_date/huifu_id/goods_desc/trade_type 按钱包×端映射 T_NATIVE/T_JSAPI/T_MINIAPP/T_H5/T_APP 与 A_NATIVE/A_JSAPI/trans_amt 两小数位/notify_url/delay_acct_flag=N/微信 wx_data.sub_openid）与响应处理（先用汇付公钥验签再采信、`resp_code` 须以 00000000 开头、PayInfo 按 PC 二维码/支付宝 html/微信 JSAPI 参数三种形态组装）均照原版。配置键同名既有（useHuifu/huifuSysId/huifuProductId/huifuMerchantId/huifuRsaPrivateKey/huifuPublicKey/huifuGateway），未新造键名；私钥/公钥支持 PEM 与裸 Base64、PKCS#8/PKCS#1（原版 normalizeKey 同口径）。
- **支付回调拆专属分支**：`/api/order/pay/notify/huifu`（含 huifuWechat/huifuAlipay 两名，原版 registry 同注册）从共享密钥分支拆出——取 `resp_data`/`data` 与 `sign`（含 requestBody 回退），用 `huifuPublicKey` 对 data **原文** SHA256withRSA 验签；只核 `trans_stat="S"` 与 paySn 还原（截 req_seq_id 最后一段后缀、失败按 paylog.transaction_id 反查），已支付幂等跳过、paylog 不存在按原版 `checkOrderPayStatus` 口径跳过入账，应答纯文本 `SUCCESS`/`FAIL`（HTTP 200）。**不加金额校验**：原版从不比对 trans_amt 与 paylog 金额，本批照原版未加（加验属另一裁定，未获批不自行加严）；商户号同样照原版不校验。入账走既有 `mark_paid_by_pay_sn`（含 PR #6 交易号唯一性护栏）+ `settle_order_by_pay_sn`。
- **退款与退款回调**：退款改走 `/v2/trade/payment/scanpay/refund`（ord_amt 两小数位、org_req_seq_id 取下单时回写的 paylog.transaction_id），`trans_stat=S` 同步成功、P 处理中；退款回调新设专属路由 `/api/order/pay/refundNotify/huifu`（信封形态，先于 `{payType}` 的 JSON DTO 路由注册），同验签口径，`req_seq_id` 即 refund_sn，完成点与本站微信/Antom 退款回调一致（paylog_refund 置成功 + `paylog.refund_amount` 累加，PR7-2 口径；记录不存在或已成功幂等跳过）。与原版的一处有意差异：原版传输异常也归 FAIL，本站按 PR7-4 口径 Err 只代表「结果未知」——传输层异常向上抛错、退款流水保持处理中待查，网关明确拒绝才返回 FAIL。
- **查单接入 checkStatus 兜底**：`/v2/trade/payment/scanpay/query`（org_req_seq_id + org_req_date 取 paylog 日期）按新聚合通道同模式接入 `checkStatus` 轮询兜底，渠道 `trans_stat="S"` 时走统一链置已付。
- **其余四家不动**：拉卡拉/易宝/yabandpay/云付维持共享密钥口径（`generic_channel_create`/`generic_channel_refund` 与 paylog.rs 共享回调分支），本批只摘出汇付（pay_code 含 huifu/huifuWechat/huifuAlipay）。
- **易宝注释订正（只改注释）**：`yeepay_config.rs` 原注释「与 Java YeepaySettingsVO 一致」与原版 jar 证据不符（原版无易宝实现、无此 VO，2026-12-10 反编译调研证实），已改为如实表述；易宝任何行为未动。
- **细节本地化（如实登记）**：goods_desc 用 `NexTrade Order {orderSn}`（原版为 `Tigshop Order {orderSn}`，品牌名本地化，协议无关）；微信 openid 原版由控制器入参传入，本站无此入参，改为按 user_authorize 取最近一条（取不到不带 wx_data，原版同口径）。
- **测试**：服务层新增离线测试向量——测试密钥对与期望签名由 OpenSSL 独立生成/计算（SHA256withRSA 确定性签名），钉死加签结果逐字一致、PKCS#1/PEM 形态同签、验签通过与 data/sign 篡改拒绝、回调取数三形态（resp_data/data/requestBody 回退）、交易类型与钱包映射、paySn 还原、下单 data 与信封形态；check-rust（编译 + 测试）结论见施工报告。
- **部署状态**：本批只落 main，**未部署**，待下一次后端部署上线。

## 2026-12-10 批次 · H5 strict 分阶段收紧（1/6）：四个零成本子项先行开启（TD-006 子项 2）

### 变更

- **背景**：`uniapp-react/tsconfig.json` 此前 `strict: false`，与 admin/pc/pos 三端 `strict: true` 的约束水平不一致（TD-006）。按审计建议不一次性全开，先逐项计量再分阶段收紧。计量方法：为每个 strict 子项各建一条试运行分支、单独开启该子项跑 frontend-pr-checks 的 H5 typecheck（基线 main `ffad41d6`），逐项错误数见本系列后续批次与治理记录。
- **本批开启**：`alwaysStrict`、`strictBindCallApply`、`noImplicitThis`、`useUnknownInCatchVariables`——四项在单独计量时均为 **0 错误**（互不依赖、无代码修复），故合并为一批仅改 tsconfig。其余子项（strictPropertyInitialization / strictFunctionTypes / strictNullChecks / noImplicitAny）随后逐项成批开启并修复。功能来源：我方新增（债务治理，无功能变更）。

## 2026-12-10 批次 · Admin 页面宽度统一 PR-ui-06 第二批（审计 C §6）

### 变更

- **Dashboard 页级宽度归一（仅页级）**：首页根节点外包 `AdminPage variant="list" width="fluid"`，页面宽度改由基座契约管理（根 width:100%、min-width:0）；内层 `Space.dashboard-page` 及其全部子结构与 `.dashboard-page` 作用域样式原样未动，宽度视觉不变。本批基于专线刚落地的统计卡宽度修复（统计行 Spin 改内联 width:100%，提交 79d35c14 一带）之上施工，统计卡区（今日订单/今日成交额/在售商品/今日访客）的栅格与卡片宽度归专线，本批不碰。
- **PR-ui-06 五个代表页至此齐**：Coupons、ReceiptPrinters、AutoConfigPage（控件宽度规则合并）、Orders、Dashboard 均已按基座口径完成宽度归一（第一批见下方同名段落）。

## 2026-12-10 批次 · 订单管理大文件拆分前置回归基线（TD-003 后续项，只加测试）

### 变更

- **背景**：TD-003 后续拆分对象 `order_admin` 的 services 约 5,454 行 + repo 约 2,201 行，审计前置要求「拆分前先补回归基线」。本批只新增特征测试、不动任何生产代码，为下一步纯搬家拆分锁定行为。功能来源：我方新增接线（债务治理，无新功能）。
- **新增** `rust/crates/services/tests/order_admin_characterization.rs`（14 个测试，仿 PR #10 A1 支付特征测试 idiom）：① 公开 API 行为——`compute_deliver_plan` 全额/部分发货并入售后占用、数量非法与超出可发的 Java 原文报错信息、`can_view_supply_price` 真值表与供应价导出列键常量；② 源码级接线断言（`include_str!`）——`OrderAdminService` 46 个方法与 `OrderAdminRepository` 60 个方法的方法面完整性、`detail` 失效父单 5004、`deliver` 状态门 + 整单售后拦截、`cancelOrderByAdmin` 生成仅退款售后（PAY_RETURN/IN_REVIEW）走事务 bundle、仓储 `update_deliver` 的 `order_status = 1` 原子守卫、`update_order_if_status` 期望状态守卫、售后 bundle 单事务、`build_filter` 默认未删/有效条件、分页四入口共用 `build_filter` + `bind_all!`、管理端 35 条订单路由注册面。
- **未改**：全部生产代码零改动；拆分本批不做（基线 CI 绿后另批纯搬家，届时测试的 `include_str!` 改为拼接 mod.rs 与子模块全文、断言内容不变）。

## 2026-12-10 批次 · 联邦服务拆分前置：补回归测试兜底（TD-003 后续，第一批）

### 测试

- **背景**：TD-003 后续项要求 `rust/crates/services/src/hub/federation.rs`（5,839 行）拆分前先出子域设计并补回归兜底（设计存工作区 `~/workspace/federation-split/DESIGN.md`）。本批**只加测试、不动任何实现代码**，为下一步纯结构拆分钉住行为基线。功能来源：我方新增（债务治理，无新功能）。
- **新增 7 个测试**（均在原文件 `#[cfg(test)]` 模块内）：`public_api_surface_is_complete`（109 个 pub 方法名逐一按原签名形态在源码中存在，防拆分丢方法/改名）、`pairing_code_format_and_normalization`（配对码 4 组 6 位大写 hex 形态 + 归一化口径）、`constant_time_eq_compares_bytes`、`decimal_of_tolerates_shapes`（数值/数字串/非法/缺省四形态）、`hex_decode_roundtrip_and_rejects_garbage`、`hub_signature_known_answer`（推送签名 HMAC-SHA256 已知答案向量）、`up_scopes_base_set_without_modules`（无模块批复时仅基础 scope 集）。
- **未改**：实现代码零改动（原文件为新文件严格前缀，仅测试模块尾部追加）；拆分本批不做，随后一批按设计施工。

## 2026-12-10 批次 · 概览页统计卡宽度修复

### 修复

- **统计行宽度恢复整行等分**：`admin-semi/src/pages/Dashboard.tsx` 统计卡行外的 `<Spin>` 由 `wrapperClassName="full-width"` 改为内联 `style={{ width: '100%' }}`。根因：Semi 自带规则 `.semi-spin-block.semi-spin{width:auto}`（双类选择器，特异性 0-2-0）盖掉我方 `.full-width{width:100%}`（0-1-0），而该 Spin 是纵向 `Space`（align=start）的 flex 子项，`width:auto` 使其收缩到统计行的内容固有宽度——四张统计卡按内容定宽、不再各占整行 25%，且统计行右缘与其余整行（成交/访问趋势、最新订单行）不对齐。内联样式优先级高于样式表规则，统计行恢复占满容器、四卡等分、左右缘与下方卡片对齐（与原版概览页数据卡行等分整行的口径一致）。仅改此一处 Spin，待处理事项卡内的 Spin（块级布局、宽 auto 本就撑满）未动。

## 2026-12-10 批次 · Admin 页面宽度统一 PR-ui-06 第一批（审计 C §6）

### 变更

- **代表页迁入 AdminPage 基座（宽度口径归一）**：Coupons、ReceiptPrinters、Orders 三页根节点由各自形态（无样式 div / ListPage 直挂根 / fragment 直挂）统一改为 `AdminPage variant="list" width="fluid"`——页面宽度改由基座契约管理（根 width:100%、min-width:0、内容区间距 16px），外部留白仍归 `.page-content`（15/20/20）唯一管理，页面自身不再持有页面级宽度规则。标题沿用 AdminLayout 的 `.page-heading`（基座 title 留空，与 C1/C2 基座落地口径一致，不重复渲染）。Coupons 原根 class `.coupons-page` 在 styles.css 中无任何规则（死类名），随迁移摘除；其快速创建卡与下方表格卡的间距由基座内容区统一为 16px（原为 0）。ReceiptPrinters、Orders 为单内容块页面，迁移后宽度视觉不变。
- **设置控件宽度口径合并（AutoConfigPage 面）**：`.auto-config-control` 原有三处定义并存——卡外通用规则 max-width 680px、`.base-settings-card` 作用域内 640px、另有一处仅 min-width 的先行块；现代设置页（如 baseBasicManage）实际吃 640、旧版式路径吃 680，同为设置控件两值并行。本批合并为单一规则 `width:100%; min-width:0; max-width:640px`（640 为现代设置页设计语言现行值）：卡内渲染不变，卡外由 680 收敛为 640。表单容器级限宽（`.shop-member-form`/`.auth-settings-form` 680px）与宽字段图片上传变体（`.auto-config-field.is-wide .image-uploader` 680px）属不同范畴，本批未动、另行登记。
- **未动（点名）**：ListPage 框架本体（表格 scrollX 按容器实测宽度启停的既有机制不变；ReceiptPrinters 列宽总和 1330 仍由表格自身滚动容器处理，不反向撑宽页面——此为全框架统一行为）；AutoConfigPage 引擎根 `.base-settings-list`（已是 width:100%/max-width:none 的 fluid 形态，与基座口径一致，本批只收其控件宽度规则，未重根）；Dashboard 页级迁移为第二批。

## 2026-12-10 批次 · 支付设置页摘除易宝页签（我方新增渠道，界面下线）

### 变更

- **摘除易宝页签**：`admin-semi/src/pages/PaymentSettings.tsx` 的 `allPaymentTabs` 移除 `yeepayTab`，支付设置页一级页签由 12 个减为 11 个（基础设置/微信支付/支付宝/线下支付/Apple Pay/PayPal/汇付天下/拉卡拉/易支付/码支付/支付宝当面付），运营在界面上看不到、点不进易宝配置。依据：原版 tigshop 反编译调研证实易宝在原版根本不存在、属我方自创渠道，且生产未启用（`useYeepay=0`），留在页签里会误导运营，用户 2026-12-10 点选摘除。
- **休眠保留**：`yeepayTab` 定义本体、后端 yeepay 全部代码与配置键（`useYeepay`、`yeepaySettings`/`saveYeepay` 端点等）一律保留不动；日后真接入时把 `yeepayTab` 加回 `allPaymentTabs` 即恢复页签。
- **其余页签未动**：其余 11 个页签的顺序与内容未改。基础设置页签内「支付顺序」选项中的易宝条目属该页签既有内容，本批未动，已另行点名报告。
- **露出面核查（只读，未动代码）**：PC 收银台与 H5 支付页的支付方式列表均由后端按启用配置下发（`available_payments` 按 `useYeepay` 门控，生产为 0 时不含易宝），前端仅存休眠的标签/图标映射与渠道页代码，用户侧不可见。

## 2026-12-10 批次 · UMS 银联商务异步通知正式验签（PR #6 P0 收口，原版有）

### 修复

- **UMS 通知正式验签落地（替代 PR #6 的 fail-closed 缓解）**：`POST /api/order/pay/notify/ums` 此前因「仓库内无 UMS 协议细节」只落了字段核对 + 一律拒绝的缓解态；原版反编译调研已确认原版 `UmsAcquirerProvider#parseNotify` + `ApplePayServiceImpl#payNotify` 口径，本批照原版实现，不自创算法：通知全部字段（值 String 化、null 跳过）按键名升序（BTreeMap）组待签集合，`sign` 键除外、`signType` 参与签名、空值跳过；待签串 `k1=v1&...&kn=vn` 后**直接尾接**配置 `applePayAcquirerKey` 原文（无 `&`、无 `key=` 前缀），SHA-256（UTF-8）→ 大写 hex，与通知 `sign` 忽略大小写比对。`signType` 取通知字段，缺省取配置 `applePayUmsSignType`，再缺省 SHA256。配置键均为既有键（`applePayAcquirerKey` / `applePayUmsSignType`，`core/src/models/payment/apple_pay_config.rs` 已有），未新造键名；密钥为空 → FAIL。
- **字段核对对齐原版**：订单号 `merOrderId`、交易号 `seqId`（缺省回退 `targetOrderId`）；金额 `totalAmount` 为分（整数串）转元后与 paylog 的 `payAmount` 比对，不符 → FAIL 不落库（金额缺失/不可解析时原版跳过比对，本批同口径）；状态 `status` 须 `TRADE_SUCCESS`/`SUCCESS`（忽略大小写），`errCode` 出现时须为 `SUCCESS`；商户号/终端号**不校验**（照原版，未加严）。paylog 不存在 → FAIL；已支付则跳过重复入账仍回 SUCCESS（幂等）。入账走既有 `mark_paid_by_pay_sn`（含 PR #6 的 transactionId 唯一性护栏，未动）+ `settle_order_by_pay_sn`。
- **缓解态撤除/整合**：PR #6 缓解中的 pay_code 限定、币种/商户号/多字段名金额核对与「全过仍拒绝」验签门一并撤除，不与正式验签双重口径并存；SSRF 与退款回调验签等 PR #6 其余成果未动。
- **应答形态改纯文本**：路由层由站内 JSON 信封改为 HTTP 200 + 纯文本 `SUCCESS` / `FAIL`（照原版 Controller 返回 String 的口径），失败不做任何落库。
- **SM3 未实现（如实登记）**：`signType=SM3` 时本批拒绝 + 告警（原版依赖 bouncycastle 的 `SmUtil.sm3`，我方暂未引入 SM3 实现）；配置与通知均为 SHA256 时不受影响。
- **测试**：服务层新增离线测试向量（固定参数集 + 测试密钥 → 期望大写 hex）钉死拼接顺序、尾接密钥与大小写，并覆盖验签失败（篡改签名/错密钥/缺 sign）、金额不符、状态非成功、errCode 非 SUCCESS、signType 缺省回退、SM3 拒绝、重复通知幂等裁决；check-rust（编译 + 测试）结论见施工报告。
- **部署状态**：本批只落 main，**未部署**，待下一次后端部署上线。

## 2026-12-10 批次 · 仓库卫生：遗留资产归档（审计 A §3.4/§10，用户裁定甲）

### 变更

- **scratch/ 整批归档**：`scratch/` 全部 12 个脚本（部署/热更新/验证，2026-11）移入 `tools/maintenance/scratch-2026-11/`，文件内容逐字节未改（blob 不变）。
- **3 个历史 SQL 归档**：`rust/tmp_alters_3307.sql`、`rust/fix_audit_defaults.sql`、`rust/数据库兼容修正.sql` 移入 `tools/maintenance/`，内容未改；三份均为 MySQL 一次性修正脚本，禁止作迁移入口（见 `tools/maintenance/README.md`）。
- **HANDOVER 引用同步**：8 个被点名脚本的引用路径（§12.4、§21.3、§21.5、§22.4 等，共 9 行）已更新为新路径；HANDOVER 中指向本机未入库脚本的 `scratch/` 提法（`run_shell.py`、`audit_type_compat.py` 等）与三份日期审计文档中的历史记载未动。
- **移动前核查**：全仓 grep 确认无代码/脚本/工作流对上述文件的活引用；其余文档提及均为审计历史记载或指向未入库文件的悬空引用，已另行登记。

## 2026-12-10 批次 · 仓库卫生：删除 pc-semi 历史探查脚本（审计 A §3.4/§10）

### 变更

- **删除 11 个历史探查脚本与 1 个异常空文件**：`pc-semi/scripts/_legacy-cat.mjs`、`_legacy-check.mjs`、`_legacy-dir.mjs`、`_legacy-file.mjs`、`_legacy-find.mjs`、`_legacy-grep.mjs`、`_legacy-parity-probe.mjs`、`_legacy-read.mjs`、`_legacy-slice.mjs`、`_legacy-style.mjs`、`_legacy-tree.mjs`，及 `pc-semi/m[1])`（0 字节空文件）。无功能变更（仓库卫生）。
- **删除依据**：11 个脚本均为只读探查脚本，数据源硬编码已删除的原版 Java 树（2026-11-12 整树删除，见 HANDOVER §16.6），属审计 A 登记的死路径资产。删除前已按用户放行做全仓只读 grep 复核（基线 `01dfff89`）：逐文件名核查代码、配置、全部 package.json scripts、文档与 CI 工作流，除审计文档与 HANDOVER 的登记性提及、`pc-semi/scripts/_tmp-clean.mjs` 首行一句说明其清理目录来源的注释（该脚本不调用 `_legacy-slice.mjs`，仅删除其生成的 `.tmp-legacy` 目录）外零引用；11 个脚本之间亦无互相 import。`pc-semi/m[1])` 文件名含 shell 特殊字符、无法被正常引用，grep 命中均为代码中的正则捕获组 `m[1])`，与本文件无关。
- **未含事项**：卫生线方案中的 `.gitignore` 清理、`auth-semi/.env.example` 新建、遗留资产登记文档不在本批范围，仍待处理；`scratch/`、3 个历史 SQL、`pos-semi/src/legacy/` 均未动。

## 2026-12-10 批次 · 工程规范基线 PR-standards-01（EditorConfig / Prettier / ESLint / Stylelint + quality-gates.json）

### 变更

- **背景**：审计 B《全仓库工程治理审计 B：编码、API、数据库、测试与交付规范》（`docs/ENGINEERING_STANDARDS_AUDIT_2026-12-10.md`）§2/§3、PR-standards-01：建立可机器执行的规范基线。只做加法：新增配置与脚本，不重构旧代码、不全仓启用 error、不改任何 `.github/workflows` 文件、不碰锁文件与支付/安全逻辑。功能来源：我方新增（工程治理，无新功能）。
- **新增根配置**：`.editorconfig`（UTF-8/LF/2 空格，uniapp-react 4 空格例外）、`.prettierrc.json` + `.prettierignore`（只加配置，不格式化旧文件；uniapp-react 4 空格 + 双引号 override）、`.stylelintrc.json`（仅 `*.css`，warning 级）、`eslint.config-base.mjs` + 各项目 `eslint.config.mjs`（ESLint 9 + typescript-eslint + react-hooks；error 只给全仓零违规的 `no-var`/`no-debugger`，其余 warn）。
- **脚本补齐**：admin-semi/pos-semi 补独立 `typecheck`（与各自 build 内的 tsc 调用一致）；四前端 + auth-semi 补 `lint` / `format:check`；admin/pos/uniapp 补 `lint:css`；auth-semi 补 `check`（`node --check` 4 个源文件）。`lint` 经新增 `tools/lint.mjs` 自举工具链（`npm install --no-save`，实测不动 package.json/lockfile；依赖进 devDependencies 后由 PR-standards-02 接管并退役本脚本）。
- **`quality-gates.json`**：根目录新增质量门禁矩阵，声明 6 个项目（admin/pc/pos/uniapp/auth/rust）的命令、是否 required、受影响路径与当前执行状态，与 PR #2 落地的 CI 矩阵（`frontend-pr-checks.yml` + `check-rust.yml`）口径一致；CI 接线由 PR-standards-02 完成。
- **基线数字**（grep 代理统计，精确 per-rule 计数待 PR-standards-02 首次 CI lint 运行）：`: any` 3151 处 + `as any` 984 处、`console.*` 383 处、松散 `==`/`!=` 583 处、`debugger`/`var` 均为 0；Rust `.unwrap(` 2252 处 + `.expect(` 398 处（只报告，待 PR-standards-03）。详见 `docs/ENGINEERING_STANDARDS_BASELINE_2026-12-10.md`。
- **验证**：ESLint/Prettier/Stylelint 基线与 `tools/lint.mjs` 均在本机 scratch 用自写样本验证通过（warn 不判红、error 判红、`--no-save` 不动 manifests）；推送触发的 `frontend-pr-checks` 结论待回收（本线不改构建语义，预期 green）。
- **未改**：`.github/workflows`、锁文件、现有 build 脚本语义、支付/安全逻辑、Rust 代码。

## 0.0.2 续 · 2026-12-10 批次（审计 A #10 §6 P0：支付/退款特征测试，只加测试不改生产代码）

### 测试

- **支付/退款 characterization tests（审计 A #10 §6 P0、审计 B #11 §8 高风险清单支付/退款部分）**：新增 `rust/crates/services/tests/payment_callback_characterization.rs` 与 `refund_characterization.rs`，只加测试、不改任何生产代码；测试暴露的可疑行为只登记在本线报告里、不顺手修。行为级用例走公开 API、无数据库无网络；路由接线与 SQL 守卫用 `include_str!` 源码断言锁定（与仓内既有源码钉同口径）。覆盖：微信/支付宝 RSA（伪造签名、篡改商户号/金额/订单号、缺 sign、裸 Base64 密钥）、Stripe webhook HMAC（伪造/篡改/畸形头、多 v1）、Xendit token、易支付/码支付 MD5（缺 sign、篡改金额、大小写签名）、网关分发与金额校验、支付宝当面付四项核对（app_id/seller_id/交易状态/金额）、易支付/码支付金额核对、退款状态词汇、退款渠道分发表（含未知渠道报错、码支付人工退款）、refund_sn 确定性格式、余额退款幂等标记、取消/支付 CAS 接线；DB 用例（重复回调幂等、重复 refund_sn、退款成功回调累加、取消侧骨架）以 `NEXTTRADE_TEST_DATABASE_URL` 为显式开关，未设置时跳过。编译验证：check-rust 工作流（结论见本线报告）；test-rust 执行待用户点名。

## 0.0.2 续 · 2026-12-10 批次（PR #9 库存租户隔离与 IDOR 修复）

### 修复

- **PR #9 库存操作作用域改取 JWT 身份（审计第七轮 P1）**：`product_stock` 路由的 `operator_from` 原按请求头 `x-admin-type` / `x-shop-id` 构造组织（店铺账号可伪造他店或平台身份），现只取 `AuthUser::scoped_shop_id`（平台 0 / 本店 / 供应商 0 / 缺失作用域哨兵 -1 fail-closed）；`StockOperator` 新增 `platform` 字段，列表查询组织解析收敛到 `resolve_list_shop_id`（店铺账号传他店 shop_id 直接 403，平台才可用请求值指定组织）。受影响面：库存分页、调拨选品分页、导入预览/导出、全部库存写操作（入库/出库/调整的记录归属与落点裁决现均以身份作用域为准）。
- **PR #9 详情类接口补归属校验（IDOR）**：出入库详情 `record_detail`、调拨详情 `allocate_record_detail`、调拨操作详情 `allocate_operation_detail` 补 `Extension<AuthUser>` 并在服务层校验归属——出入库记录须归属本店（他店按「记录不存在」处理，不泄露存在性）、调拨单须为调出方或调入方之一；平台放行。三个 handler 此前只取 State+ID、无身份无校验。
- **PR #9 调拨写路径补授权矩阵**：`create_allocate` 与 `cancel_allocate` 此前不校验建单/作废账号与调拨双方组织的关系，现要求账号为调拨一方（出库或入库组织是本组织），平台放行；调拨商品导入预览 `allocate_product_preview` 同口径（非平台账号须为一方）。`audit_allocate` / `stockOutAllocate` / `stockInAllocate` 本就按出库/入库组织比对 `op.shop_id`，随身份作用域收敛自动受益，未改规则。
- **PR #9 库存调整补商品归属校验**：`stock_adjust` 此前只按商品 ID 查库即改 `product` / `product_sku` 库存，不校验商品归属，店铺账号可改任意商品库存。现店铺账号只能调整本店商品（平台商品的门店分配库存不走本路径）；平台放行。
- **同类模式扫查一并修（库存域）**：采购收货 `receiving.rs` / 采购退货 `returns.rs` 按请求传入的单据 ID 取单后直接以单据组织落库存、无归属校验，现取单后补 `auth.ensure_shop_access(单据 shop_id)`（平台放行，店铺账号只能收/退本店单据）；库存预警 `stock_warning.rs` 的 `resolve_request_shop` 原优先读请求头 `x-admin-type` / `x-shop-id`，现只取 `AuthUser`（旧令牌回退由 `require_auth` 统一处理），8 个调用点同改。订单域（order_admin / aftersales / kitchen / order_log / proxy_*）已核对均走 `scoped_shop_id` / `ensure_shop_access`，无同病。
- **未做（§5 方法级权限覆盖）**：三个详情端点在 `generated_permissions.rs` 中仍无条目、权限中间件对未命中条目直接放行——属实，但 Java 契约中这三个 GET 读端点本身无方法级权限注解（生成表只含带权限的端点），发明权限名补表会偏离原版并可能锁死合法访问；默认拒绝未知路由与 CI 覆盖率检查属治理级改造，需另行裁定，本批只修租户隔离本身。回归钉：服务层与路由层新增源码级断言覆盖作用域解析、调拨归属、记录归属与 JWT 身份构造（无 DB 依赖）。

## 0.0.2 续 · 2026-12-10 批次（PR7 退款并发与资金幂等修复，未部署——迁移 2026-12-10_refund_sn_unique.sql 未执行，留待部署环节）

### 修复

- **退款创建额度 TOCTOU 收敛（PR7-1，审计第五轮 P1）**：`RefundApplyService` 四条创建路径（手工 create / 主动 create_proactive / 系统 create_system_refund / 买家取消 create_buyer_cancel）原为「先 assert_refundable 检查、后独立 insert」无事务无锁，并发可双双通过额度检查并自动出款。现统一收敛到原子占用入口 `create_apply_atomic`：单事务内对该订单全部商品 paylog 行 `FOR UPDATE`（选型理由：额度基数本就取自 paylog 行、与提现链 FOR UPDATE 先例一致、不引入咨询锁键空间约定），事务内按原占用口径（待处理/处理中/已处理）重算并插入，提交后才允许自动执行；买家取消的防重（同订单同发起方进行中申请）与全额可退检查同事务复核，函数外同名检查降为快速失败。判定逻辑抽纯函数 `refundable_check` 与 `assert_refundable` 共用，报错文案逐字不变；文档 §6 已确认的正向实现（占用集合口径、audit 排除自身复核、状态条件更新）全部保留。
- **渠道退款记录额度守卫口径统一（PR7-2，P1）**：`PaylogService::record_refund` 原守卫只计成功状态（`sum_refunded` 的 status=1），Processing 在途退款互相不可见且检查+插入非事务。现改单事务 + paylog 行 `FOR UPDATE` + 守卫口径「未失败即占用」（仓储新增 `sum_occupied_refunded`，status IN (0,1)，Failed 释放）；双口径裁定收敛：`paylog.refund_amount` 只记「已成功累计」（渠道轨由回调成功点累加），`record_refund` 发起时不再累加该列，消除旧「发起即累加 + 成功才计守卫」的漂移；同 refund_sn 重复提交幂等取回既有流水 ID（仓储新增 `find_refund_by_sn`），不重复占用不建新行。`sum_refunded` 保留为报表/展示的成功口径并注明不得作守卫。
- **余额退款事务外检查修复（PR7-3，P1）**：`credit_balance_refund` 原额度检查在事务外且读 `execute_refund_money` 早先加载的旧快照，事务内无条件累加。现检查移入事务：paylog 行 `FOR UPDATE` 锁内重读最新值判定 + 带上限条件（`refund_amount + $1 <= pay_amount`）的原子更新并断言 rows_affected=1；余额入账、流水、paylog 累加、幂等标记同事务；幂等键为本申请确定性 refund_sn，标记行（refund_log 中 `refund_pay_code='balance'` + `transaction_id=refund_sn`）已存在时直接返回成功，余额只增一次。
- **refund_sn 稳定幂等键（PR7-5，P2）**：单号生成由「秒级时间戳 + refund_id」现场生成改为申请创建时确定性生成 `RF{refund_id}` 并落库（纯函数 `refund_sn_for`，执行/重试恒同号；执行层关联表插入同步改幂等，已关联不重复插）。新增 PG 迁移 `rust/deploy/pg/2026-12-10_refund_sn_unique.sql`：refund_apply 加 refund_sn 列 + refund_apply/paylog_refund 两表 refund_sn 非空唯一索引（**未执行**，部署前须先按文件内前置检查清理存量同号重复行；落库为尽力而为，列未就绪时只告警不阻断创建，生成不依赖落库值）。
- **渠道 Err 最小收口（PR7-4 局部）**：渠道退款返回 Err（含超时）只代表结果未知，代码注释与日志明示 paylog_refund 保持 Processing（占用不释放）、申请停处理中待查，后续只能以同一 refund_sn 重试或等回调收敛，禁止另建新单重退。Unknown 态、durable job/outbox、钩子幂等事件表与四方对账属架构级改造，本批只报不修（见 PR7 报告施工结果章节）。

## 0.0.2 续 · 2026-12-10 批次（PR #8 订单取消与库存一致性修复，用户拍板取消「库存类只报不修」红线后施工）

### 修复

- **PR #8 INV-1/INV-3 无 SKU 取消库存恢复走错表**：买家/超时自动取消（`services/src/trade/order.rs` `cancel`）与礼物已付关单（`services/src/trade/gift_order.rs`）恢复库存时无条件传 `Some(item.sku_id)`，无 SKU 行 sku_id=0 直达 `product_sku.sku_id=0` 分支、0 行不恢复，商品级库存只减不增。两处均改为 `(item.sku_id > 0).then_some(item.sku_id)`，与仓内下单扣减/拍卖违约回滚/退款关单的既有正确口径一致；调度器自动取消走同一 `cancel`、自然受益。
- **PR #8 INV-2 restore_stock 不查 rows_affected**：catalog 仓储 `restore_stock` 与 `restore_stock_in_tx`（`infrastructure/src/db/repo/catalog/product.rs`）与 deduct 口径对称化——检查 `rows_affected`，0 行返回 `Error::NotFound`（签名保持 `Result<()>`，全部 8 处调用点无需改签名即显式感知失败：原本 `await?` 上抛者上抛、记日志者记真实错误，不再静默吞）。
- **PR #8 INV-4 支付/取消状态竞争**：`mark_paid`（`infrastructure/src/db/repo/trade/order.rs`）条件加 `order_status = 0`，与取消的 `transition_status(UNPAID → CANCELED)` 争用同一行同一状态列，已取消订单不得被支付回调改写回已付/待发货；预售两段已核对不误伤（定金到账不动 order_status/pay_status，尾款到账时订单仍为待付款；管理端预售尾款直写分支不经 mark_paid）。「渠道已扣款但订单已取消」的资金补偿策略属产品裁定，未定前仅记日志留痕、不自动退款不改单。
- **PR #8 INV-5 on_payment_success 忽略 mark_paid 返回值 + 钩子防重**：`on_payment_success` 绑定返回值，false（已取消/并发已付清）时不跑后置钩子直接幂等返回，与余额支付等既有正确调用方对齐。纵深防重补齐：积分赠送按 (user_id, relation_id=订单, change_desc) 查存跳过（新增 `user_points_log.has_order_point_grant`）、电子卡券分配按订单行查存只补差额（`e_card.allocate_cards_to_order_item`）、对账出账按 (record_type, record_id) 查存跳过（新增 `statement.statement_output_exists`）；分销/骑手/拆单三钩子经读实现复核防重属实（整单 COUNT 查存/派送单订单级查存/父单状态守卫），仅登记不改；店铺会员记账无订单级登记表、钩子级防重需新表迁移，本批靠流转门控根治、登记表另行立项。
- **PR #8 INV-6 次要瑕疵**：`cancel` 内 `!ok` 检查移到 cancel_remark 写入之前，流转失败不再先写备注。INV-6 本体（取消状态机 + outbox 补偿）属架构改造、INV-7（管理端 restore_stock 双表回加口径分叉）属口径待裁、OBS-1（取消未返还优惠券）未坐实——三项均只报不修，详见报告 `~/workspace/pr-batch-3-8/reports/pr8.md` 施工结果章节。回归钉：新增源码级断言覆盖 cancel SKU 归一、!ok/备注顺序、on_payment_success !marked 短路、mark_paid 状态条件、restore 两变体 rows_affected 守卫（仓内既有源码钉测试口径，无 DB 依赖）。

## 2026-12-10 批次 · PR#4 安全整改：SEC-001 / PAY-001 / AUTH-001~004 六条坐实问题直接修复

### 变更

- **背景**：PR #4《第二轮认证授权与支付资金一致性审计》六条问题经逐条只读复核全部坐实（证据见 pr-batch-3-8/reports/pr4.md），用户 2026-12-10 拍板取消「只报不修」红线、按审计修法直接施工。本批只动下列 8 个代码文件 + 本条 CHANGELOG；服务层退款（refund_apply.rs）、订单服务（services/trade/order.rs）等不在本批范围。功能来源：我方新增（安全整改，无新功能）。
- **SEC-001（refund_apply_admin.rs + generated_permissions.rs）**：退款申请 `del` handler 补 `Extension<AuthUser>` 并调用既有 `ensure_refund_access` 做店铺归属校验（与 updateField/batch 同口径，店铺账号删他店退款单必拒）；生成权限表补齐 `refundApply/batch|del|updateField` 三条（权限名沿用本域既有 `refundApplyUpdateManage`）。注：生成脚本 `tools/compat/gen_admin_permissions.py` 与 `docs/api-contract.json` 未随仓入库、生成链不可用，三条为按生成产物格式手工同步补齐并已在文件头注明，生成链恢复后须补契约重跑核对。
- **PAY-001（services/payment/balance_pay.rs）**：`pay_order` 资金链事务化——余额条件扣减、paylog 写入、订单/预售结算全部改在同一个 PostgreSQL 事务内执行（SQL 与各 repo 方法逐字一致，条件扣减/条件状态更新口径不变），任一步失败或状态未命中整事务回滚，删除原「回补余额+删 paylog」事后补偿分支；后置钩子改在事务提交后执行。
- **AUTH-001（services/identity/auth.rs + admin lib.rs）**：管理员 `refresh` 改为异步并重新读取账号复核启用状态（停用/删除后旧 refresh token 立即失效）；签发新对时同步吊销旧 refresh token（一次性消费+轮换，重放被拒，吊销表与登出共用 `token_revocation`、由 require_auth 校验；进程内实现的跨实例边界已在代码注释注明）；身份字段取最新账号记录，店铺/供应商作用域沿用旧令牌声明（选店会话上下文）。
- **AUTH-002（auth.rs login_mobile）**：短信验证码改用缓存层既有原子消费 `consume_matching_json`（Redis Lua / 内存锁内比对+删除），并发同码只允许一个请求成功；消费先于账号查询（校验失败不退回验证码，与会员侧先消费口径一致）。
- **AUTH-003（admin api_token.rs）**：API Token 认证在查到管理员后补 `is_active_admin()` 校验，停用/删除账号的 Token 立即不可用（与登录路径同口径）。
- **AUTH-004（public user_order.rs / pay.rs）**：两处 optional-auth 中间件区分「无令牌」（游客放行不变）与「带令牌但无效」（签名错误/过期/主体非法一律 401），与文件头契约注释对齐；`content/seo.rs` 同型实现不在本批文件范围，已在两处代码注释与报告中点名待后续统一。

## 2026-12-10 批次 · PR #6 支付回调验签与 Apple Pay SSRF 修复（PR6-1/2/4a/4b）

### 变更

- **背景**：PR #6 第四轮审计坐实 UMS 通知未验签（P0）、Apple Pay validateMerchant SSRF（P1），及清单新发现 PR6-4a（五渠道共享密钥未配置即不验签 + status 缺失默认 SUCCESS）、PR6-4b（通用退款回调无验签）。用户已拍板取消「支付类只报不修」红线，本批直接修复；PR6-3（PAY-001 标记/结算两步无 outbox）属架构级状态机改造、修法不唯一，本批只报不修。功能来源：我方新增（安全修复，无新功能）。
- **PR6-1 UMS 通知（services/payment/apple_pay.rs）**：仓库证据只能确定后台配置 `applePayUmsSignType`（SHA256/SM3 算法名）、收单商户号与收单密钥的存在，UMS 官方验签协议的签名字段与待签串构造在仓库内无据可依——不凭猜测编造签名算法，`notify_ums` 改为 **fail-closed**：先做可判定核对（paylog 存在、pay_code 必须为 `applepay`、报文若带金额/币种/商户号则必须与本地 paylog 及配置精确一致），最终一律拒绝并告警，不标记已支付、不推进结算；正式验签待 UMS 官方协议资料补齐后落地。另在 infra `mark_paid_by_pay_sn` 加交易号唯一性护栏：非空 transaction_id 已被其它 pay_sn 绑定时更新不生效（同 pay_sn 多行合单/定金场景不受影响），惠及全部渠道回调。
- **PR6-2 Apple Pay SSRF（services/payment/apple_pay.rs）**：`validateMerchant` 的 validationUrl 改为 URL 解析 + HTTPS 强制 + 官方 hostname 精确 allowlist（生产 `apple-pay-gateway.apple.com` / 沙盒 `apple-pay-gateway-cert.apple.com`）+ 端口限 443 + 拒 userinfo/fragment；DNS 解析后任一结果落入 loopback/private/link-local/multicast 等非公网段即拒绝，并把解析到的公网地址钉到本次请求防 rebinding/TOCTOU；禁重定向（Policy::none，原默认跟随最多 10 次）；保留 15s 超时并新增响应大小上限 256 KiB，错误信息脱敏（不再回显上游响应体）。附单元测试（合法官方 URL 通过、四类绕过形态与非公网 IP 段拒绝）。
- **PR6-4a 五渠道回调 fail-closed（routes/payment/paylog.rs）**：huifu/lakala/yeepay/yabandpay/yunpay 分支改为 `payChannelNotifySecret` 未配置（或为空）时直接拒绝回调（400 FAIL），不再跳过验签直接入账；请求体缺 `status` 字段不再默认 `"SUCCESS"`，直接拒绝。行为变化：未配置该密钥的部署上这五渠道回调将全部被拒（原为无验签放行），启用这些渠道前必须先配置密钥。
- **PR6-4b 通用退款回调验签（routes/payment/paylog.rs）**：`refund_notify` 接入与支付回调同等的共享密钥校验——五渠道须配置 `payChannelNotifySecret` 且 `x-pay-signature` 头匹配才更新退款状态，未配置 fail-closed；其它 payType 无已落地验签协议一律拒绝（微信仍走专属验签 handler）；同时消除 `status` 缺失默认退款成功（原 `unwrap_or(1)`），缺失直接报错。

## 2026-12-10 批次 · 供应链路由大文件按子域拆分（TD-003 第一拆，纯代码搬家）

### 变更

- **背景**：技术债务审计 TD-003 建议优先顺序第 1 位——`rust/crates/api/admin/src/routes/supply_chain.rs` 约 3,777 行混装供应商/商品/采购订单/收货/对账/付款/退货/设置多类路由。本批按审计修法以业务子域拆模块，**保留原有公开 API 和 SQL 行为**：纯代码搬家，不改任何路由路径、handler 逻辑、入参出参、权限校验。功能来源：我方新增接线（债务治理，无新功能）。
- **拆分结果**：原单文件改为 `supply_chain/mod.rs`（保留 `routes()` 路由注册与 `implemented_routes()` 原样、子模块声明与测试）+ 9 个子模块——`common.rs`（共享助手：分页/通用表读写/行转 JSON 及跨组共用的单号生成、金额与时间解析）、`suppliers.rs`（供应商+供应商分类，11 路由）、`products.rs`（供应商商品，9 路由）、`purchase_orders.rs`（采购订单，8 路由）、`receiving.rs`（采购收货，3 路由）、`reconciliation.rs`（采购对账，10 路由）、`payments.rs`（采购结算应付/付款，4 路由）、`returns.rs`（采购退货，5 路由）、`settings.rs`（采购设置，2 路由）；路由合计 52 条与拆分前逐条一致。services/infrastructure 层不在本批范围。
- **等价性证据**：脚本逐项比对拆分前后——52 条路由路径+方法集合一致、52 条 implemented_routes 一致、94 个顶层函数/结构体逐一做函数体文本哈希比对全部相同、正文非空行多重集全等。差异仅三类：① 各子模块按实际使用裁剪 `use` 导入并新增 `use super::common::*;` 等模块内引用；② 被跨模块引用的函数/结构体可见性由私有改为 `pub(super)`（`Pg`/`SupplierFormExtract`/`OrderItemInput` 的字段同步 `pub(super)`，`row_to_json` 保持 `pub(crate)` 并在 mod.rs 原路径重导出）；③ 两处源码级不变量测试的 `include_str!("supply_chain.rs")` 改为拼接 mod.rs 与 9 个子模块全文（断言内容不变）。
- **未改**：`routes/mod.rs` 装配点零改动（仍以 `supply_chain::routes` / `supply_chain::implemented_routes` 引用）；本批不部署后端，二进制发布由主线决定。

## 2026-12-10 批次 · 部署文档目录口径修正（PR #3 审计 TD-015）

### 变更

- **背景**：PR #3《全局工程审计与整改交接清单》TD-015 指出 `rust/deploy/README.md` 仍按旧目录描述前端：构建命令写 `cd rust/web/admin-semi` / `cd rust/web/pc-semi`、称「当前前端只有两套 React 工程」「`rust/web` 仍是 pnpm workspace 根」。按当前 main 实测核对：仓库内已无 `rust/web` 目录、无 pnpm-workspace 文件，前端工程全部位于仓库根目录（admin-semi / pc-semi / pos-semi / uniapp-react，另有 auth-semi 认证服务）。本批仅修正该 README 的前端构建与部署一节，纯文档修正，无代码与行为变更。功能来源：我方新增（工程治理，无新功能）。
- **修正内容**：构建命令改仓库根目录路径并对齐现行 workflow 口径（管理端先按 pc-semi 锁文件装共享 Sass、再于 admin-semi `npm ci && npm run build`；PC 商城 `npm run build`；补 POS `npm run build` 与 H5 `npm ci --legacy-peer-deps && npm run build:h5` 两端命令）；部署表源码路径改 `admin-semi/`、`pc-semi/`；删除 pnpm workspace 根的过期表述；§2 的 `deploy/nginx.conf` 改全路径 `rust/deploy/nginx.conf`；旧 Vue 原型移除说明保留，去掉已不存在的 `rust/docs/` 文档引用。

## 2026-12-10 批次 · PR#4 ENV-001 低风险部分：前端 .env.example 模板 + .gitignore 忽略规则

### 变更

- **背景**：PR #4《第二轮认证授权与支付资金一致性审计》ENV-001（P2，配置治理）。施工前只读核实（当前 main）：`admin-semi/.env` 仅 3 个 `VITE_` 功能开关变量、`uniapp-react/.env` 为 API/静态资源配置 + 功能开关 + 默认用户名/密码变量，且默认用户名与默认密码当前值均为空，两文件均无非空 secret 类变量——低风险施工条件成立。本批只落 ENV-001 的低风险部分；SEC-001 / PAY-001 / AUTH-001~004 为认证授权与支付资金逻辑语义问题，只出裁定条目、不在本批施工。功能来源：我方新增（配置治理，无新功能）。
- **新增 `admin-semi/.env.example` / `uniapp-react/.env.example`**：只含变量名、空值与占位说明，作为公开配置模板；真实 `.env` 不入库。
- **`admin-semi/.gitignore` / `uniapp-react/.gitignore` 追加忽略规则**：`.env`、`.env.*`，并以 `!.env.example` 放行模板文件。
- **未执行（登记待裁定）**：`.gitignore` 不会取消已跟踪文件的跟踪——`admin-semi/.env` 与 `uniapp-react/.env` 目前仍被 Git 跟踪，是否 `git rm --cached` 取消跟踪须先确认团队工作流与构建依赖（CI 是否依赖入库 .env），另行裁定后执行；Git 历史 secret 扫描亦不在本批范围。

## 2026-12-10 批次 · 技术债务审计 PR#1 落地（一）：CSS 重复定义归并（TD-001 增量）+ PC tsconfig 临时目录清理（TD-006-1）

### 变更

- **背景**：按 PR #1 合并入 main 的《全仓库技术债务审计基线》（docs/TECHNICAL_DEBT_AUDIT.md）施工。本批只做其中「已确认问题」里低风险、改法明确的两条；TD-004/TD-007（前端 CI 门禁、锁文件安装策略）与 PR #2 线重叠，跳过；TD-002/TD-003/TD-005/TD-008 为结构级/治理级大项，另行裁定。功能来源：我方新增接线（债务治理，无新功能）。
- **TD-001 增量（admin-semi/src/styles.css）**：审计点名的重复选择器中，`.page-content`、`.base-settings-list` 已由前批布局标准化合并为单块；本批续并其余三处——`.auto-config-subgroup` 顶层 6 块 → 1 块、`.auto-config-field` 顶层 4 块 → 1 块、`.auto-config-card` 顶层 3 块 → 1 块，合并块置于原最后一块位置、只承载级联最终生效值（逐块人工核对，含 subgroup 的 `border` 简写覆盖 `border-left` 长写的简写/长写交互，最终四边均为 `1px solid #e6edf7`）。三者的 @media 变体（max-width:1100px）为响应式有意重复，未动。
- **`.login-page` 本批不并（已验证不安全）**：其 7 块中 @media (max-width:960px) 的 `padding:18px` 插在顶层块之间，朴素归并会让顶层 `padding:32px` 在 ≤960px 时反压该媒体规则、改变登录页窄屏内边距——归并需人工语义处理，留待 TD-001 后续批次（PR-C）专门处理，不在本批硬并。
- **等价性证据**：脚本对合并前后全文件 1312 个不同选择器逐一做级联生效值对照，除 subgroup 的 `border-left` 一处为对照工具不展开 `border` 简写的模型假象（已另用简写展开校验四边长写值逐项一致）外，其余全部逐项等价；选择器集合不变；CSS 大括号 1507 → 1497 对平衡，文件减少 7,129 B。
- **TD-006-1（pc-semi/tsconfig.json）**：按审计建议清理 include 中已无引用的历史临时构建目录 12 个（.next-verify、.next-verify-3004、.next-check-dev、.next-final、.next-routetest{,2,3,4,5}、.next-build、.next-rp、.next-groupon——全仓核对仅 tsconfig 自身引用）。保留 `.next/types/**/*.ts`（正式构建目录）与 `.next-dev/types/**/*.ts`（现行 `scripts/run-next.mjs` 的 dev 模式实际 distDir，`next.config.mjs` 以 PC_NEXT_DIST_DIR 读取，属在用目录、非临时残留）。仅改 include 列表，compilerOptions 与类型严格度未动；H5 strict 分阶段收紧（TD-006-2）不在本批。

## 2026-12-10 批次 · 前端 PR 质量门禁与锁文件安装（按 PR #2 落地）

### 变更

- **来源与方式**：PR #2「ci: 建立前端 PR 质量门禁并强制锁文件安装」（分支 chore/frontend-ci-quality-gates）作为工作单，用户定案按 PR 内容改 main、不合并 PR 本身。落地前逐文件核对：main 上 4 个被改文件（build-admin/build-h5/build-pc/ScaleManager.ts）与 PR 基线 7a8e3418 的 blob 逐一相同、零分歧，PR 内容原样落地，不存在覆盖 main 其他改动的风险。功能来源：我方新增（工程治理）。
- **新增 `.github/workflows/frontend-pr-checks.yml`**：前端改动（admin-semi/pc-semi/uniapp-react/pos-semi/.github/workflows）的 PR 与 push 到 main 时自动跑四端构建检查——Admin 先按 pc-semi 锁文件装共享 Sass、再装 admin-semi 并构建；PC 锁文件安装 + Semi CSS 准备 + typecheck + Next 构建；H5 锁文件安装 + typecheck + Taro 构建；POS 锁文件安装 + 构建；另含 workflow_dispatch 手动触发。
- **发布工作流强制锁文件安装**：`build-admin.yml` 去掉 admin-semi 的 `npm ci || npm install` 静默回退，pc-semi 不再用 `npm install sass --no-save` 临时装 Sass，改为 pc-semi 与 admin-semi 各跑锁文件 `npm ci`（与新检查工作流同口径）；`build-pc.yml`、`build-h5.yml` 同步去掉 `npm ci` 失败回退 `npm install`（H5 保留 `--legacy-peer-deps`）。
- **`pos-semi/src/bluetooth/ScaleManager.ts`**：`tare()` 去皮命令写入蓝牙特征前先拷贝进新建的 ArrayBuffer，避开 `Uint8Array<ArrayBufferLike>`（可能由 SharedArrayBuffer 支撑）在严格类型检查下不满足 Web Bluetooth `BufferSource` 的问题。

## 2026-12-10 批次 · Admin 页面布局标准化（固基准 / 摘重复留白 / 清理叠加与死样式）

### 变更

- **背景（用户 2026-12-10 定案）**：用户点选布局标准化第 1+2+3 步一口气全做。审计（admin-layout-standard/AUDIT.md，以当前 main 实测）坐实：全站唯一留白管理者 `.page-content` 本身被三处定义叠加、padding 双值靠级联顺序偶然生效；`.base-settings-list` 的 `padding:0 20px` 与 `.page-content` 重复留白，使全部设置引擎页（30+ 面）左缘缩进 40px、与表格页 20px 参照线分裂；`.kefu-setting-page` 横向同病；`.page-skeleton` 在内容区内二次留白、切页落定瞬间横跳；另有三套已死亡的历史布局系统零引用仍随包发布、`.wx-reply-page` 列头规则五层叠加。本批只动 `admin-semi/src/styles.css` 的布局层规则，不动任何卡内留白、功能与组件逻辑。功能来源：我方新增接线（布局规范治理，无新功能）。
- **第 1 步 · 固基准**：`.page-content` 三处定义（545 flex/overflow/padding 20px 24px 32px、4280 padding、4357 background）合并为一处，**钉死现行生效值 `padding:15px 20px 20px`**（未「恢复」545 行的 20/24/32，全站零位移），其余属性按最终生效值合并保留（flex:1、overflow:auto、background:#f5f7fa；暗色/浅色主题的带 body 前缀背景规则特异性更高、不受影响，未动）。`.page-skeleton` 的 `padding:20px 24px` 改为 `0`，消除骨架期左 44px → 落定 20px 的横跳（骨架其余形态与动画未动）。
- **第 2 步 · 摘重复留白（纯几何）**：`.base-settings-list` 三个定义块合并为一处并**删去 `padding:0 20px`**（其余按最终生效值整理：margin:0、width:100%、max-width:none、display:flex、flex-direction:column、gap:16px，不再留互相打架的残块）——全部设置引擎页（configPages 直驱 + 自带 def 渲染 + O2O 两处 + 微信自动回复页）左缘由 40px 归到 20px，与手写标准卡页面及表格页参照线对齐；`.kefu-setting-page` 去掉横向 20px（`padding:0 20px 80px` → `0 0 80px`，底部 80px 纵向收尾保留）。
- **第 3 步 · 清理叠加与死样式（全部先全仓 grep 复核零引用，只合并同值）**：删除三族死布局系统共 74 条规则（`.base-settings` 1120 限宽族、`.settings-redesign` 1180 族、`.settings-panel` 整族，含各自 @media 内规则；浅色模式卡片柔影选择器组里残留的 `.settings-panel` 一并摘除——该类全仓零引用，摘除无视觉变化）；`.wx-reply-page` 列头五层叠加（thead 3 块 / row-head 5 块 / :hover 2 块 / :first-child 4 块 / :last-child 4 块，共 18 块）按最后生效值合并为 5 条规则（最终值如 row-head 高 50px、padding 0 16px、首列 padding-left 22px、背景 #f2f4f7 !important 等逐项与合并前级联结果等价，tbody 等其余规则未动）；`.base-settings-card .semi-card-header-wrapper` 四层定义逐值核对后合并为一处（最终生效集 = `padding:0 !important` + `border-bottom:0 !important`，即靠叠加凑出的卡头口径原样保留）；`.wx-auto-page` 两处定义合并为一处（margin:0 auto + max-width:none，合并后仍无实际限宽）。
- **等价性证据**：施工脚本对全文件每一个选择器做了合并前后的级联生效值全量对照——除上述三处点名的 padding 变更（.page-skeleton / .base-settings-list / .kefu-setting-page）外，**所有存活选择器的最终生效属性逐项等价**；删除的 59 个选择器全部属三族死系统（零引用）。CSS 大括号 1605 → 1507 对平衡，文件 9906 → 9356 行。
- **未做（按审计分工留待后续）**：第 4 步例外布局修饰类（--narrow/--split/--workspace）未立，`.wx-menu-layout` 等第三类合理布局数值未动；第二类核实项（微信自动回复页缩进链末段 24px 是否看齐 18px、`.wx-reply-page` 卡 body 16/20/20 偏差、StoreWorkbench/FinanceMoreLists 的 760 限宽定性、表单控件限宽 620/640/680 统一口径）本批均未动，待另行定案。

## 2026-12-10 批次 · 后台启动链路治理（i18n 去阻塞 / 壳组件懒加载 / 角标去重拉 / iconfont 与 fallback 包移出关键窗口）

### 变更

- **背景（用户 2026-12-10 定案，含推翻此前 i18n 定案）**：用户转来首屏性能源码分析并点选全做——「连语言包阻塞一起改（先默认渲染后切换）」。基线（admin-startup-baseline/BASELINE.md，以构建产物实测）坐实四笔账：入口单体 944KB 里 AdminLayout 同步拖着消息中心/店铺弹窗/语音播报；非中文首访串行等 en 语言包（793KB raw / 278KB gzip）才渲染任何东西、连登录页都等，是全链最大阻塞；两个菜单角标 Hook 以 page 为 refreshKey 每次切页各重拉一次（refData 未覆盖）；index.html 四个 iconfont preload 里两份装修专用也占着关键窗口；en 用户激活后立即后台补下 689KB 的 zh fallback 包与首屏抢带宽。功能来源：我方新增接线（启动链路治理，无新功能；不改变权限过滤、菜单构成、消息通知与登录行为）。
- **i18n 去阻塞（i18n/index.tsx，用户新定案）**：删除 I18nProvider 的 ready 门——全语言立即渲染。非默认语言首访先以默认语言渲染（全站文案以中文为 key，t() 回显 key 本身即正确中文，登录页立即可见），目标包异步加载到达后经 changeLanguage 整页一次切换，Semi locale 由 LocaleShell 随 locale 同步切换；切换只发生一次（bootstrap 只跑一轮）。activateLocale 加失败回落：当前包/默认包加载抛错时回落默认语言、保持已渲染界面不白屏（此前非中文环境包加载失败会永久卡在 Loading 屏）。用户手动切换语言的既有路径（setLocale 等包后切换）行为不变；中文用户路径零变化（先渲染、zh 包后台补齐，与 2026-12-09 口径一致）。styles.css 中 .i18n-loading 样式随 ready 门删除成为无引用死样式，本批未动 styles.css（避免与并行线冲突），留待后续清理。
- **AdminLayout 非即时组件懒加载（layout/AdminLayout.tsx）**：AdminMessageCenter、SelectShopModal、VoiceBroadcast、VoiceBroadcastTip 改 React.lazy + Suspense（fallback=null），四者均有 default export、直接懒加载；MsgAccountKind 改 type-only 静态导入（编译期擦除）。SSE 连接、未读计数、两角标 Hook、菜单与三层门控（系统模式/万象/授权）全部留在壳内同步，红线未动：消息中心打开路径（点铃铛 → 清零/刷基准/重连 SSE → 弹面板，面板 visible 驱动拉数的 effect 在懒组件挂载时以 visible=true 正常触发）、店铺切换、语音播报事件链（壳内 dispatchVoiceDeltas 不变，播报组件渲染即触发装载）行为与数据一律不变，仅代码装载时机后移。
- **角标去切页重拉（hooks/usePendingApprovalCount.ts、useUnrepliedInquiryCount.ts）**：两个 Hook 的 effect 依赖由 [refreshKey] 改为 []——登录挂载立即拉一次 + 60 秒轮询保留，切页不再各重拉一次（每次切页省 2 个请求）。**新鲜度上限 = 轮询周期 60 秒**（本批选「保留轮询」而非短 TTL 共享缓存：两 Hook 各自单例挂载、无跨组件重复请求可合并，缓存层无额外收益）。refreshKey 参数保留仅为兼容既有调用签名（改名 _refreshKey，不再产生任何效果），AdminLayout 调用点与注释同步更新。
- **iconfont 移出关键窗口（index.html + 新增 src/decorateIconfont.ts + App.tsx 一处 effect）**：index.html 四个 preload 只保留菜单家族两份（lyecs-defined-iconfont：font_400590 + 生产 icoDefinedCss 配置值 font_4761676，服务菜单图标字段/IcoPicker、侧栏首绘要用）；装修专用两份（iconfont-pc font_4389188、ico-decorate font_3378474，字体族已逐份实抓核对）移出，改由新模块 decorateIconfont.ts 在首次进入装修相关路由时注入 <link rel="stylesheet">（JS 注入的真实 link 元素不受 index.html 注释里 @import 历史坑影响），注入一次会话内有效。页面 key 集合与 PAGE_CHUNK_LOADERS 中指向 DecorateMobilePages/DecoratePcPages/PcDecorateEditor/decorateEditorH5 的 22 个条目一一对应；App.tsx 仅加一条 `useEffect([page])` 调用（含冷启动直达装修页的初始挂载），未动导航逻辑。
- **语言 fallback 包移出关键窗口（i18n/index.tsx）**：非默认语言激活后补齐默认包（fallbackLng 兜底）由「立即后台下载」改 scheduleIdleTask——requestIdleCallback（timeout 4000ms）优先、无则 setTimeout 2000ms 降级；当前语言包本身在去阻塞后走同一异步切换路径，不再引入新阻塞。中文用户的 en fallback 包此前本就不在启动路径主动加载，不受影响。

## 2026-12-10 批次 · 后台门店库存日历页补套标准卡片容器

### 变更

- **背景（用户 2026-12-10 反馈「这个页面好像没套上样式」）**：定性坐实——不是样式没加载：该页专属样式 `inventory-calendars.css` 已随页面 chunk 正常下发（线上实测 200、类齐全），缺的是**标准容器**：页面根节点是裸 `<div className="stock-calendar-page">`（该类名全仓零样式规则），Semi Table 直接坐在页面渐变底上，没有全站标准白卡承载；同域其他页要么走框架 ListPage 的 `<Card className="table-card" shadows="hover">`、要么自绘页同款套 Card，唯独本页裸奔。与分销模式页「缺标准容器」同病。功能来源：我方新增接线（样式容器归一，无新功能）。
- **修法（只改 `admin-semi/src/pages/InventoryCalendars.tsx`）**：主表格外层套上全站标准 `<Card className="table-card" shadows="hover">`（与 ListPage 及 AppVersion/Authorities/Categories 等自绘表格页同款），表格、工具栏、分页随之进白卡（卡体口径 `.table-card .semi-card-body` 14px 18px、全站底色批的去边框+8px 圆角+柔影自动生效）。三个弹窗本就在卡外、未动。
- **边界**：功能、接口、字段、列定义、三个弹窗（某日/统一/按时段设置库存）逻辑零改动；页面专属 CSS 一字未动（其单元格/工具栏/弹窗表单样式原本就正常加载）。

## 2026-12-10 批次 · 后台设置/参数类页面样式收敛（A1+A2+B 三批，统一标准样式组件）

### 变更

- **背景（用户 2026-12-09 定案）**：「应该收敛一下无用的参数样式页面，统一调用一个标准样式组件。」盘点（admin-style-converge/PLAN.md）坐实三代并存：AutoConfigPage 引擎一代、SettingsCard/config-* 二代准标准（11 文件）、约 20 页全自绘。本批 A1+A2+B 一口气收敛，全程只换样式外壳与渲染路径，不动接口、字段与保存口径。功能来源：我方新增接线（样式体系收敛，无新功能）。
- **A1 · 灭二代（11 文件）**：KefuAccessSettings、ShippingSettings、ShopMemberSettings、StaffFundSettings（只换壳、JSON 编辑器不动）、StoreEntryRuleSetting、StorePickupSetting、UserAuthenticationSettings、WechatLiveMiniAppSetting、WholesaleSetting 及 O2ODeliveryServicePages、WechatVoicePages 的设置段——SettingsCard/config-* 标记全换 auto-config-card/section/field/control/actions 标准标记，状态逻辑与 payload 逐字保留。随之**删除 components/SettingsCard.tsx 与 styles.css 中 .config-* 全套定义**（两处定义块 + 暗色模式两处选择器残留 + config-field--dispatch 规则；wx-auto-layout 两条规则改指 .auto-config-field），删除前全仓 grep 确认零引用。
- **A2 · 五小页转引擎 def**：GiftOrderSettings、PaidCancelRefundSettings、SystemModeSettings、AccountSecuritySettings、AiGuideSettings 改为本文件内 ConfigPageDef + AutoConfigPage 引擎渲染（DepositSettings 同款包装形态）；校验、disabled 联动、字符串型金额、保存后缓存副作用分别以 validate / rules.disabledWhen / renderer / onSaved 逐项复刻，payload 等价。
- **B · 整页/嵌入段（11 文件）**：转引擎 def——AdSettings、OpsCodeSettings、AiMcpSettings 及 MultiLanguagePages 内 AiImageSetting 段；回退标记换壳并在各页 notes 写明阻断点（payload 子集拼装/字符串回写/保存后回填等引擎复刻不了）——AuctionSettings、FontSettings、PriceDisplaySettings、FederationSettings、SupplyChainSupplierPages 内 PurchaseSetting 段、SalesmanSettlementPages 结算设置段、HubConfig 发布弹窗段；PromotionExtraPages 内 SignInSetting 段经盘点为多记录 CRUD 且已走 ListPage/FormDrawer 标准件，无自绘可收，未动。OpsCode/AiGuide 的样式硬编码色值随手写样式删除、由主题令牌接管（无数据色值误清）。
- **不在本批**：BuyStyleSettings、KefuSettings、PaymentSettings/NoticeSettings 页签壳（C 类，待用户另议），未动。

## 2026-12-09 批次 · 后台概览页布局按原版收（等高 / 排列 / 字号 / 图表内边距）

### 变更

- **背景（用户 2026-12-09 反馈「admin 概览好像布局存在问题」，点选「连排列和字号一起按原版收」）**：诊断坐实主犯——Semi 栅格是 float 布局、同行列高互不拉齐（原版 Element Plus 栅格为 flex、列天然拉齐，此口径移植时丢失）：第二行成交趋势卡与待办卡底边差约 21px、第四行最新订单卡与快捷入口卡差约 98px（快捷卡下方露出近百像素空渐变底）；另有图表卡内边距独一档、两张趋势图被隔开、统计数字与卡标题比原版采样小一档。功能来源：原版有·我方改口径（布局口径对齐原版概览页组织与采样值，我方 Semi 实现收拢）。
- **同行等高（作用域只限概览页）**：Dashboard 根 Space 加 `dashboard-page` 类，styles.css 新增 `.dashboard-page` 作用域段——Row 改 flex 拉伸、Col 改纵向 flex、卡片 `flex:1` 占满列高，同行卡片底边对齐；不改全局 `.semi-row`，不波及全站其他页面。等高只落卡片盒子，卡内图表（定高）/表格（自然高）排布不变。
- **排列按原版收拢（Dashboard.tsx 区块重组，数据与接口不动）**：改前 = 统计行 → 成交趋势 16 + 待办 8 → 访问趋势整行 24 → 最新订单 16 + 快捷入口 8（两图被隔开、16+8/24/16+8 节奏跳变）；改后 = 统计行 → **成交趋势 12 + 访问趋势 12（趋势区同排相邻）** → 最新订单 16 + 待处理事项 8 → 快捷入口整行 24（入口格改四列一行）。两图同排后高度统一 276px（访问趋势原 260px 上调对齐，Suspense 占位高与成图高同步改、仍逐一相等），各自的天数切换与共享请求（loadTrend 去重）不变。
- **图表卡内边距统一**：`.chart-card .semi-card-body` 由独一档 `8px 10px 4px` 改为与全页其他卡一致的 `16px 18px`。
- **字号按原版上调一档（概览页作用域内）**：统计大数字 `.stat-value` 24px → 28px（原版采样 28–32px 取 28，行高 36px）、卡片标题 15px → 16px；辅助文字 12–13px 保持不变。`.stat-value` 全局规则未动（装修预览等其他使用处不受影响）。
- **边界**：上一批提速改造（趋势请求去重、分区块 Spin、TrendChart 懒加载与占位）全部保留不回退；接口、字段、统计口径零改动。改动文件仅 `admin-semi/src/pages/Dashboard.tsx`、`admin-semi/src/styles.css`。

## 2026-12-09 批次 · 后台上游货源页货源表/采购日志迁入框架 ListPage（全站统一宽度机制）

### 变更

- **背景（用户 2026-12-09 定案）**：「全站的宽度应该都是统一的，应该是调用几个标准样式，而不是一个地方写一个宽度、一个地方写一个样式。」上一批超宽修复给本页两张自有表硬编码 `scroll={{x:1120}}` / `scroll={{x:1210}}` 正是被批评的写法；本批把货源表、采购日志整体迁入框架 `ListPage`，本页不再有任何自有宽度数值。功能来源：原版有·我方改口径（框架 ListPage 为全站标准列表机制，本页接线归一）。
- **标准宽度机制（一句话定义）**：表格宽度不由页面写死——框架 ListPage 以「列宽总和（无 width 的列按 150 计）+ 操作列宽（有行操作时）+ 勾选列 60（可勾选时）」算出 scrollX，再用 ResizeObserver 量卡片实测宽度，仅当 scrollX 超过卡片宽 − 48 时才给表格设 `scroll={{x: scrollX}}` 让溢出在卡内横滚，否则不设 scroll、表格自然撑满卡片；每页条数由框架按容器高度自适应（5–50）。全站标准列表页共用同一份实现。
- **迁移方式（甲方案）与契约归一**：此前自绘的理由是「后端契约 {list,total} 与 ListPage 期望的 {records,total} 不一致」——复核证伪一半：两接口返回的 `PageResult` 序列化时**同时输出 records 与 list**（core types 的 PageResult 自定义 Serialize 双写），ListPage 读 `records/total` 本就兼容；真正的差异只剩分页参数名——框架统一发 `size`，两查询结构体只认 `pageSize`。按仓内标准写法（`brand.rs` / `category.rs` / `comment.rs` 先例）在数据源处归一：`UpstreamProductQuery`、`OrderLogQuery` 的 `page_size` 加 `#[serde(rename = "pageSize", alias = "size")]`（旧 pageSize 参数照常可用），不为这点差异保留整套自绘表，也不给框架新造参数映射功能。
- **前端迁移（只改 UpstreamSources.tsx）**：货源表、采购日志改 ListPage——筛选（货源/关键词/状态、状态）走框架 filters、列定义走 ColumnConfig（列宽逐列与原表一致）、行操作走 rowActions（货源表：启用开关 + 改中文译文；采购日志：重试，manual 态禁用 + Tooltip，与原行为一致）、启停/改译文/同步/重试后的外部刷新走 FinanceLists 同款 `_reload` token query 先例；两张自有 Table、自有分页状态与手写 fetch 全部删除，硬编码 1120/1210 随之清零。迁移后两表自然进框架标准 Card（原自查项「表未套标准 Card」一并解决）；三区标题仍为页面分节 Title——框架 ListPage 的 cardTitle prop 当前未实际渲染、无标准分节标题件，点名保留不冒充已解决。
- **行为对齐（随框架标准、非功能丢失）**：关键词改为与全站一致的输入即查（原为点搜索/回车才查）；筛选下拉的单项清除改为框架统一的「重置」清全部；每页条数改为框架按高度自适应（原固定 10 条）。字段、接口、行操作、弹窗（货源新建/编辑、连通测试、同步结果、改译文）一个未动。

## 2026-12-09 批次 · 卡券组 × 上游绑定「双层对称」改造（卡券组下沉 SKU 级 / 上游绑定上浮商品级）

### 变更

- **背景（用户 2026-12-09 定案）**：此前两条交付链各只通一层——卡券组只能挂商品（同商品所有规格共用一个卡池），上游货源绑定只能挂 SKU（每绑一条暗地里新建一个挂靠 SKU，无规格商品绑不了）；且两链开关独立、无互斥校验，同开必双发（本地发卡 + 上游采购各一份）。本批按「SKU 级优先、商品级回落/兜底」的对称口径一次改造两面（口径与仓内 is_inquiry 两级模型一致），功能来源：我方新增。
- **卡券组下沉到 SKU 级（改造面 A）**：迁移 `2026-12-09_sku_card_group.sql` 给 `product_sku` 加列 `card_group_id integer NOT NULL DEFAULT 0`（0 = 未挂、回落商品级）；实体 `ProductSku`、保存 DTO 与 VO 同步加字段，SKU 保存/回读全链贯通（仓储 insert/update 的扩展列 UPDATE 一并带上）。发卡取组统一为「订单行 SKU 的组 > 0 用之，否则回落商品组，两级皆 0 不发卡」——支付成功钩子与订单详情兜底分配两处同改同口径。后台库存页口径细化到 SKU 行：卡密行库存 = 有效组（SKU 级 ?? 商品级）未用卡数，不再被 SKU 库存覆盖（库存分页与调拨选品两处同逻辑同步改，行结构与两条 SQL 末尾追加 `sku_card_group_id` 列）。管理端商品编辑抽屉：卡密商品的 SKU 行新增「卡券组」下拉（选项走既有 `/product/eCardGroup/list` 端点，未选显示「回落商品级」），随商品主表单保存；商品级原选择器保留作默认/回落。
- **上游绑定上浮到商品级（改造面 B）**：`product_source_binding.sku_id = 0` 正式定为商品级绑定（表列本有 DEFAULT 0，不另建表不加 scope 列）；`BindingSaveDTO` 新增 `scope`/`sku_id`——`scope=product` 不建 SKU 直接落商品级绑定，`scope=sku` 挂商家已有 SKU（校验归属、不新建、不改写该 SKU 的价格/名称），缺省维持旧行为（自动建挂靠 SKU，历史管理端逐字兼容）；更新已有绑定时层级以库中为准不可迁移。`BindingVO`/`SpecVO` 新增 `scope` 回显。取绑定收敛为统一解析 `resolve_binding(product_id, sku_id)`（SKU 级优先、商品级兜底，只认启用绑定），建单校验 `validate_order_items` 与同事务预登记 `prepare_logs_in_tx` 入参补 product_id 后共用此解析；`on_order_paid` 不动。同层判重：一 (商品, SKU) 至多一条启用绑定，商品级同理。更新/删除绑定时只同步/停用「仍与绑定镜像一致」的绑定自建 SKU，引用商家自有 SKU 的绑定不再误伤其规格。实时库存拆出按绑定核查 `stock_check_binding`，新增按 binding_id 查库存入口（`stockCheck` 接口合并 sku_ids 与 binding_ids 两个维度）——商品级绑定 sku_id 恒 0 只能按 binding_id 查。
- **前台无规格商品全链打通（改造面 B 接缝）**：表单提交键约定改为 bindingId 优先——`UpstreamFormInput` 新增 `binding_id`，服务端 `form_for` 先按 binding_id 精确匹配、旧客户端回落 sku_id；PC/H5 的规格匹配统一为「SKU 精确命中 ?? 商品级规格」（详情页选中态、结算页命中判定与 PC 同口径），结算页规格表按商品索引、表单值按 bindingId 索引（同单多个商品级绑定不再串话），库存查一律带 bindingIds。订单详情交付区按采购日志（binding_id）出示，不受影响。
- **互斥校验（双发防线，三落点）**：① 绑定保存 `save_binding`：启用保存时先判重、再按有效卡券组（SKU 级 ?? 商品级）校验，组 > 0 即拒绝并给明确中文文案（区分商品层/SKU 层）；停用保存不拦（是解除冲突的路径）。② 商品保存 `update`：按保存后口径预检——商品级组 × 商品级绑定、逐 SKU 有效组 × 有效绑定（SKU 级 ?? 商品级），冲突整单拒绝。③ 发卡运行时兜底：支付钩子与详情兜底分配在分配前先 `resolve_binding`，命中启用绑定的行跳过本地发卡（防历史脏数据）；三处口径一致，不写逐层特例。
- **兼容与边界**：纯商品级卡券组的老商品、纯 SKU 级绑定的老绑定升级后行为不变（回落口径保证）；绑定自建 SKU 的名称/售价/库存同步与删除停用维持原行为（镜像判定）。点名保留的口径接缝：商品级/SKU 级（挂已有 SKU）绑定的售价是规格展示价，订单计价仍走商品/SKU 本身价格（与绑定自建 SKU 时由 SKU 价计价不同），管理端已在添加绑定处文案提示「售价应与商品售价保持一致」；订单定价核心本批不改。

## 2026-12-09 批次 · 后台分销模式页整页对齐标准样式（promoteModeManage）

### 变更

- **差距定性（用户 2026-12-09 反馈「样式不对，没有采用标准的样式」）**：分销模式页 `SalesmanPromoteMode`（`admin-semi/src/pages/SalesmanPromoteAndProducts.tsx`）是整页自绘——根节点是裸 `<div>`、无标准卡片容器，内容直接落在 `.page-content` 上，全站换渐变底（ab217799）后整页透出底色、与白卡页面观感割裂（即用户先问的「背景色是不是不对」）；分节标题用自绘 `.salesman-mode-section-title`；等级表与功能对比表是原生 `<table className="salesman-level-table">` 整表 1px 网格描边；表单行是自绘 `.salesman-form-row`（110px 标签列）；保存按钮裸放在内容末尾；`salesman.css` 与内联样式多处写死色值（#979797/#8a94a6/#969799/#c8c9cc/#f7f8fa 等）。
- **整页收敛到标准样式（我方新增接线，功能/字段/接口零改动）**：根容器换框架标准件——`<Card className="auto-config-card" shadows="hover">` 包整页（与 AutoConfigPage 同款），分节改 `.auto-config-section` + `<h4>` 标准分节头；等级表与功能对比表改 Semi `Table`（列渲染逐项复刻原单元格：等级名输入、升级条件文本+编辑气泡、佣金比例双输入、删除操作，空态文案不变）；三行表单改 `.auto-config-field` + `<label>` + `.auto-config-control` 标准字段行（必填星走 `--semi-color-danger`）；保存按钮收进 `.auto-config-actions` 标准操作行。
- **令牌对齐（salesman.css）**：本页用到的写死次级文字色统一改 `var(--semi-color-text-2)`（mode-tip / mode-extra / radio-desc / muted / tooltip-icon / settle-card desc），模式单选卡圆角 6px→8px 对齐标准卡；等级表改 Semi Table 后单元格内排版改挂无作用域类 `.salesman-condition-text` / `.salesman-rate-item` / `.salesman-rate-label`；对比 FAQ 块写死底 `#f7f8fa` 改类 `.salesman-compare-faq`（`--semi-color-fill-0` + 8px 圆角）；切换模式确认弹窗正文颜色改令牌。
- **保留未换并点名**：模式选择卡 `.salesman-settle-radio-card` 是带 Tooltip 说明与描述文案的功能型二选卡，框架无同构标准件，保留结构、只对齐令牌（描边/圆角/激活底）；升级条件编辑气泡 ConditionEditor 为功能组件，内部排版不动；`.salesman-form-row` 与 `.salesman-level-table` 的 CSS 规则未删——前者仍被同文件商品佣金/分销员两页使用，后者保留防同模块其他页引用，本页已不再使用。

## 2026-12-09 批次 · 后台上游货源页超宽修复（宽表收回容器内横滚）

### 变更

- **超宽根因（源码+CSS 实测）**：`?page=upstreamSourceManage`（`admin-semi/src/pages/UpstreamSources.tsx`）页面级横向滚动三因叠加：① 该页两张自有 Semi 表（货源表、采购日志）未传 `scroll`，按列宽自然展开——列宽合计分别 1120px / 1210px，而侧栏 280px + `.page-content` 两侧内边距 48px 后，1440px 窗口内容区仅约 1112px，两张表光按声明宽度就已溢出；② 页面根容器为 `display:grid`，grid 子项默认 `min-width:auto` 不能收缩到内容最小宽度以下，宽表把整页轨宽顶出内容区；③ Base URL、英文原名、英文错误文本等长字符串无换行渲染，进一步撑大单元格最小宽度。对照标准口径：框架 `ListPage` 会按列宽总和自动计算 `scrollX` 并给表格设 `scroll={{x}}`，溢出只在卡内横滚、不到页面层（本页第一区货源设置走 ListPage 本有此保护，但被整页轨宽顶宽后其内部量宽也随之失效）。
- **修法（只改 UpstreamSources.tsx，功能/字段/接口不动）**：两张自有表按 ListPage 同口径补 `scroll={{ x: 1120 }}`（货源表）/ `scroll={{ x: 1210 }}`（采购日志），溢出收进表格容器内横滚；根 grid 与三个 section 补 `minWidth: 0`，轨宽可收缩回内容区宽度；Base URL 单元格补 `wordBreak: 'break-all'`、商品名称与采购错误单元格补 `wordBreak: 'break-word'`，长字符串在单元格内换行不再撑宽。修后页面层不再出现横向滚动条。

## 2026-12-09 批次 · 后台概述页内容加载提速（趋势去重 + 分区块渲染 + 图表库移出关键路径）

### 变更

- **病根（排查实证）**：概述页慢不在后端——生产 `panel/index` 8 条 SQL 合计约 3.6ms、`statisticalData` 约 2.7ms，接口返回均几百字节；慢在前端串行结构三处：① Dashboard 静态引入 TrendChart，echarts 的 vendor-charts 大包（516KB raw / 175KB gzip）压在页面挂载关键路径上，数据请求必须等它下载解析完才发出；② 整页被一个全局 Spin + `Promise.all([panel/index, order/list])` 锁住，统计卡/待办/快捷入口全部陪等最慢的接口；③ 成交趋势与访问趋势两个 effect 挂载时各请求一次同参数 `statisticalData?days=7`（接口一次返回两组序列，各取一半、重复一遍往返）。本批只改 `admin-semi/src/pages/Dashboard.tsx`，后端接口与 SQL 不动。
- **趋势请求去重（我方新增接线）**：新增按天数共享的 `loadTrend(days)`——同 days 结果缓存 + 在途请求去重，全页同一参数只发一次请求；成交/访问两个 effect 各自订阅自己 days 的结果并分发两图，各自的 loading 与错误互不影响；切换天数（7/15/30）时每个新 days 也只发一次，另一图切到同一 days 时直接命中缓存零请求。
- **拆全局 Spin、分区块渲染（我方新增接线）**：主数据拆为两个独立 effect——统计卡与待处理事项只等 `panel/index`（各自 Spin），最新订单只等 `order/list`（Table 自带 loading），快捷入口与页面壳立即渲染、不再被任何接口罩住；任一区块失败只回退该区块原有的 mock 兜底，不拖累其他区块。顺带清掉从未被赋值的死状态 `trendData`。
- **图表库移出关键路径（我方新增接线）**：TrendChart 改 `React.lazy` 真懒加载 + Suspense，Dashboard 本体先挂载、先发全部数据请求；图表区块以与成图同高（276/260px）的固定高度占位等 chunk 就绪后画图，避免布局抖动。产物形态：Dashboard chunk 不再静态依赖 vendor-charts，echarts 只随 TrendChart 子 chunk 加载。

## 2026-12-09 批次 · 后台一级菜单样式回退（底色配方批的侧栏部分撤销）

### 变更

- **一级菜单恢复改前观感（用户 2026-12-09 反馈）**：上一批「底色与卡片对齐原版配方」里对侧栏/一级菜单的覆盖被整段回退——删除 `admin-semi/src/styles.css` 末尾「底色与卡片」节中的 8 条侧栏相关规则：侧栏纯白背景、侧栏右缘（及横排布局底缘）去硬线改柔影、一级 rail 纯白底、rail-item 悬停底 #f5f8ff、rail 与二级 submenu 选中底 #f3f6fc、submenu 去左边分隔线。删除后侧栏与一级菜单回到该批之前的状态：一级 rail 恢复浅靛底 #eef2ff、rail 与子菜单之间恢复 1px 分隔线、侧栏右缘恢复原分隔形态、选中态恢复原样（一级白底 + 柔影 + 主色字、二级主色浅底）。段头注释已同步注明回退。同批的整页冷蓝灰渐变底、顶栏融入渐变、卡片去描边 + 8px 圆角 + 极柔和阴影全部保留不动。

## 2026-12-09 批次 · 后台底色与卡片对齐原版配方（渐变底 + 白卡柔影）

### 变更

- **整页底色与卡片口径（原版有·我方对齐）**：按原版 Tigshop 演示站概览页逐像素采样配方改 `admin-semi/src/styles.css`——文件末尾新增一段带注释的「底色与卡片」节，全局一处生效：整页底改极淡冷蓝灰渐变（左上 #e6ecfa → 中部 #edf0f7 → 右下 #f0f3fa），顶栏透明融入同一渐变、去掉底边硬线改柔影过渡；内容区背景透明露出渐变。卡片（Semi Card 及框架/设置页主要卡片容器）去实色边框、圆角对齐 8px、分隔改极柔和阴影（0 1px 3px rgba(31,45,80,.03) + 0 12px 32px -12px rgba(31,45,80,.07)）。侧栏统一纯白（原一级 rail 的 #eef2ff 浅靛底收掉）、右缘改柔影无硬线，菜单选中项（一级 rail 与二级 submenu）底色对齐浅紫灰 #f3f6fc（选中文字仍走现行主题主色，不强行改紫）。原版经滚动验证无半透明/backdrop-blur，本批不加毛玻璃。整段以 `body:not([theme-mode='dark'])` 限定仅浅色模式，暗色主题保持原样。

## 2026-12-09 批次 · 后台入口复刻（按原版 tigshop 入口方案对齐；i18n 按用户决定保留异步版）

### 变更

- **条目 1 回退：删除启动屏（原版有·我方对齐）**：`admin-semi/index.html` 删除提速包刚加的 boot 启动壳（顶部进度条 + spinner + 整段内联样式与壳 DOM），body 只留空 `#root`，与原版一样零启动屏——入口路径无任何等待门，不需要遮等待的壳。`styles.css` 的 `.i18n-loading` 同步撤掉顶部进度条（`::before` 与配套 keyframes），收敛为中性 spinner + 文案（见条目 4 的保留差异）。
- **条目 2 回退：撤销 vendor-semi 聚合（原版有·我方对齐）**：`admin-semi/vite.config.ts` 删除提速包新增的 `@douyinfe → vendor-semi` manualChunks 规则。聚合 chunk 作为入口静态依赖被 modulepreload 挂上首屏关键路径，冷开总账（约 1.83MB raw）反而大过拆包前；撤销后 Semi 回归自然切分（壳层共用组件进入口/共享块、页面专属组件进各自页面块），与 2026-11-19 第二轮口径一致。入口回归约 933KB raw 的单包形态属预期，不要再为数字好看做聚合。
- **条目 5：全局配置三层先行（原版有·我方对齐）**：学原版 config store「内置全量默认值 + localStorage persist 同步重水合 + 接口异步合并」——新增 `admin-semi/src/globalSettings.ts`（`DEFAULT_GLOBAL_SETTINGS` 出厂默认对象、`admin_global_settings_v1` 整份配置存档、快照合成与合并回写）；`App.tsx` 的 appearance/mallSettings 首帧状态改由快照同步初始化（此前 appearance 恒出厂默认、mallSettings 恒 null，均等接口回来才变真值），接口结果经 `applyGlobalSettings` 合并回写 localStorage 层，接口失败时保持本地先行值（不再把已重水合外观打回默认）；设置页保存成功原本就走 `applyGlobalSettings`（onSaved），保存闭环由此补齐——新值同时进状态、外观缓存与全局存档。`theme.ts` 的 `saveAppearance` 补存 `adminLightLogo`（此前只存三项、logo 首帧恒空）；`mall.ts` 模块缓存以存档同步播种、`setMallSettings` 同步合并回写全局存档。渲染只依赖默认值与 localStorage 两层，接口永远在渲染后补。
- **条目 4 不执行（用户 2026-12-09 拍板）**：不按原版字面删除 i18n 运行时、不写死 locale——多语言切换功能保留，现异步版（默认中文不堵门、非默认语言只等当前语言一份）即等效实现。与原版「零启动屏」的唯一保留差异：非默认语言首启在语言包就绪前仍有 `.i18n-loading` 中性占位（默认中文环境不出现）。
- **条目 3/6/7/8 核验已一致、未动代码**：main.tsx 纯同步直达 render（列为红线）；未登录第一眼只依赖静态资源 + 登录页 chunk（globalSettings/fontSettings/授权状态请求全部以登录态为前置）；菜单为代码内置 adminMenu.tsx（原版为接口下发，形态不同效果等效）；Semi 组件样式随 chunk 输出、入口无全量 semi.min.css。条目 9 版本管理不复刻（hash 文件名 + immutable 强缓存已等效）。

## 2026-12-09 批次 · 后台切页流畅度第二包（导航提交语义 + 参考数据全局化，按原版机制对齐）

### 变更

- **导航提交语义（原版有·我方对齐）**：学原版 tigshop Vue Router 的机制——路由组件 chunk 未就绪时导航不提交、旧页面原样停留；我方 `admin-semi/src/App.tsx` 原先是点击即切换状态、目标 chunk 没到就整块换成 Suspense 骨架屏闪烁。本次把全部 308 处 `lazy()` 的动态 import 工厂收拢为 `load<组件名>` 加载器，并建 `PAGE_CHUNK_LOADERS` 注册表（324 个页面键，含组合条件页与 configPages 通用配置页；无独立 chunk 的本地组件页不登记、直接提交）；`changePage` 改为先触发目标页 chunk 加载、就绪后再提交切换，等待期旧页面保持显示。兜底：超过 600ms 仍未就绪先提交切换、走既有骨架屏占位；加载失败同样提交、走页面原有加载/错误路径，不把用户卡在旧页；连点多个页面只认最后一次。页面状态与 URL 在 `commitPage` 同一时刻落定（`?page=` 与 admin-navigate 携带参数一并写入，参数不再提前改 URL），admin-navigate 页内跳转同走此路径一并受益。按用户口径不做预取（原版亦无预取机制）。
- **参考数据全局化（原版有·我方对齐）**：学原版 Pinia region/menu store 的做法（会话内只拉一次 + 稳定项 localStorage 持久化、判空才拉），新增 `admin-semi/src/refData.ts` 共享层：参考数据会话内只拉一次、多页共享同一结果，稳定项落 localStorage 跨会话复用，缓存按登录上下文（adminType + shopId，与请求头同源）分键防串数据。本批迁入两个高频页：订单页的物流公司全量列表（`/setting/logisticsCompany/list?size=100`）、商品页的分类/品牌（`/product/product/catAndBrandList`），均标 persist。失效点挂在 `api.ts` 写请求（POST/PUT/DELETE）成功后的路径前缀规则上：`/setting/logisticsCompany/`、`/product/category/`、`/product/brand/` 任一写操作成功即失效对应缓存——覆盖设置页表单保存、框架抽屉新增/编辑/删除、启停开关、批量、移动分类、同步快递数据等全部保存路径（框架 ListPage 的列表读路径已排除，不会误失效）。框架级 globalSettings 本就有 `mall.ts` 的会话缓存 + inflight 去重、AdminLayout 的框架接口只在挂载时拉一次，本批未动。本层只缓存参考数据，订单/商品等列表业务数据不缓存、照旧每次进页重拉；订单页的会员标签组等其余参考数据本批未迁，后续可按同一模式渐进迁入。

## 2026-12-09 批次 · 后台首屏提速包（语言不堵门 + Semi 独立包 + 启动屏换装 + 骨架屏）

### 变更

- **语言不堵门（我方新增机制的策略调整）**：`admin-semi/src/i18n` 原策略是语言资源 chunk 加载完之前整个 App 不渲染（`.i18n-loading` 堵门），且 `activateLocale` 无论当前语言是什么都强制再等默认语言 zh-CN 一份才算 ready。改为：默认中文环境直接渲染 App（全站文案以中文为 key，资源未到时回显 key 本身即正确中文，资源后台加载完成后自动补齐）；非默认语言只等当前语言一份资源，不再等默认包，默认包改为后台按需补齐（仅作回退兜底）。语言切换与已保存偏好（localStorage `app-locale`）的生效路径未动；英文首启取「等当前语言包、不等默认包」，不出现中文闪现。
- **入口瘦身：Semi 独立 vendor 包（构建配置调整）**：`admin-semi/vite.config.ts` 的 manualChunks 新增 `@douyinfe/*` 作用域归组 `vendor-semi`，Semi 全家桶不再压在入口 chunk 里；入口只留启动必需的应用代码，vendor-semi 跨部署版本可命中 immutable 强缓存。
- **启动屏换装（我方新增启动壳的样式重构）**：撤掉 `admin-semi/index.html` 静态启动壳与 i18n 加载屏两段同款的青绿「N」品牌方块，统一换成顶部细进度条（纯 CSS indeterminate 动画、HTML 一到即动、不假装百分比）+ 低调小 spinner，资源就绪即撤，两段衔接不跳变。
- **切页占位换骨架屏 + 清 hash 残留**：App 的 Suspense 兜底由一行裸字「加载中…」改为内容区骨架屏（标题条 + 工具行 + 列表行灰块，纯 CSS）；`changePage` 切页时顺手清掉 URL 里遗留的 hash 残留（旧版页内锚点遗留物，SPA 内无消费者）。菜单预取按用户口径暂缓，本批未做。

## 2026-12-09 批次 · 收银台页按原版口径补回 .container 包裹层（布局整体失效修复）

### 修复

- **PC 收银台 `/order/pay` 布局失效（原版有·移植丢结构）**：原版 tigshop `view/pc/pages/order/pay.vue` 的结构是 CommonPageContainer 渲染 `.container` 包裹层，页内全部布局样式（`.success_txt` 绿色提示行、`.price_box` 金额行 flex 两端对齐、`.pay_type_box` 白卡 + 支付方式 146px 选项卡、`.btn_box` 付款按钮区）都定义在该包裹层作用域下——移植后的样式表 `core-pages.scss` 逐字符保留了这套规则（`.mp-pay .container` 作用域），但 `pc-semi/src/components/PayClient.tsx` 的 JSX 只渲染了 `.mp-pay` 根、漏掉内层 `.container`，导致整套原版布局规则无一命中，页面退化为无样式堆叠。按用户指示参照原版处理：只给 PayClient 根内补回 `<div className="container">` 包裹层（注释已注明出处），类名与结构与原版一致，功能与数据逻辑未动。结算页 `/order/check` 经同口径核对：其 `.container`（flex_csb）包裹层在移植中保留完好、本批左对齐修复已按用户口径处理，不适用本条。

## 2026-12-09 批次 · 支付宝签名待签串修复（当面付二维码不出）+ 结算页对齐与右栏文字布局修复

### 修复

- **支付宝网关请求签名待签串剔除 `sign_type` 导致验签失败（我方新增代码缺陷修复）**：用户配置好支付宝当面付后，PC 支付页创建支付失败、二维码不出。生产实测复现定根因：共享函数 `alipay_sign_content`（`services/payment/channels.rs`）按「异步通知验签」口径剔除 `sign` 与 `sign_type`——通知验签这么做是对的，但网关请求签名时 `sign_type` 必须保留在待签串内，被当面付 `alipay.trade.precreate`、网站支付 `alipay_create`（page/wap/app）、支付宝退款 `alipay_refund` 三处请求签名误用。用生产配置在服务器侧同参复现：剔除版支付宝返回 `40002 / isv.invalid-signature`，保留版返回 `10000` 并下发 `qr_code`（用户配置本身无误，应用与密钥均有效）。修法：新增 `alipay_gateway_sign_content`（只剔 `sign` 与空值、保留 `sign_type`，附单元测试），三处请求签名改用它；`alipay_sign_content` 与通知验签路径一字未动。
- **PC 结算页左右对齐与右栏订单详情文字布局（用户 2026-12-09 口径，原版样式移植缺陷修复）**：按「全页统一一条左对齐线」修 `pc-semi/app/core-pages.scss`（.mp-check 作用域）——左栏各设置区卡片 `.orderConfirmConTop` 横向 padding 15px→0（竖向保留），收货地址等各行起始位置与「订单结算页」标题同在页面容器左缘一线；右栏 `.money_info` 横向 padding 16px→0，订单详情文字同理贴齐其卡片左缘。右栏文字布局另修三处：① 「仍需支付」金额 `.total_fee .price` 的币种符与金额是块级 div 上下堆叠（规则里只有对 flex 才生效的 `align-items`、容器却没开 flex），改为 flex 基线对齐一行显示；② 快递运费明细悬浮层 `.ui-tips` 宽 350px 加负边距，在 368px 卡内必然溢出，改为宽 300px、`right:0` 收回卡内；③ 运费明细行固定高 55px 改 `min-height`，长文字不再被裁。

## 2026-12-09 批次 · 修复后台配置开关保存后回显丢失（AutoConfigPage options 单选值类型归一）（已部署）

### 变更

- **配置开关回显修复（一处通用修，我方新增组件的缺陷修复）**：用户反馈支付宝当面付「是否开启」选开启保存后、刷新页面开关又变回未选状态。排查定根因：保存链本身正常（生产库 `useAlipayF2f` 实存 `'1'`），断点在回填显示——后端 Settings 共享引擎 `load_settings` 把所有字段以字符串返回，前端 `admin-semi/src/pages/AutoConfigPage.tsx` 的 `options` 型单选分支把值原样传给 Semi `RadioGroup`，而选项值是数字 `1`/`0`，Semi Radio 用严格相等（`===`）判定选中，字符串 `"1"` 与数字 `1` 不相等，导致刷新后两个选项都不亮、看起来像没保存（前台收银台读同一配置键、按字符串判启用，当面付实际一直是开着的，属纯后台显示问题）。修法只动这一处：`options` 分支绑定 `RadioGroup` 前先用与该分支 `onChange` 相同的宽松匹配（`String(option.value) === String(value)`）找到命中选项，传其原生类型值；保存路径与落库形态未动，后端返回契约未动。一处修好全部走同一 Settings 引擎的 `options` 型开关：支付宝当面付、易支付（含 3 个子开关）、码支付（含 3 个子开关）、Apple Pay、汇付、拉卡拉、易宝。

## 2026-12-09 批次 · 支付设置页恢复页签结构、取消「其他支付」分组（已部署）

### 变更

- **支付设置页口径修正：恢复页签、12 个支付通道全部一级页签（用户 2026-12-09 澄清口径，我方新增页面的结构调整）**：上一批次将 `admin-semi/src/pages/PaymentSettings.tsx` 改为全部通道同页平铺展开，用户真机反馈后澄清真实口径——页签式逐通道设置（点页签切换到该通道设置区，如微信支付单独一个页签）即为期望形态，「所有的支付全部都展开」指的是不要再有「其他支付」分组。本次改回：恢复 Semi Tabs 页签结构，一级页签共 12 个并列——基础设置、微信支付、支付宝、线下支付、Apple Pay、PayPal、汇付天下、拉卡拉支付、易宝支付、易支付、码支付、支付宝当面付；原「其他支付」页签及其内部 RadioGroup 二次切换彻底删除，原塞在其中的 7 个通道全部提升为一级页签；上一批次加的页首锚点胶囊导航一并撤除。页签数量放不下时走 Semi Tabs 自带的溢出滚动形态，不再折叠回分组。每个通道仍是各自独立的 AutoConfigPage（getApi / saveApi、全部字段、校验规则、敏感字段掩码回写、独立保存按钮均不变），基础设置区内「支付顺序」paymentOrder 原样保留。一个通道、一个字段未删，未动后端与接口。

## 2026-12-09 批次 · 支付设置页全部通道平铺展开（已部署）

### 变更

- **支付设置页去掉页签切换、全部支付通道同页平铺展开（我方新增页面的结构调整，原版为页签式设置页）**：`admin-semi/src/pages/PaymentSettings.tsx` 原结构是顶部页签（基础设置 / 微信支付 / 支付宝 / 线下支付 / Apple Pay / 其他支付），且「其他支付」内再用按钮组二次切换（PayPal / 汇付天下 / 拉卡拉支付 / 易宝支付 / 易支付 / 码支付 / 支付宝当面付），一次只能看到一个通道的设置。按用户口径改为：页首放一排通道锚点导航（点击仅滚动定位、不切换显隐），其下 12 个设置区按原页签顺序全部平铺展开——基础设置（内含「支付顺序」paymentOrder 拖拽排序区，随基础设置区原样保留）、微信支付、支付宝、线下支付、Apple Pay、PayPal、汇付天下、拉卡拉支付、易宝支付、易支付、码支付、支付宝当面付；每区带通道标题作分隔，每个通道仍是各自独立的 AutoConfigPage（getApi / saveApi、全部字段、校验规则、敏感字段掩码回写、独立保存按钮均不变）。一个通道、一个字段未删，未动后端与接口。

## 2026-12-09 批次 · 弹窗全局垂直居中 + 授权弹窗高度修复（已部署）

### 修复

- **全站弹窗垂直居中（用户 2026-12-09 口径：所有弹窗上下垂直居中）**：Semi Modal 默认 `margin:80px auto` 靠上显示，现于 `styles.css` 一处全局覆盖——复刻 Semi 自带 centered 模式的实现（`.semi-modal-wrap` 改 flex + `.semi-modal` 改 `margin:auto`），全站 Modal（含确认框）一律垂直居中，不逐个弹窗改 prop；wrap 保留 `overflow:auto` 且 `align-items:flex-start`，高于视口的弹窗边距自动收缩、内容可滚动不裁顶部。SideSheet 抽屉不在此列，全屏弹窗居中无害。
- **授权信息弹窗高度不对、底部实例标识显示不全修复（用户 2026-12-09 真机反馈）**：弹窗加 `licensed-modal-shell` 类——内容整体限高 `calc(100vh - 48px)`、超出时正文区内部滚动，配合垂直居中后底部不再被视口/容器裁掉；实例标识代码块补齐 `overflow-wrap:anywhere` + `white-space:normal` 并对内层 Semi Typography 文本同样强制换行，UUID 完整显示；状态头摘要与明细行值同步允许长字符串换行（长到期时间等不再挤压溢出）。字段与判定口径不变。

## 2026-12-09 批次 · 授权信息弹窗样式现代化（已部署）

### 变更

- **顶栏「授权信息」弹窗重设计（我方新增组件的样式重构，原版无此弹窗）**：`LicensedBadge` 弹窗由朴素的左右分栏键值行改为现代三段式——顶部状态头（实色盾牌图标块 + 授权状态大字标题 + 摘要行；已授权时右侧突出显示剩余天数、已过期时挂红色「已过期」徽标，未授权/待确认的提示文案并入状态头摘要行）、中部圆角描边明细卡（授权状态带状态圆点、行间发丝分隔线、企业版子域名额度带用量进度条）、底部实例标识独立代码块（等宽字体 + Semi 自带一键复制）。字段、显示条件与授权判定口径与改前完全一致，未动接口与数据。`styles.css` 同步收敛：新样式统一走 `--semi-color-*` 主题令牌（深浅色自适应），并删掉历史重复的两处 `.licensed-info` 旧定义。

## 2026-12-09 批次 · Shop Bot 上游货源对接（一期，未部署）

### 新增

- **上游货源对接（我方新增，用户 2026-12-09 定案，方案 `~/workspace/goals/downstream-product-sharing-api/files/shop-bot货源对接方案.md`）**：三层模型——后台「商品 → 商品对接 → 上游货源」填 Base URL + API Key 拉上游（Shop Bot 协议）全部产品成货源表（无货照拉、三态 有货/无货/失效、不自动上架不自动定价，Key 经 AI vault AES-256-GCM 加密存、只回掩码）；自有商品（虚拟 type=2 / 卡密 type=3）编辑页新增「虚拟货源规格」区，一个商品绑 1..N 个货源、货源即规格选项落现有 SKU，每规格售价商家手动定、成本（USDT/VND 双列）仅参考。履约 A 即时库存型：支付成功统一钩子（run_post_payment_hooks 钩子 9）后触发 `POST /api/buy`（currency=usdt，幂等键=本地订单+条件抢占状态机），items 加密落订单交付、整单自动发货；结果未知先按 /api/orders 对账、找不到转人工，绝不盲目重买。履约 B 填单服务型：绑定存 form_schema/submit_template/result_mapping 三段可配置 JSON + Buff 预设，下单填表本地校验、付款后组单（模板拼行成 orders_text）→ buff/check 验单（fundable=false 挂起）→ buff/order 存 batch_id → 调度器轮询 buff/status 逐行回写（done 完成 / failed 失败 / needs_check 人工、绝不重复提交）。履约 B 链接模式（方案 3.4）：支付完成生成专属履约链接（token 只存 SHA-256 摘要+密文、可配有效期、后台可重置/作废），结算可留空稍后填，链接页=可配置表单+额度账（总额/已用/剩余/进度，提交扣额度、失败退回，剩余 0 关表单）+工作台时间线逐笔回写。库存三级同步：调度器按货源间隔定时全量同步 + 下单前实时查 /api/products + buy 409 兜底回写售罄。双语：名称/说明/结果/报错原文+机翻中文双列（走系统现有 `machine_translate`，无凭据降级原文），译文可人工修订且同步不覆盖人工版，数据串不译。数据表 6 张（upstream_source / upstream_product / product_source_binding / upstream_order_log / upstream_fulfillment_link / upstream_fulfillment_submission），迁移 `rust/deploy/pg/2026-12-09_upstream_source.sql`。前台 PC/H5：商品详情货源规格（库存精确数字）、结算 buff 表单与实时库存拦截、订单详情交付区、履约链接页（PC `/fulfill/[token]`、H5 同名页）。

## 0.0.2 续 · 2026-12-09 批次（新增三个支付通道：易支付 / 码支付 / 支付宝当面付，未部署）

### 新增

- **三个新支付通道（我方新增，原版 Tigshop 无此三通道；平台级配置，与既有通道同口径）**：后台「设置 → 支付设置」新增三个页签，收银台（PC/H5）同步可选，支付成功一律走既有统一链 `mark_paid_by_pay_sn` + `settle_order_by_pay_sn` 置已付，`checkStatus` 轮询带渠道查单兜底。
  - **易支付（彩虹易支付 V1 协议）**：配置 `useEpay` + 子开关 `useEpayAlipay/useEpayWechat/useEpayQq`（子方式码 `epayAlipay/epayWechat/epayQq`）、`epayGatewayUrl`（填到域名）/`epayPid`/`epayKey`（掩码）。下单 `POST {gateway}/mapi.php`（网络/响应异常自动回退 `submit.php` 跳转），回调 `GET/POST /api/order/pay/notify/epay`（MD5 验签 + `TRADE_SUCCESS` + 金额核对，回 `success`），查单/退款走 `{gateway}/api.php?act=order|refund`（退款不支持的网关报错提示人工退款）。设置接口 `epaySettings`/`saveEpay`。
  - **码支付（CodePay `creat_order` 协议）**：配置 `useCodepay` + 子开关（子方式码 `codepayAlipay/codepayWechat/codepayQq`，协议 `type` 数字 1=支付宝/2=QQ钱包/3=微信）、`codepayGatewayUrl`/`codepayId`/`codepayKey`（掩码）/`codepayQueryUrl`（选填查单模板，含 `{pay_id}` 占位）。下单生成带签名 `creat_order` URL，回调 `/api/order/pay/notify/codepay`（MD5 验签 + `pay_no` + 金额核对）。**官方协议无退款接口，退款一律人工**（系统内发起退款返回人工处理提示）。注意：市面另有易支付兼容协议的同名「码支付」变体，与本通道不通用。设置接口 `codepaySettings`/`saveCodepay`。
  - **支付宝当面付（官方扫码支付）**：独立于网站支付的另一套配置 `useAlipayF2f` + `alipayF2fAppid`/`alipayF2fPrivateKey`（掩码）/`alipayF2fPublicKey`/`alipayF2fSellerId`（选填），方式码 `alipayF2f`。下单 `alipay.trade.precreate` 出二维码，回调走通用通知入口 `payType=alipayF2f`（RSA2 验签 + app_id/seller_id/out_trade_no/total_amount 四项核对），查单 `alipay.trade.query`、退款 `alipay.trade.refund`。面向只能开通当面付的个人/小商家（个人签约需经营场所照片与本人同名营业执照；资料不全单笔 ≤2000 元、单日 ≤20000 元，费率 0.6%）。设置接口 `alipayF2fSettings`/`saveAlipayF2f`。
  - 前端：PC 新增 `/order/epay`、`/order/codepay`、`/order/alipayf2f` 三个渠道页（复用统一收银台组件），支付方式列表与排序（`paymentOrder` 父级跟随）同步支持；H5 支付页对三通道走「打开网关收银台链接 + 轮询查单」分支，方式名/图标按子方式映射（微信/支付宝/QQ钱包/当面付）。

## 0.0.2 续 · 2026-11-22 批次（迁移 001/002 改写为 PostgreSQL 语法补正，未部署——补跑与补登记按报告执行计划由部署线另行实施）

### 修复

- **迁移 001/002 改写为 PostgreSQL 语法并幂等化（用户 2026-11-22 裁决方案 1：PG 改写、正式补跑/补登记、序列做完整）**：`rust/migrations/001_core_tables.sql`（核心表）与 `002_pos_tables.sql`（POS 表）原为移植早期遗留的 MySQL 语法，从未在生产 PostgreSQL 执行、未登记 `sys_schema_migration`（现登记 003–046 共 44 行），热更新清单若将 002 列为待执行会跑挂并堵住带迁移的更新任务。本次逐语句改写为 PG 语法且全语句幂等可重跑：CREATE TABLE/INDEX 全部 IF NOT EXISTS、002 两条 ALTER 改为 ADD COLUMN IF NOT EXISTS 并加表级 IF EXISTS 守卫；类型映射 INT→INT、BIGINT→BIGINT、TINYINT→SMALLINT（001）/INT（002，对齐生产既有列 integer 口径）、DECIMAL→NUMERIC、AUTO_INCREMENT→GENERATED BY DEFAULT AS IDENTITY，列/表 COMMENT 转文件内注释，ENGINE/反引号删除。2026-11-22 生产只读探针逐表对账：002 的三张表与两条 ALTER 目标列在生产均已存在且为文件意图的超集（移植期实体口径建出、后续迁移再加列），改写稿在生产补跑时全程 no-op，索引名已对齐生产既有命名以免产生同列重复索引；**发现项：001 的 admin_login_log 与 paylog_rust 两表在生产实际不存在、全仓代码零引用（生产支付流水在 paylog 表），补跑将真实新建两张空表、无数据影响**——与「目标表已等价建出」的旧认知不符，以探针实测为准。发版侧注意：两文件 sha256 已变（001 `b6ff2492…`、002 `54fbfc28…`），补登记必须登记新 sha——migrate-runner 对「已登记但 sha 与清单不一致」是中止 job 而非跳过，登记口径与克隆双测、生产执行步骤见报告 ~/workspace/push-queue/migration-001-002-pg/REPORT.md。验收：本包入 main 后先在克隆环境双测（全量 schema 库跑两遍、第二遍全程 no-op；空库从零建表对账），再由部署线按报告计划在生产补跑 + 补登记（登记后总数 46、pendingMigrations 复核为空）。

