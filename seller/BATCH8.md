# 批8：全量对照验收 — 完成记录

完成日期：2026-12-13。范围：批1-7 成果与正本编译产物（`~/workspace/tigshop-seller-demo/seller`，137 文件）全量静态对账。**未本地构建（纪律）、未推送、未部署。** 方法：脚本解析原主包 `__uniRoutes`/`__uniConfig`、全部 75 JS + 59 CSS chunk 与新工程 `src/`（183 文件、1,300,606 B；117 Vue + 49 TS + 静态/配置），逐项对账；各批已做的逐 scope CSS 多重集/类名/文案对账结论一并汇总复核。

**总 verdict：静态对账全部闭环，无缺页、无缺端点、无未解析 import、无占位/stub/redacted 残留。** 唯一总量差额已定位到原产物死 CSS（见 §3），非功能缺失。剩余风险全部在「构建实证 + 真机」一侧（§7 清单），静态手段无法再推进。

## 1. 路由 / 页数对账（38/38）

- 原 `__uniRoutes` 38 条与 `src/pages.json` 38 条**顺序、path 逐条一致**（入口 `/` alias `/pages/login/index`，isEntry/isQuit/softinputMode adjustPan；verify/manual adjustResize）；原 38 个 `pages-*.js` chunk 与 38 路由一一对应，新工程 38 个页面文件齐全、缺失 0。
- meta 标题 7 页（订单详情/售后详情/订单发货/订单核销/我要核销×2/搜索）与 pages.json `navigationBarTitleText` 逐条一致；其余页自绘/动态标题同原产物。
- tabBar 原生层五项 pagePath 顺序（index/order/product/message/marketing）与 pages.json 一致，color #999 / selectedColor #007aff / backgroundColor #ffffff / borderStyle black 一致（原 position/height 50px/fontSize 10px/iconWidth 24px/spacing/blurEffect 为 uni 生成默认值，pages.json 未写、构建时生成）；自绘 tig-tabbar 五项文案/链接在 `store/tabbar.ts`，hideTabBar 隐藏原生层同原产物。
- 守卫：白名单 4 页（login/selectShop/404/webviewPage）、身份门、10 页 authoritySn 权限门在 `utils/permission.ts` 与盘点逐项一致（批1 已核，本批复核 whiteList 与权限表存在且口径未漂移）。
- 死链照抄保留：tig-layout 内 `/pages/login/mallAgreement`、`/pages/user/bindMobilePhone/index` 及 `utils/index.ts` 链接字典的消费者端页面映射（productCate/seckill/cart/member 等）在新工程中同样存在、同样无对应路由，与原产物一致，不作缺陷计。

## 2. 接口对账（123 端点 + 3 上传 + 1 WS，全部命中）

以盘点 `inventory-routes-api.md` 123 端点（GET 77 / POST 46；`/adminapi/` 109、`/im/` 14）为基准，解析新工程全部 `url:` 定义处（方法+prefix+路径三元组）：

- 定义处 **129 处**，与盘点「接口定义 129 处 / 去重 123」完全吻合；去重后 123 端点**缺失 0、多余 0**，方法与 prefix 逐条一致（动态段 `order/order/{action}`、`product/product/{action}`、query 拼接 `setDefault?id=`/`remindDeliver?id=`/`writeOff?pickupSn=`/i18n 两条/shop detail 均照原样）。
- 重复定义 6 组与原产物同构：product detail（product/specBridge 两处）、conversation 四条（im/servant 两处，后者 noSkipLogin）、getAdminBase 两处（api/main + store/config）；order detail 原两导出在新工程为 `getOrderDetail` + 别名 `getOrderDetail2`。
- 域分布与盘点一致：setting 21、order 16、product 16、conversation 11、user 9、promotion 8、common 7、im 5、msg 5、merchant 4、panel 4、o2o 3、servant 3、authority 2、login 2、search 2、appVersion/finance/home/shop/vendor 各 1。
- 上传 3 端点齐全：`setting/galleryPic/uploadImg`（带 `?galleryId=` 条件拼接，含 galleryId=0）、`setting/galleryVideoInfo/uploadVideo`、`user/user/uploadImg`（仅 Authorization+Secret 头），封装在 `utils/upload.ts`，字段名 file；message/chat 与 im/index 两处手拼上传与原产物一致。
- WebSocket 1 条齐全：`POST im/auth/ws-ticket` 取票 → `ws(s)://origin/ws?ticket=&platform=`（`api/imSocket.ts`，指数退避上限 5 次/16s）；旧 IM 系直连 `ws?token=&platform=` 在 im/index 照抄。实连待真机（§7）。
- 请求封装头（Bearer/X-Client-Type/X-ADMIN-TYPE/X-Shop-Id/X-Locale-Code 恒空/Secret 秒戳 AES）、base=`location.origin`、401/noSkipLogin、cancelPrevious 均批1 已对主包转写，本批抽查未漂移。

