# 批1：脚手架 + 全局层 + 共享件 — 完成记录

工程根即本目录（独立 Vue uniapp，不进 NexTrade 仓）。未本地构建、未推送、未部署。

## 工程骨架
- `package.json`（Vue 3.4.21 / Pinia 2.2.0 / uview-plus ^3.6.4 / vue-i18n 9.14.5 / crypto-js / dayjs，新增 marked、html5-qrcode 供批4/6）、`vite.config.ts`、`index.html`（照抄原产物）、`tsconfig.json`、`src/manifest.json`（借本地 v6，h5 router base 改 `/seller`，appid `__UNI__EA5711D`、版本 1.0.0/100、requiredPrivateInfos=[chooseLocation, chooseAddress] 与原 `__uniConfig` 一致）、`src/uni.scss`、`src/env.d.ts`、`src/shime-uni.d.ts`。
- `src/pages.json`：38 路由（入口 login/index，顺序/标题/softinputMode 照盘点与原 meta）、globalStyle custom 导航、原生 tabBar 五项（color #999 / selectedColor #007aff / 白底）、easycom（u-/up-/tig-/format-price/loading-box/empty-box/mobile-toggle 照原产物）。
- 38 个页面占位文件（批2-7 逐页还原，文件头注明所属批次）。

## 全局层
- 请求 `src/utils/request.ts`：base=`location.origin`，prefix 缺省 `/adminapi/`；头 `Authorization: Bearer {seller_token|null}`（调用方 header 可覆盖）+ `X-Client-Type`（/im 前缀固定 admin）/`X-ADMIN-TYPE`/`X-Shop-Id`/`X-Locale-Code: ""`/`Secret`（AES-ECB/Pkcs7 秒戳，密钥照抄主包，`src/utils/crypto.ts`）；GET 参数过滤 null/空串/空对象/空数组；code 0 resolve data、401 且未 noSkipLogin 清登录态跳登录（微信 OAuth 条件走 wechatLogin 弹窗）、其余 reject 响应体；cancelPrevious+requestKey abort 转 `{code:-1,message:"请求已取消"}`。
- 上传 `src/utils/upload.ts`：3 端点手拼 origin+/adminapi/ 与头（galleryPic/uploadImg 带 galleryId、galleryVideoInfo/uploadVideo、user/user/uploadImg 仅 Authorization+Secret），字段名 file。
- store（`src/store/`）：user / config / authority / workbench / shopSetting / i18n / tabbar / theme / appManage / currency，字段、存储键（seller_* 17 组 + 旧键迁移 `src/utils/storage.ts`）、动作均照主包转写。
- 守卫 `src/utils/permission.ts`：4 页白名单、启动身份门（无 token 跳登录、有 token 无 seller_identity_ready 且无 seller_shopId 强制 selectShop）、10 页 authoritySn 权限门（任一命中放行，否则 toast「无权限」）、四种导航拦截器 + seo-json-ld 清理；`src/App.vue` onLaunch 流程（hideTabBar/navHeight/XClientType/身份门/ready 时 getAdminBaseData+fetchAuthority/非移动端跳 pcMobile，iframe 与 pages/im 除外）；全局 mixin 同步 currRoute + hideTabBar。
- 语言：内置 zh/en 各 1 键（你好），vue-i18n legacy=false、fallback zh、missing 返回 key；远程下发 getLocales/getDefaultLocale/getLocaleTranslations，缓存 localeLang/langCode，同步 uni locale（zh 额外 zh-Hans）。
- 主题：`--general:#3D5EFE`，applyPrimaryColor 派生 --main-bg/--vice-bg/--tag-bg/--tag-text/--price/--icon/--primary-light/--primary-dark/--ump-* 等整套（系数照主包），预设色 blue/red/green/orange/purple，缓存 themeStyle；全局 CSS `src/static/css/style.css` 照抄原产物 App 段（rem 按 1rem=32rpx 换算）。
- iconfont：本地三套字体（iconfont-h5 字体文件对齐原产物 font_4483982_5zy60smfcoq）+ seller 独有 12 图标补齐（icon-gouwudai/maijiaxiu/shequ-copy/a-maijiaxiu/fasong/fuzhi1/photograph/zhongcao/erweima1/byg_gouwuche/dingwei1/shoucang4，码点从原全局 CSS 读出；盘点约 13，实测差集 12）。
- tabBar 图标：8 个内嵌 PNG 抽到 `src/static/tabbar/`；商品/营销未激活图原产物为外链文件 `ico_3-BLq69X8y.png`/`ico_5-mW536deS.png`，demo 包内缺失，路径照抄待补文件。