## 3. CSS 声明总量对账（差额 88 已定位为原死 CSS）

统一口径复算（声明 = 规则块内 `prop:value`，含末条无分号、去 data URI）：

| 范围 | 原产物 | 新工程 | 差 |
|---|---:|---:|---:|
| 全部 CSS | 59 文件 / 14,978 条 | pages+components+static 9,114 条 | —（全局两份由框架/uView 生成，见下） |
| 全局 `index-DFb3DEwl.css`（uView 全量+iconfont+App 全局） | 5,122 条 / 193,291 B | 由 uview-plus + `static/font/iconfont.css`（301 条）+ `static/css/style.css`（143 条）构建生成 | 构建实证 |
| `uni.41c14b63.css`（uni 官方组件样式） | 1,098 条 / 35,907 B | uni 框架构建生成 | 构建实证 |
| 页+共享组件 scoped CSS | **8,758 条 / 243,650 B** | **8,670 条**（pages 7,603 + components 1,067） | **−88** |

−88 全量定位：原 `tig-layout-BlmZfoRq.css` 7 个 scope 共 230 条，新工程拆分件合计 142 条（tig-layout 7 + tig-navbar 36 + tig-tabbar 57 + tig-wechart-login 39 + tig-checkbox 3；tabbar 比原 scope 多 3 为 @keyframes 计数口径）。差额恰为两个 scope：**hot-update（75 条，App 热更新弹窗）+ app-permission（13 条，App 权限弹窗）**。全原产物 75 个 JS 中 `hot-update`/`app-permission`/其类名**零引用**——系 App 端条件编译残留的死 CSS，H5 无对应 UI；新工程 `store/appManage.ts` 保留了状态与 `appVersion/getAppUpdate` 调用（无调用方，与原 H5 形态一致），但未还原这两个弹窗组件。若将来出 App 包需补，H5 不受影响（列入 §7 待裁定）。

逐批复算（新工程页组声明 vs 各批报告宣称）：

| 批 | 页组 | 复算 | 批报告 | 说明 |
|---|---|---:|---:|---|
| 2 | login/index/allFunctions/user/404/webview（7 页） | 799 | 799 | 一致 |
| 3 | product/search（5 页） | 2,440 | 2,440 | 一致 |
| 4 | order（7 页） | 1,673 | 1,673 | 一致 |
| 5 | marketing/coupon/shippingTemplate/address（8 页） | 861 | 864 | −3 计数口径 |
| 6 | message/im（10 页） | 1,698 | 1,737 | −39 计数口径 |
| 7 | dataCenter + tig-chart | 166 | 168 | −2 计数口径 |

批5/6/7 差额 44 条为各批脚本计数口径（疑含内联 CSS 变量/关键帧选择器），非缺失：证据是原产物对应 CSS 文件同口径复算亦为 861/1,698/166，与新工程逐批相等。各批逐 scope 多重集对账（缺失 0、多余 0）结论维持。

## 4. 共享组件 / API / 工具清单完整性

- 原非 pages JS 37 个 = 主包 + 扫码库 + 35 业务共享 chunk。新工程对应物齐全：
  - 共享组件 19 件（盘点 §2.2）全部有文件：tig-button/button2/layout/confirm/image/input/radio/select-product、empty-box、format-price、loading-box、ProductTypePicker、SelectProductPopup、ShopSwitchDrawer、OrderCard、orderActions（拆 OrderAddMarkPopup/OrderCancelPopup + `utils/orderActions.ts`）、emojiHtml、promptTone、admin_logo（`utils/logo.ts` + 两张 PNG）。
  - 内嵌件一并齐全：tig-popup/navbar/tabbar/checkbox/wechart-login/chart、ShopHeaderBar、SkuFields（specBridge 内）、mobile-toggle（实存，已定性）、navbar 壳（`index.DujdqpvW.js` 已定性）、H5Scanner（扫码 chunk 尾部组件）。
  - API/工具 15 模块（盘点 §2.3）全部有文件：specBridge/imKefu/imSocket/useList/servant/coupon/order/product/aftersales/shippingTpl/im/productVendor/baseLogistics/escapeHtml/freightBridge；另 api/main（主包接口）、api/page（页内联接口归档）、utils/request/upload/crypto/storage/permission/menu/websocket/emoji/seo/mixin/index、hooks/useScrollTop、store 十件（user/config/authority/workbench/shopSetting/i18n/tabbar/theme/appManage/currency）。
- 未被 import 的文件仅两类：18 个 easycom 组件（经 pages.json easycom 解析，非 import，正常）+ `store/appManage.ts`（死 store，与原 H5 一致，见 §3）。
- 依赖：vue 3.4.21 / pinia 2.2.0 与原产物版本一致；uview-plus ^3.6.4、vue-i18n 9.14.5、dayjs、crypto-js、html5-qrcode ^2.3.8、@qiun/ucharts 2.5.0-20230101（与原内嵌版本字符串一致）。**marked ^12 已声明但 src 内零 import**（原主包含 marked，新工程无使用点）——构建时会被 tree-shaking 掉或留空依赖，待构建时决定删/留（§7）。**无 lockfile**（package-lock/pnpm-lock/yarn.lock 均无），首次构建即生成，版本漂移风险在 uview-plus/dayjs 等 ^ 范围内（§7）。
- iconfont：`static/font/iconfont.css` 三套字体 + seller 独有 12 图标补齐，App.vue 已 @import；模板用到的 icon 类除原产物同样缺失的 icon-rili/icon-tianjiatupian/icon-wenben（原全局 CSS 亦无定义，照抄）外均有定义。

## 5. import 图 / easycom / 配置对照

- **import 图全解析**：613 处 import（@/ 相对/裸包），未解析 **0**；裸包 9 个（vue 119、@dcloudio/uni-app 39、pinia 13、vue-i18n 4、crypto-js 4、uview-plus 2、dayjs/html5-qrcode/@qiun/ucharts 各 1）全部在 package.json 依赖内。
- **easycom**：pages.json 8 条规则与原 `__uniConfig.easycom` **逐字一致**（u--/up-/u- → uview-plus，tig-(.*) → @/components/tig，format-price/loading-box/empty-box/mobile-toggle），autoscan true 一致。模板标签核对：tig-* 用到 14 个、文件全部存在；u-/up- 用到 17 个（u-badge/datetime-picker/empty/icon/switch、up-action-sheet/button/checkbox/code/empty/icon/input/loading-icon/number-box/popup/transition/upload）均落 uview-plus 映射；PascalCase 子组件 59 个全部有本地 import；kebab 标签无未覆盖者（scroll-view/rich-text/page-meta 为 uni 内置）。
- **pages.json vs __uniConfig**：globalStyle（backgroundTextStyle dark、navigationBar #fff/custom/空标题、bounce none）一致，原 titleColor #000000 由 navigationBarTextStyle black 等价承载；condition（current 0、login/index）一致。
- **manifest.json vs __uniConfig**：appid `__UNI__EA5711D`、name tigshop、versionName 1.0.0/versionCode 100、h5 router history + base `/seller`、title Tigshop、requiredPrivateInfos [chooseLocation, chooseAddress]、amap key 与原硬编码一致。差异/借用项：manifest 借本地 v6 脚手架，含原 seller 未必有的 mp-weixin/mp-xhs appid、app-plus 权限表等（H5 构建不生效，出小程序/App 包前须核）；原 networkTimeout 四项 60000、darkmode false、fallbackLocale en 为 uni 生成/默认项，manifest 未显式写（locale: auto），构建产物生成值待出包核对；uni 工具链版本 package.json 为 3.0.0-5020620260917001，与原 compilerVersion 5.26 非同一代，构建产物形态（chunk 切分/rem 换算）可能有别，属出包实证项。
- index.html 与原产物 head 一致（title/meta/og/viewport 脚本），仅差构建注入的 assets 链接。

## 6. 占位 / stub / redacted 残留清零核查

全 src 扫描：`page-stub` 0、`<redacted>` 0、TODO/FIXME/XXX/HACK/mock/lorem/待实现/未实现/stub 均 0；`console.log` 1 处为 websocket Logger 照抄；debugger/@ts-ignore/@ts-nocheck/eslint-disable 均 0。唯一「占位」字样为 user/index.vue 注释（原产物本身即占位页，照抄）。括号平衡全文件通过；style scoped 113 处 + App.vue 全局 scss 1 处。最小 Vue 文件均为真实小组件（promptTone 538 B、empty-box 739 B 等），无空壳页。38 页占位清零维持批7 结论。