## 共享组件 19 个（+ 原产物内嵌件）
19 件：tig-button、tig-layout、tig-button2、tig-confirm、empty-box、format-price、tig-image、loading-box、tig-input、ProductTypePicker、SelectProductPopup、tig-radio、tig-select-product、ShopSwitchDrawer、OrderCard、orderActions（OrderAddMarkPopup/OrderCancelPopup + buildOrderActions）、emojiHtml（141 表情表在 `src/utils/emoji.ts`）、promptTone、admin_logo（`src/utils/logo.ts` + 两张 PNG）。
内嵌件一并还原：tig-popup、tig-navbar、tig-tabbar、tig-checkbox、tig-wechart-login、ShopHeaderBar、SkuFields（specBridge 内）、mobile-toggle、navbar 壳（见未定项）。
样式：各组件 scoped CSS 由原产物配对 CSS 机械换算（去 data-v、rem×32=rpx），数值不自创；tig-confirm 警告图标 base64 抽为 `static/images/confirm-warning.png`。

## API/工具模块 15 个（+ 主包/页面内联归档）
specBridge、imKefu、imSocket（ws-ticket 建连、指数退避上限 5 次/16s、AI 接口）、useList、servant、coupon（couponTypes）、order、product、aftersales、shippingTpl、im、productVendor、baseLogistics、escapeHtml、freightBridge；另 `src/api/main.ts`（主包接口）、`src/api/page.ts`（页面 chunk 内联接口按域归档）、`src/utils/websocket.ts`（promptTone 内嵌 WS 类）、`src/utils/menu.ts`（工作台菜单/快捷键）、`src/utils/index.ts`（staticResource cdn 前缀、imageUrl、跳转/SSO/店铺主页、链接字典）。

## 静态验收（脚本核对，未构建）
- 路由 38 / tabBar 5 / 页面文件齐全；端点与盘点清单对账：123 端点 + 3 上传全部有定义，缺失 0（动态段 order/product {action}、query 拼接照原样）。
- `@/` import 全部可解析；vue/css 括号平衡；无 `<redacted>` 残留。
- 守卫白名单 4 页、权限门 10 页与盘点逐项一致；主题派生系数、请求头顺序、存储键与主包转写一致。

## 未定小项处置
- coupon 图标静态前缀：couponTypes 的 icon 仍为相对文件名（coupon-*.png）照抄，运行时拼接前缀待批5 对照 coupon/list 页 chunk 定性。
- mobile-toggle：**实存**——定义在 order/info chunk 内（手机号脱敏，easycom 声明共享），已还原为 `src/components/mobile-toggle/`（脱敏规则照抄）。
- index.DujdqpvW.js 小件：**定性为导航栏壳**（__name "index"，height/fixed/background/placeholder/needStatusBar + 状态栏/胶囊占位，order/product/marketing/message 共用），还原为 `src/components/navbar/index.vue`。
- 新增发现：ShopHeaderBar 扫码图标条件原产物为恒假函数（RE=()=>false），永不显示，照抄；orderActions「完成配送」因运算符优先级仅 shippingTypeId===3 时出现（自提短路），照抄。