## 7. 遗留项汇总清单（标注验证方式）

### A. 须出包构建实证（本地构建纪律禁止，待用户令出包后在 GitHub/出包环境验）

1. Vue 编译全量：defineModel（login）、page-meta、useCssVars/v-bind CSS、:deep 22 处、canvas（tig-chart）等语法面（批2-7 累积）。
2. easycom 实际解析：tig-* 14 件（含 tig-chart）、u-/up- 17 件、format-price/empty-box/loading-box/mobile-toggle；uView 契约（up-code/up-transition/up-upload/up-number-box/u-datetime-picker/u-switch/u-badge 等 props/事件/expose）。
3. `@qiun/ucharts` 默认导出形态与 canvas 实绘；若不符备选 vendored 原 chunk 内嵌段（批7）。
4. html5-qrcode 打包体积/分包（原扫码 chunk 336KB，仅 verify 两页引用）与摄像头权限流程。
5. 全局 CSS 生成对账：uView 全量样式 + iconfont + style.css 与原 `index-DFb3DEwl.css`（5,122 条）/uni.css（1,098 条）的等价性；rem 换算（rpx÷32）与原产物一致性。
6. 构建产物页数/路由对账：38 页 chunk、tabBar、base /seller、assets 目录与原 137 文件形态对照；uni 工具链代差（50206… vs compilerVersion 5.26）的影响。
7. 无 lockfile 首次安装的版本落点（uview-plus ^3.6.4 等）；marked 未用依赖删/留。
8. manifest 生成值核对：networkTimeout/darkmode/fallbackLocale 等 __uniConfig 字段与原产物逐项比。

### B. 须真机/真环境验证（出包后）

9. 逐页渲染截图对照（38 页，含图表 canvas、扫码页、客服消息流）——批3-7 均未做。
10. WebSocket 实连：message 系 ws-ticket 建连/重连/提示音、im 系 token 直连；AI 帮回/摘要接口实调。
11. 登录全链：demo 预填、滑块验证、验证码、选店、身份门、权限门、微信 OAuth 分支（wechat 环境）。
12. 上传三端点实传（相册图/视频/头像）与 Secret 头校验；staticResource CDN 图（54 个字面路径、104 处引用 + 13 处动态拼接，如 panel/bg.png、promotion/coupon-*.png、im/*.png、order/*.svg）在线可达性——文件本体不在本地，与原产物同源同路径，部署环境 CDN 前缀 `https://cdn.tigshop.com/seller/` 须可达；表情图 oss.tigshop.com 外链同理。
13. 非移动端跳 pcMobile、iframe/pages-im 例外；长按拖动排序（allFunctions）、数字键盘（verify/manual）等手势面。

### C. 待用户裁定

14. **login 预填 demo/demo123**：原产物行为照抄（BaseLogin.vue:127-128），上线前是否去除待定（批2 遗留）。
15. **tabBar 外链图缺失**：商品/营销未激活图原产物为外链 `ico_3-BLq69X8y.png`/`ico_5-mW536deS.png`，demo 包内缺失，新工程 `store/tabbar.ts` 路径照抄 `/seller/assets/ico_*.png`，其余 8 图已抽本地 `static/tabbar/`。出包部署到含该两文件的环境则自动恢复；若独立部署须补图（从线上 /seller/assets 拉取或重绘）。
16. **hot-update/app-permission 两弹窗**（§3 死 CSS 88 条）：H5 不还原；若出 App 包须补组件 + appManage 调用链。
17. manifest 中借 v6 的 mp-weixin/mp-xhs appid 等：出小程序包前须换 seller 自己的或删除。

### D. 照抄保留的原产物形态（非缺陷，版本变更时复核）

18. 恒假/恒真开关群：供应商导入、周期交付/多配送、ShopHeaderBar/order 扫码图标、order/info 电话导航、dataCenter 扫一扫（恒假）；message catId=4 门、adjust-position（恒真）；im isOverseas 恒假、socket 空处理、空 keyboardheightchange。
19. 死代码/死 CSS 照抄：marketing 标签 color、ship-edit 计价单位 computed、数处死类名、user 占位页、orderActions「完成配送」优先级形态、rate 三态同色、icon-rili 等无定义图标类。
20. PLAN 未定小项已全部闭环：coupon 图标前缀定性 `promotion/`（批5）、mobile-toggle 实存（批1）、index.DujdqpvW.js 定性 navbar 壳（批1）。

## 8. 验收总表（38 页）

| # | 路由 | 原 chunk | 批 | 状态 |
|---|---|---|---|---|
| 1 | pages/login/index（入口 /） | pages-login-index | 2 | 静态对账通过 |
| 2 | pages/login/selectShop | pages-login-selectShop | 2 | 静态对账通过 |
| 3 | pages/index/index（tab 工作台） | pages-index-index | 2 | 静态对账通过 |
| 4 | pages/order/index（tab 订单） | pages-order-index | 4 | 静态对账通过 |
| 5 | pages/order/info | pages-order-info | 4 | 静态对账通过 |
| 6 | pages/order/aftersale/index | pages-order-aftersale-index | 4 | 静态对账通过 |
| 7 | pages/order/deliver/index | pages-order-deliver-index | 4 | 静态对账通过 |
| 8 | pages/order/writeOff/index | pages-order-writeOff-index | 4 | 静态对账通过 |
| 9 | pages/order/verify/index | pages-order-verify-index | 4 | 静态对账通过（扫码待真机） |
| 10 | pages/order/verify/manual | pages-order-verify-manual | 4 | 静态对账通过（扫码待真机） |
| 11 | pages/product/index（tab 商品） | pages-product-index | 3 | 静态对账通过 |
| 12 | pages/product/edit | pages-product-edit | 3 | 静态对账通过 |
| 13 | pages/product/spec | pages-product-spec | 3 | 静态对账通过 |
| 14 | pages/message/index（tab 消息） | pages-message-index | 6 | 静态对账通过（WS 待真机） |
| 15 | pages/message/chat | pages-message-chat | 6 | 静态对账通过（WS 待真机） |
| 16 | pages/message/detail | pages-message-detail | 6 | 静态对账通过 |
| 17 | pages/message/transfer | pages-message-transfer | 6 | 静态对账通过 |
| 18 | pages/message/productSelect | pages-message-productSelect | 6 | 静态对账通过 |
| 19 | pages/message/orderSelect | pages-message-orderSelect | 6 | 静态对账通过 |
| 20 | pages/message/queue | pages-message-queue | 6 | 静态对账通过 |
| 21 | pages/marketing/index（tab 营销） | pages-marketing-index | 5 | 静态对账通过 |
| 22 | pages/404 | pages-404 | 2 | 静态对账通过 |
| 23 | pages/coupon/list | pages-coupon-list | 5 | 静态对账通过 |
| 24 | pages/coupon/edit | pages-coupon-edit | 5 | 静态对账通过 |
| 25 | pages/search/index | pages-search-index | 3 | 静态对账通过 |
| 26 | pages/search/common | pages-search-common | 3 | 静态对账通过 |
| 27 | pages/im/index | pages-im-index | 6 | 静态对账通过（WS 待真机） |
| 28 | pages/im/list | pages-im-list | 6 | 静态对账通过 |
| 29 | pages/im/page | pages-im-page | 6 | 静态对账通过 |
| 30 | pages/shippingTemplate/list | pages-shippingTemplate-list | 5 | 静态对账通过 |
| 31 | pages/shippingTemplate/edit | pages-shippingTemplate-edit | 5 | 静态对账通过 |
| 32 | pages/shippingTemplate/freight | pages-shippingTemplate-freight | 5 | 静态对账通过 |
| 33 | pages/address/list | pages-address-list | 5 | 静态对账通过 |
| 34 | pages/address/edit | pages-address-edit | 5 | 静态对账通过 |
| 35 | pages/dataCenter/index | pages-dataCenter-index | 7 | 静态对账通过（图表待真机） |
| 36 | pages/allFunctions/index | pages-allFunctions-index | 2 | 静态对账通过 |
| 37 | pages/user/index | pages-user-index | 2 | 静态对账通过（原占位页照抄） |
| 38 | pages/webviewPage/index | pages-webviewPage-index | 2 | 静态对账通过 |

汇总：路由 38/38、端点 123/123（+上传 3+WS 1）、CSS 页+共享 8,670/8,758（差 88 为原死 CSS）、import 613/613 解析、easycom 8/8 规则逐字一致、占位/stub/redacted 0。**seller 独立重构八批至此全部完成；下一步为出包构建实证（§7A）与真机验收（§7B），待用户令。**
