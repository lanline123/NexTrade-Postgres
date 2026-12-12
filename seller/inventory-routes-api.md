# seller 重构盘点 A：路由 + 接口 + 全局配置

- 对象：`~/workspace/tigshop-seller-demo/seller/assets/` 演示站编译产物（uni-app + Vue 3.4.21 + Vite，清单见 `~/workspace/tigshop-seller-demo/INVENTORY.md`），只读解析，未改产物。
- **补充核实结论：b2b2b v6 包内无 seller 源码也无构建产物**（view 只有 Tigshop-Pc/admin/uniapp，public 只有 admin/mobile/pc），故按编译产物还原路线不变，本报告即还原依据。
- 方法：脚本解析主包 `index-CBed1qx7.js` 的 `window.__uniRoutes` / `window.__uniConfig` / 请求封装，并对全部 75 个 JS chunk 做 `url:+method:` 提取 + import/export 图追踪调用方（页面归属 = 直接 import 该接口函数的 chunk，组件调用再沿 import 图传递到页面）。
- 总览：**路由 38 条**（含入口别名）、**接口定义 129 处 / 去重后 123 个端点**（GET 77 / POST 46；`/adminapi/` 109 个、`/im/` 14 个），另有文件上传端点 3 个、WebSocket 1 条（见 §2.4/§2.5）。

## 1. 路由表

证据：主包 `window.__uniRoutes=[...]`（38 条，loader 一一对应 38 个 `pages-*` chunk）；标题取页面 chunk 内 `tig-layout` 的 `title` prop，其次 route meta 的 `navigationBar.titleText`（仅 7 页有：订单详情/售后详情/订单发货/订单核销/我要核销×2/搜索），其余为自绘页头或动态标题。全局 `navigationBar.style="custom"`，标题实际由 `tig-layout`/`tig-navbar` 自绘并经 `$t()` 翻译。

| # | path | 页面标题 | tabBar | chunk | meta 备注 |
|---|---|---|---|---|---|
| 1 | `/pages/login/index（入口 path=`/`，alias=`/pages/login/index`）` | —（自绘登录页，无导航标题） |  | `pages-login-index.B38EYNS2.js` | isEntry, isQuit, softinputMode=adjustPan |
| 2 | `/pages/login/selectShop` | —（自绘选择店铺页） |  | `pages-login-selectShop.CNWGFQ_6.js` |  |
| 3 | `/pages/index/index` | 工作台（tab 文案；页内无 layout 标题） | #0 | `pages-index-index.dtnbnvP9.js` | isQuit |
| 4 | `/pages/order/index` | 订单（tab 文案；页内无 layout 标题） | #1 | `pages-order-index.DaWxqq-f.js` | isQuit |
| 5 | `/pages/order/info` | 订单详情 |  | `pages-order-info.wWBTTZLe.js` |  |
| 6 | `/pages/order/aftersale/index` | 售后详情 |  | `pages-order-aftersale-index.CmJBXl4K.js` |  |
| 7 | `/pages/order/deliver/index` | 订单发货 |  | `pages-order-deliver-index.DngZKP97.js` |  |
| 8 | `/pages/order/writeOff/index` | 订单核销 |  | `pages-order-writeOff-index.DTCJXcDm.js` |  |
| 9 | `/pages/order/verify/index` | 我要核销 |  | `pages-order-verify-index.he8j2g2P.js` |  |
| 10 | `/pages/order/verify/manual` | 我要核销 |  | `pages-order-verify-manual.CbpiJ2qN.js` | softinputMode=adjustResize |
| 11 | `/pages/product/index` | 商品（tab 文案；页内无 layout 标题） | #2 | `pages-product-index.CjwAT851.js` | isQuit |
| 12 | `/pages/product/edit` | 动态：发布商品 / 编辑商品 / 修改商品（重新审核）/ 商品详情 |  | `pages-product-edit.DcSgLge5.js` |  |
| 13 | `/pages/product/spec` | 动态：规格改价 / 规格 / 属性 |  | `pages-product-spec.DBS6flzH.js` |  |
| 14 | `/pages/message/index` | 消息（tab 文案；页内无 layout 标题） | #3 | `pages-message-index.CFPxN5Ji.js` | isQuit |
| 15 | `/pages/message/chat` | —（自绘聊天头，会话名动态） |  | `pages-message-chat.DG2LiLWZ.js` |  |
| 16 | `/pages/message/detail` | 客户资料 |  | `pages-message-detail.DoVumkIC.js` |  |
| 17 | `/pages/message/transfer` | 转接客服 |  | `pages-message-transfer.BwFFmPVA.js` |  |
| 18 | `/pages/message/productSelect` | 推荐商品 |  | `pages-message-productSelect.CTEgBIRi.js` |  |
| 19 | `/pages/message/orderSelect` | 查看订单 |  | `pages-message-orderSelect.ChXunk1v.js` |  |
| 20 | `/pages/message/queue` | 待接入 |  | `pages-message-queue.D7o4Tpdy.js` |  |
| 21 | `/pages/marketing/index` | 营销（tab 文案；页内无 layout 标题） | #4 | `pages-marketing-index.Nf4oK3Yu.js` | isQuit |
| 22 | `/pages/404` | — |  | `pages-404.CHapc8g2.js` |  |
| 23 | `/pages/coupon/list` | 优惠券 |  | `pages-coupon-list.DuUSd6L6.js` |  |
| 24 | `/pages/coupon/edit` | 优惠券 |  | `pages-coupon-edit.s5uMAdCx.js` |  |
| 25 | `/pages/search/index` | 搜索 |  | `pages-search-index.C_ZhsI5w.js` |  |
| 26 | `/pages/search/common` | 动态：搜索商品 / 搜索订单 / 搜索售后（route titleText=搜索） |  | `pages-search-common.DAH3Puje.js` |  |
| 27 | `/pages/im/index` | —（自绘客服会话页） |  | `pages-im-index.D7oTQ3DC.js` |  |
| 28 | `/pages/im/list` | 消息列表 |  | `pages-im-list.CdyjuM3L.js` |  |
| 29 | `/pages/im/page` | （空字符串） |  | `pages-im-page.TcZ1gC92.js` |  |
| 30 | `/pages/shippingTemplate/list` | 运费模版配置 |  | `pages-shippingTemplate-list.C-z5CA3U.js` |  |
| 31 | `/pages/shippingTemplate/edit` | 动态：新建运费模版 / 修改运费模版 |  | `pages-shippingTemplate-edit.CPorYA7d.js` |  |
| 32 | `/pages/shippingTemplate/freight` | 按运送方式配置 |  | `pages-shippingTemplate-freight.BNnCLDHA.js` |  |
| 33 | `/pages/address/list` | 地址管理 |  | `pages-address-list.cUuxhKFe.js` |  |
| 34 | `/pages/address/edit` | 动态：编辑发货地址 / 编辑收货地址 |  | `pages-address-edit.Dk8EXWaS.js` |  |
| 35 | `/pages/dataCenter/index` | —（页内自绘，数据中心） |  | `pages-dataCenter-index.Cvgl4-Tl.js` |  |
| 36 | `/pages/allFunctions/index` | 全部功能 |  | `pages-allFunctions-index.BaFY4YnH.js` |  |
| 37 | `/pages/user/index` | 我的（自绘 nav-title） |  | `pages-user-index.Bj1w-bCA.js` |  |
| 38 | `/pages/webviewPage/index` | 动态：query.title，默认「详情」 |  | `pages-webviewPage-index.cGrBGLQ5.js` | navigationBar custom |

### 1.1 tabBar 构成（双层）

- uni 原生层 `__uniConfig.tabBar`：position=bottom、color=#999、selectedColor=#007aff、backgroundColor=#ffffff、height=50px、fontSize=10px、iconWidth=24px、list 仅 5 个 pagePath（无 text/iconPath），且全局 mixin 在 onLoad/onShow 调用 `hideTabBar`——原生 tabBar 实际被隐藏，只作 `switchTab` 路由合法性依据。
- 自绘层：`tig-layout` 内嵌 `tig-tabbar`（`tig-layout.BN8C04df.js`），数据来自 Pinia `tabbar` store 的默认列表 `gH`（主包尾部），当前路由命中列表才显示（`currentActiveValue>-1`）；图标为内嵌 base64 PNG（image/activeImage，8 个 data URI，个别复用），文案经 `$t()` 翻译，默认色 #888 / 激活 #3D5EFE，高度 60 + safeBottom。构成：

| 序 | link | 文案 |
|---|---|---|
| 0 | `/pages/index/index` | 工作台 |
| 1 | `/pages/order/index` | 订单 |
| 2 | `/pages/product/index` | 商品 |
| 3 | `/pages/message/index` | 消息 |
| 4 | `/pages/marketing/index` | 营销 |

### 1.2 路由守卫与权限门（主包 App 段）

- 白名单（免登录）：`/pages/login/index`、`/pages/login/selectShop`、`/pages/404`、`/pages/webviewPage/index`；其余导航（navigateTo/redirectTo/reLaunch/switchTab 拦截器）无 token 时存 `URL` 后跳登录（微信 OAuth 条件满足时改走 wechatLogin 授权弹窗）。
- 身份门：有 token 但无 `seller_identity_ready` 且无 `seller_shopId` → 强制跳 `/pages/login/selectShop`。
- 权限门（authoritySn 任一命中才放行，否则 toast「无权限」）：`/pages/order/index`←orderManagement/orderManage/aftersaleManagement/aftersalesManage；`/pages/product/index`、`/pages/product/edit`←commodityManage/productManage；`/pages/marketing/index`←promotion/promotionOverview/couponManage/seckillManage/fullReductionManage/rewardGiftManage/limitdiscountManage/grouponPromotionManage/productGiftManage/eCardManage/giftCardManage；`/pages/coupon/list`←couponManage；`/pages/shippingTemplate/list`←shippingTplManage/shopShippingTplManage；`/pages/dataCenter/index`←consoleManage；`/pages/order/verify/index`←orderManage；`/pages/address/list|edit`←logisticsManage/shopShipReceiveInfoManage。
- 死链残留：`tig-layout` 内含指向不存在路由的 `/pages/login/mallAgreement`、`/pages/user/bindMobilePhone/index`（消费者端 uniapp 残留）；主包链接字典 `cP` 含 productCate/seckill/cart/member 等消费者端页面映射，seller 路由表中均不存在。

## 2. 接口清单（按域分组）

口径：完整路径 = `location.origin + prefix + url`；prefix 缺省 `/adminapi/`，仅 IM 会话域显式 `/im/`。`{action}` 为字符串拼接的动态段（调用实参见备注）；`?x=` 为 query 拼接。所属页面为静态 import 图追踪结果；「主包/store」表示定义在主包并经 Pinia store 或 App 启动流程调用，无单一所属页。

### 2.1 域计数（去重端点）

| prefix | 域（首段） | 端点数 |
|---|---|---|
| `/adminapi/` | setting | 21 |
| `/adminapi/` | order | 16 |
| `/adminapi/` | product | 16 |
| `/im/` | conversation | 11 |
| `/adminapi/` | user | 9 |
| `/adminapi/` | promotion | 8 |
| `/adminapi/` | common | 7 |
| `/adminapi/` | im | 5 |
| `/adminapi/` | msg | 5 |
| `/adminapi/` | merchant | 4 |
| `/adminapi/` | panel | 4 |
| `/adminapi/` | o2o | 3 |
| `/im/` | servant | 3 |
| `/adminapi/` | authority | 2 |
| `/adminapi/` | login | 2 |
| `/adminapi/` | search | 2 |
| `/adminapi/` | appVersion | 1 |
| `/adminapi/` | finance | 1 |
| `/adminapi/` | home | 1 |
| `/adminapi/` | shop | 1 |
| `/adminapi/` | vendor | 1 |
| 合计 | | **123** |

### 2.2 端点明细

#### /adminapi/setting（21）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/setting/config/getAdmin` | `index-CBed1qx7.js` | `/pages/login/index` |  |
| GET | `/adminapi/setting/config/getAdminBase` | `index-CBed1qx7.js` | `/pages/login/selectShop`<br>组件 `ShopSwitchDrawer.Cq6rTnY4.js`（2 页共用） |  |
| GET | `/adminapi/setting/config/getLoginProtocol` | `index-CBed1qx7.js` | `/pages/login/index` |  |
| GET | `/adminapi/setting/config/getLoginProtocolContent` | `index-CBed1qx7.js` | `/pages/login/index` |  |
| GET | `/adminapi/setting/config/productSettings` | `specBridge.DQoYXTOv.js` | 主包/store（见 §2.3） |  |
| POST | `/adminapi/setting/config/saveShipping` | `baseLogistics.CKk4VTjm.js` | `/pages/address/edit` |  |
| GET | `/adminapi/setting/config/shippingSettings` | `baseLogistics.CKk4VTjm.js` | `/pages/address/edit`<br>`/pages/address/list` |  |
| GET | `/adminapi/setting/config/storeSettings` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |
| GET | `/adminapi/setting/gallery/list` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |
| GET | `/adminapi/setting/galleryPic/list` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |
| GET | `/adminapi/setting/galleryVideo/list` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |
| POST | `/adminapi/setting/galleryVideoInfo/create` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |
| GET | `/adminapi/setting/galleryVideoInfo/list` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |
| GET | `/adminapi/setting/logisticsCompanyConfig/list` | `pages-order-deliver-index.DngZKP97.js` | `/pages/order/deliver/index` |  |
| GET | `/adminapi/setting/region/getAllRegionTree` | `pages-shippingTemplate-freight.BNnCLDHA.js` | `/pages/shippingTemplate/freight` |  |
| POST | `/adminapi/setting/shippingTpl/create` | `shippingTpl.DlIA5thS.js` | `/pages/shippingTemplate/edit` |  |
| POST | `/adminapi/setting/shippingTpl/del` | `shippingTpl.DlIA5thS.js` | `/pages/shippingTemplate/list` |  |
| GET | `/adminapi/setting/shippingTpl/detail` | `shippingTpl.DlIA5thS.js` | `/pages/shippingTemplate/edit` |  |
| GET | `/adminapi/setting/shippingTpl/list` | `shippingTpl.DlIA5thS.js` | `/pages/shippingTemplate/list` |  |
| POST | `/adminapi/setting/shippingTpl/setDefault?id=${s.id}` | `shippingTpl.DlIA5thS.js` | `/pages/shippingTemplate/list` |  |
| POST | `/adminapi/setting/shippingTpl/update` | `shippingTpl.DlIA5thS.js` | `/pages/shippingTemplate/edit` |  |

#### /adminapi/order（16）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/order/aftersales/applyType` | `aftersales.mJimRX8G.js` | `/pages/order/index` |  |
| POST | `/adminapi/order/aftersales/complete` | `aftersales.mJimRX8G.js` | `/pages/order/aftersale/index` |  |
| GET | `/adminapi/order/aftersales/detail` | `aftersales.mJimRX8G.js` | `/pages/order/aftersale/index` |  |
| GET | `/adminapi/order/aftersales/list` | `aftersales.mJimRX8G.js` | `/pages/order/index` |  |
| POST | `/adminapi/order/aftersales/receive` | `aftersales.mJimRX8G.js` | `/pages/order/aftersale/index` |  |
| POST | `/adminapi/order/aftersales/record` | `aftersales.mJimRX8G.js` | `/pages/order/aftersale/index` |  |
| GET | `/adminapi/order/aftersales/returnGoodsStatus` | `aftersales.mJimRX8G.js` | `/pages/order/index` |  |
| POST | `/adminapi/order/aftersales/update` | `aftersales.mJimRX8G.js` | `/pages/order/aftersale/index` |  |
| POST | `/adminapi/order/order/{action}` | `order.UTHX7ONe.js` | `/pages/order/index`<br>`/pages/order/info`<br>`/pages/order/writeOff/index` | action 实参: `cancelDeliver`, `cancelOrder`, `confirmReceipt`, `delOrder` |
| POST | `/adminapi/order/order/deliver` | `order.UTHX7ONe.js` | `/pages/order/deliver/index`<br>`/pages/order/index`<br>`/pages/order/info` |  |
| GET | `/adminapi/order/order/detail` | `order.UTHX7ONe.js` | `/pages/order/deliver/index`<br>`/pages/order/info`<br>`/pages/order/writeOff/index` |  |
| GET | `/adminapi/order/order/list` | `order.UTHX7ONe.js` | `/pages/message/orderSelect`<br>`/pages/order/index`<br>`/pages/search/index` |  |
| POST | `/adminapi/order/order/remindDeliver?id=${encodeURIComponent(e.id)}` | `order.UTHX7ONe.js` | `/pages/order/index`<br>`/pages/order/info` |  |
| POST | `/adminapi/order/order/setAdminNote` | `order.UTHX7ONe.js` | `/pages/order/index`<br>`/pages/order/info` |  |
| GET | `/adminapi/order/order/statusCount` | `order.UTHX7ONe.js` | `/pages/order/index` |  |
| POST | `/adminapi/order/order/writeOff?pickupSn=${encodeURIComponent(e.pickupSn)}` | `order.UTHX7ONe.js` | `/pages/order/verify/index`<br>`/pages/order/verify/manual` |  |

#### /adminapi/product（16）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/product/brand/search` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| GET | `/adminapi/product/category/getAllCategory` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| POST | `/adminapi/product/product/{action}` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` | action 实参: `create`/`copy`/`update`（按页面模式 u=add/copy/其它） |
| POST | `/adminapi/product/product/audit` | `product.D9UqtgvE.js` | `/pages/product/index` |  |
| POST | `/adminapi/product/product/auditAgain` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| POST | `/adminapi/product/product/batch` | `product.D9UqtgvE.js` | `/pages/product/index` |  |
| GET | `/adminapi/product/product/config` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| GET | `/adminapi/product/product/detail` | `product.D9UqtgvE.js`, `specBridge.DQoYXTOv.js` | `/pages/im/index`<br>`/pages/product/edit` | 2 处重复定义 |
| GET | `/adminapi/product/product/getVendorMaxPrice` | `product.sr8s03Ie.js` | `/pages/product/edit`<br>`/pages/product/spec` |  |
| GET | `/adminapi/product/product/getWaitingCheckedCount` | `product.D9UqtgvE.js` | `/pages/product/index` |  |
| GET | `/adminapi/product/product/list` | `product.D9UqtgvE.js` | `/pages/message/productSelect`<br>`/pages/product/index`<br>组件 `SelectProductPopup.B6DPrhMW.js`（3 页共用）<br>组件 `tig-select-product.DTzYbGHQ.js`（2 页共用） |  |
| POST | `/adminapi/product/product/promotion` | `product.D9UqtgvE.js` | 组件 `useList.DkPRuXC5.js`（2 页共用） |  |
| POST | `/adminapi/product/product/recycle` | `product.D9UqtgvE.js` | `/pages/product/index` |  |
| GET | `/adminapi/product/product/shippingTplList` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| POST | `/adminapi/product/product/updateField` | `product.D9UqtgvE.js` | `/pages/product/index` |  |
| POST | `/adminapi/product/product/vendorProductImport` | `product.sr8s03Ie.js` | `/pages/product/index` |  |

#### /im/conversation（11）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/im/conversation/conversation/aiActiveList` | `servant.D2T-14Dr.js` | `/pages/message/index` | noSkipLogin |
| POST | `/im/conversation/conversation/aiTakeover` | `servant.D2T-14Dr.js` | `/pages/message/chat`<br>`/pages/message/index` | noSkipLogin |
| POST | `/im/conversation/conversation/del` | `servant.D2T-14Dr.js` | `/pages/message/queue` | noSkipLogin |
| GET | `/im/conversation/conversation/detail` | `servant.D2T-14Dr.js` | `/pages/message/chat`<br>`/pages/message/detail` | noSkipLogin |
| GET | `/im/conversation/conversation/list` | `im.BarIE46X.js`, `servant.D2T-14Dr.js` | `/pages/im/list`<br>`/pages/im/page`<br>`/pages/message/index` | noSkipLogin; 2 处重复定义 |
| POST | `/im/conversation/conversation/saveRemark` | `servant.D2T-14Dr.js` | `/pages/message/detail` | noSkipLogin |
| POST | `/im/conversation/conversation/transfer` | `servant.D2T-14Dr.js` | `/pages/message/queue`<br>`/pages/message/transfer` | noSkipLogin |
| GET | `/im/conversation/conversation/waitServantList` | `servant.D2T-14Dr.js` | `/pages/message/index`<br>`/pages/message/queue` | noSkipLogin |
| GET | `/im/conversation/message/list` | `im.BarIE46X.js`, `servant.D2T-14Dr.js` | `/pages/im/index`<br>`/pages/message/chat` | noSkipLogin; 2 处重复定义 |
| POST | `/im/conversation/message/send` | `im.BarIE46X.js`, `servant.D2T-14Dr.js` | `/pages/im/index`<br>`/pages/message/chat`<br>`/pages/message/orderSelect`<br>`/pages/message/productSelect` | noSkipLogin; 2 处重复定义 |
| POST | `/im/conversation/message/setRead` | `im.BarIE46X.js`, `servant.D2T-14Dr.js` | `/pages/im/index`<br>`/pages/im/page`<br>`/pages/message/chat` | noSkipLogin; 2 处重复定义 |

#### /adminapi/user（9）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/user/login/getWxLoginInfoByCode` | `index-CBed1qx7.js` | 组件 `tig-layout.BN8C04df.js`（32 页共用） |  |
| GET | `/adminapi/user/login/getWxLoginUrl` | `index-CBed1qx7.js` | 组件 `tig-layout.BN8C04df.js`（32 页共用） |  |
| GET | `/adminapi/user/message/unreadCount` | `index-CBed1qx7.js` | `/pages/im/page` |  |
| POST | `/adminapi/user/message/updateAllRead` | `pages-im-page.TcZ1gC92.js` | `/pages/im/page` |  |
| POST | `/adminapi/user/message/updateOrderMessageRead` | `pages-im-page.TcZ1gC92.js` | `/pages/im/page` |  |
| GET | `/adminapi/user/order/detail` | `index-CBed1qx7.js` | `/pages/im/index` |  |
| GET | `/adminapi/user/order/orderNum` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |
| POST | `/adminapi/user/user/logout` | `index-CBed1qx7.js` | 组件 `ShopSwitchDrawer.Cq6rTnY4.js`（2 页共用） |  |
| GET | `/adminapi/user/user/memberCenter` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |

#### /adminapi/promotion（8）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/promotion/coupon/config` | `couponTypes.BsclB7lm.js` | `/pages/coupon/edit` |  |
| POST | `/adminapi/promotion/coupon/create` | `couponTypes.BsclB7lm.js` | `/pages/coupon/edit` |  |
| POST | `/adminapi/promotion/coupon/del` | `couponTypes.BsclB7lm.js` | `/pages/coupon/list` |  |
| GET | `/adminapi/promotion/coupon/detail` | `couponTypes.BsclB7lm.js` | `/pages/coupon/edit` |  |
| GET | `/adminapi/promotion/coupon/list` | `couponTypes.BsclB7lm.js` | `/pages/coupon/list` |  |
| POST | `/adminapi/promotion/coupon/update` | `couponTypes.BsclB7lm.js` | `/pages/coupon/edit` |  |
| GET | `/adminapi/promotion/giftCardGroups/detail` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| GET | `/adminapi/promotion/giftCardGroups/getGiftCardGroups` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |

#### /adminapi/common（7）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/common/csrf/create` | `index-CBed1qx7.js` | `/pages/login/index` |  |
| GET | `/adminapi/common/currency/getCurrency` | `index-CBed1qx7.js` | 组件 `format-price.B-s_PxBy.js`（12 页共用） |  |
| GET | `/adminapi/common/i18n/getDefaultLocale?code={value}` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |
| GET | `/adminapi/common/i18n/getLocaleTranslations?localeCode={value}` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |
| GET | `/adminapi/common/i18n/getLocales` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |
| GET | `/adminapi/common/verification/captcha` | `pages-login-index.B38EYNS2.js` | `/pages/login/index` |  |
| POST | `/adminapi/common/verification/check` | `pages-login-index.B38EYNS2.js` | `/pages/login/index` |  |

#### /adminapi/im（5）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/im/aiKefu/assist/status` | `imSocket.BffxTsmp.js` | `/pages/message/chat` | noSkipLogin |
| POST | `/adminapi/im/aiKefu/assist/suggest` | `imSocket.BffxTsmp.js` | `/pages/message/chat` | noSkipLogin |
| GET | `/adminapi/im/aiKefu/config/detail` | `imSocket.BffxTsmp.js` | `/pages/message/chat` | noSkipLogin |
| GET | `/adminapi/im/aiKefu/summary` | `imSocket.BffxTsmp.js` | `/pages/message/chat` | noSkipLogin |
| POST | `/adminapi/im/auth/ws-ticket` | `imSocket.BffxTsmp.js` | 主包/store（见 §2.3） | noSkipLogin |

#### /adminapi/msg（5）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/msg/adminMsg/homeSummary` | `pages-index-index.dtnbnvP9.js` | `/pages/index/index` | noSkipLogin |
| GET | `/adminapi/msg/adminMsg/list` | `pages-message-index.CFPxN5Ji.js` | `/pages/message/index` | noSkipLogin |
| GET | `/adminapi/msg/adminMsg/msgTypeArr` | `pages-message-index.CFPxN5Ji.js` | `/pages/message/index` | noSkipLogin |
| POST | `/adminapi/msg/adminMsg/setAllReaded` | `pages-message-index.CFPxN5Ji.js` | `/pages/message/index` | noSkipLogin |
| POST | `/adminapi/msg/adminMsg/setReaded` | `pages-message-index.CFPxN5Ji.js` | `/pages/message/index` | noSkipLogin |

#### /adminapi/merchant（4）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/merchant/shop/currentDetail` | `index-CBed1qx7.js` | `/pages/address/edit`<br>`/pages/address/list` |  |
| GET | `/adminapi/merchant/shop/detail` | `index-CBed1qx7.js` | 组件 `ShopSwitchDrawer.Cq6rTnY4.js`（2 页共用） |  |
| GET | `/adminapi/merchant/shop/myShop` | `index-CBed1qx7.js` | `/pages/login/selectShop`<br>组件 `ShopSwitchDrawer.Cq6rTnY4.js`（2 页共用） | noSkipLogin |
| POST | `/adminapi/merchant/shop/setting` | `index-CBed1qx7.js` | `/pages/address/edit` |  |

#### /adminapi/panel（4）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/panel/panel/index` | `index-CBed1qx7.js` | `/pages/dataCenter/index`<br>`/pages/index/index` |  |
| POST | `/adminapi/panel/panel/saveShortcutMenu` | `index-CBed1qx7.js` | `/pages/allFunctions/index` |  |
| GET | `/adminapi/panel/panel/shortcutMenu` | `index-CBed1qx7.js` | `/pages/allFunctions/index`<br>`/pages/index/index` | noSkipLogin |
| GET | `/adminapi/panel/salesStatistics/salesDetail` | `pages-dataCenter-index.Cvgl4-Tl.js` | `/pages/dataCenter/index` |  |

#### /adminapi/o2o（3）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/o2o/localDelivery/getConfig` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |
| GET | `/adminapi/o2o/reservationTpl/list` | `specBridge.DQoYXTOv.js` | `/pages/product/edit` |  |
| GET | `/adminapi/o2o/shopPickupConfig/getShopPickupTpl` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |

#### /im/servant（3）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/im/servant/servant/getStatus` | `servant.D2T-14Dr.js` | `/pages/message/index` | noSkipLogin |
| POST | `/im/servant/servant/modifyStatus` | `servant.D2T-14Dr.js` | `/pages/message/index` | noSkipLogin |
| GET | `/im/servant/servant/transferList` | `servant.D2T-14Dr.js` | `/pages/message/transfer` | noSkipLogin |

#### /adminapi/authority（2）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/authority/adminUser/mineDetail` | `index-CBed1qx7.js` | `/pages/im/index`<br>`/pages/login/selectShop`<br>组件 `ShopSwitchDrawer.Cq6rTnY4.js`（2 页共用）<br>组件 `tig-layout.BN8C04df.js`（32 页共用） |  |
| GET | `/adminapi/authority/authority/getAuthority` | `index-CBed1qx7.js` | `/pages/login/selectShop`<br>组件 `ShopSwitchDrawer.Cq6rTnY4.js`（2 页共用） |  |

#### /adminapi/login（2）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| POST | `/adminapi/login/sendMobileCode` | `index-CBed1qx7.js` | `/pages/login/index` |  |
| POST | `/adminapi/login/signin` | `index-CBed1qx7.js` | `/pages/login/index` |  |

#### /adminapi/search（2）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/search/aggregate` | `pages-search-index.C_ZhsI5w.js` | `/pages/search/index` |  |
| GET | `/adminapi/search/product` | `pages-search-index.C_ZhsI5w.js` | `/pages/search/index` |  |

#### /adminapi/appVersion（1）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| POST | `/adminapi/appVersion/getAppUpdate` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |

#### /adminapi/finance（1）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/finance/serverFundManagement/settings/detail` | `pages-product-edit.DcSgLge5.js` | `/pages/product/edit` |  |

#### /adminapi/home（1）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/home/home/getCustomerServiceConfig` | `index-CBed1qx7.js` | 主包/store（见 §2.3） |  |

#### /adminapi/shop（1）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/shop/shop/detail?shopId=${a}` | `pages-im-index.D7oTQ3DC.js` | `/pages/im/index` |  |

#### /adminapi/vendor（1）

| 方法 | 路径 | 定义于 | 所属页面 | 备注 |
|---|---|---|---|---|
| GET | `/adminapi/vendor/product/clientPage` | `product.sr8s03Ie.js` | `/pages/product/index` |  |

### 2.3 无页面归属 / 特殊归属说明

- 主包 store/App 内部调用（无单一页）：`setting/config/getAdminBase`（App onLaunch 后 `config.getAdminBaseData`）、`authority/authority/getAuthority`（`authority.fetchAuthority`）、`common/i18n/*` 三条（i18n store）、`user/user/logout`、`authority/adminUser/mineDetail`（`user.getUserInfo`）、`home/home/getCustomerServiceConfig`（`user.getServiceConfigData`）、`user/order/orderNum`（`user.getOrderNum`）、`user/user/memberCenter`（`user.getMemberCenterInfo`）、`setting/config/storeSettings`（`shopSetting.fetchStoreSetting`）、`panel/panel/shortcutMenu`+`saveShortcutMenu`（`workbench.fetchPinned/savePinned`，工作台/全部功能页经 store 调用）、`im/auth/ws-ticket`（imSocket 内部建连前取票）、`setting/config/productSettings`（specBridge 内 marketPriceRate 缓存，商品编辑/规格页经组件间接触发）、`appVersion/getAppUpdate`（仅 App 端 plus.runtime 分支，H5 不触发）。
- 重复定义：`product/product/detail` 2 处（product/specBridge）、`order/order/detail` 2 处（同一 order 模块内两个导出）、`conversation/*` 4 条在 `im.BarIE46X.js` 与 `servant.D2T-14Dr.js` 各一份（后者多 noSkipLogin，消息页实际用 servant 版，im 页用 im 版）。
- 经共用组件调用的接口在明细中标注组件名与共用页数（如微信登录两条经 `tig-layout` 的 wechat-login 组件、货币 `common/currency/getCurrency` 经 format-price 组件、店铺切换相关经 ShopSwitchDrawer），不逐页展开。
- 未发现 fetch/axios 直调业务接口；主包内 XMLHttpRequest/fetch 均为 uni/uview 框架内部实现，uview `autoUploadAuthUrl` 上传组件未被业务页使用。

### 2.4 文件上传（uni.uploadFile，multipart，字段名 `file`）

| 路径 | 所属页面 | 备注 |
|---|---|---|
| POST `/adminapi/setting/galleryPic/uploadImg` | `/pages/message/chat`, `/pages/order/aftersale/index`, `/pages/product/edit` | product/edit 带 `?galleryId=` |
| POST `/adminapi/setting/galleryVideoInfo/uploadVideo` | `/pages/product/edit` |  |
| POST `/adminapi/user/user/uploadImg` | `/pages/im/index` |  |

上传不走统一封装：各页手拼 `origin + /adminapi/...` 与 header（Authorization/Secret 等，im 页仅 Authorization+Secret）。

### 2.5 WebSocket（IM）

- 建连：先 `POST /adminapi/im/auth/ws-ticket` 取 ticket，再连 `ws(s)://{location.origin}/ws?ticket={ticket}&platform={XClientType}`（`imSocket.BffxTsmp.js`，指数退避重连，上限 5 次、间隔封顶 16s）；消息为 JSON，订阅者分发。

## 3. 全局配置

### 3.1 应用与路由配置（`window.__uniConfig`，主包）

- appId=`__UNI__EA5711D`，appName=`tigshop`，appVersion=`1.0.0`（code 100），compilerVersion=`5.26`；router mode=`history`，base/routerBase=`/seller`，assets=`assets`；入口页 login/index（condition 与 isEntry 一致）。
- globalStyle：navigationBar backgroundColor=#fff、titleText=""、style=custom、titleColor=#000000；backgroundTextStyle=dark，bounce=none；darkmode=false。
- networkTimeout：request/connectSocket/uploadFile/downloadFile 均 60000ms。async 页面加载 delay=200、timeout=60000。
- requiredPrivateInfos=[chooseLocation, chooseAddress]；sdkConfigs.maps.amap.key 与 aMapKey 为同一硬编码高德 key（值在主包 __uniConfig 内，还原时照抄）；qqMap/bMap/googleMap key 均 undefined。
- easycom autoscan：`u-*`/`up-*`→uview-plus，`tig-*`→`@/components/tig/tig-$1`，另 format-price/loading-box/empty-box/mobile-toggle。
- 静态资源前缀：`https://cdn.tigshop.com/seller/`（相对图标路径拼接，如 panel/*.png、coupon-*.png）；图片 URL 拼接走 config.storageUrl（服务端下发）。
- 非移动端跳转：App onLaunch 时非 iframe、非 pages/im、且 UA 非移动端 → 跳 `{pcDomain||origin}/pcMobile?src={当前URL}`。

### 3.2 API base 与请求封装（主包 `zE`，导出别名 `r`）

- **API base = `location.origin`**（变量 BE，无环境变量、无硬编码域名；同源部署假设）。完整 URL = `origin + (prefix || "/adminapi/") + url`。
- 方法缺省 GET，统一大写；GET 参数走 params 且过滤 null/空串/空对象/空数组，POST 走 data 原样。
- 请求头：`Authorization: Bearer {seller_token|null}`、`X-Client-Type`（prefix 以 /im 开头时固定 `admin`，否则 config.XClientType）、`X-ADMIN-TYPE`（seller_adminType，缺省 `admin`）、`X-Shop-Id`（seller_shopId，缺省 0）、`X-Locale-Code: ""`（恒空串）、`Secret`（见下）；调用方 header 可覆盖 Authorization 等前置项，但 X-* 与 Secret 后置不可覆盖。
- Secret：`AES-ECB/Pkcs7(当前秒级时间戳字符串)`，CryptoJS 实现，密钥为硬编码字符串（主包 IE/EE 函数内，还原时照抄）；另有一个默认密钥参数供其它加密用途。
- 响应：`code===0` resolve `data`；`code===401` 且未设 noSkipLogin → 清登录态并跳登录（带回跳 url）后 reject `{message:"请登录"}`；其它非 0 reject 整个响应体。网络 fail 直接 reject uni 错误对象。
- 取消：`cancelPrevious + requestKey` 时 abort 同 key 上一请求（AI 客服 suggest 用 requestKey=`aiAssistSuggest`），abort 的 fail 转 `{code:-1,message:"请求已取消"}`。
- XClientType 判定：uniPlatform=web 时微信 UA→`wechat`、否则 `h5`；mp-weixin→`miniProgram`；app→`app`。
- 跨端跳转拼装：商品 H5 链接 `{h5Domain||pcDomain/mobile||origin/mobile}/pages/product/index?id=&shopId=`；PC 后台 SSO `{pcDomain||origin}/admin/sso?token=&adminType=&shopId=&redirect={path?embed=1}` 后经 webviewPage 打开；店铺主页按 shopType/clientDefaultUse 拼 `/shop/{id}` 或 `/`。

### 3.3 token 与本地存储键（localStorage，uni setStorageSync 语义：非字符串 JSON 包装 `{type,data}`）

| 键 | 用途 |
|---|---|
| `seller_token` | 登录 token（Authorization 来源） |
| `seller_userInfo` | 用户信息（mineDetail） |
| `seller_adminType` | admin/shop 等身份类型（X-ADMIN-TYPE） |
| `seller_shopId` | 当前店铺 id（X-Shop-Id） |
| `seller_shopType` | 店铺类型 |
| `seller_shopInfo` | 当前店铺信息 |
| `seller_identity_ready` | 身份已选定标记（身份门） |
| `seller_authList` | 权限 authoritySn 集合缓存 |
| `seller_auth_migrated / seller_auth_migrated_v2` | 旧键迁移标记：token/userInfo→seller_*，adminType/shopId/shopType/shopInfo→seller_*，迁移后删旧键 |
| `token / userInfo / adminType / shopId / shopType / shopInfo` | 旧版键（仅迁移来源） |
| `storageUrl / baseInfo` | config 缓存（getAdminBase 下发） |
| `localeLang / langCode` | 语言包缓存 {langData,localeCode} / 当前语言码 |
| `homeShortcutKeys` | 工作台快捷入口 pinned keys |
| `storeIndependentGoods / storeAssignProductSettings` | shopSetting 缓存 |
| `URL` | 登录回跳地址 |
| `sellerProductSearchHistory / sellerOrderSearchHistory / sellerAftersaleSearchHistory` | 搜索历史（各留 10 条） |
| `seller:order-initial-tab / seller:order-initial-status / seller:message-initial-msgtype` | 跨页初始 tab/状态传递（sessionStorage 语义常量） |

Pinia store 清单（主包）：`user`、`config`、`authority`、`workbench`、`shopSetting`、`i18n`、`tabbar`、`appManage`，另主题 store（tabbar/主色，applyPrimaryColor）。config 关键字段：storageUrl、baseInfo{shopTitle,shopLogo,icoImg,pcDomain,h5Domain,adminDomain,shopDesc}、dollarSign=￥/dollarSignCn=元、openWechatOauth/openWechatRegister、clientDefaultUse、poweredBy 等，均由 `setting/config/getAdminBase` 填充。

### 3.4 语言包结构

- 双轨：uni 内置 locale（`./locale/en.json`、`./locale/zh.json` 打包进主包）与 vue-i18n（legacy=false、globalInjection、fallbackLocale=`zh`、missing 返回 key 本身且静默警告）共用同一对消息对象，**内置包各仅 1 个键** `{"你好":"Hello"/"你好"}`——即无实质内置译文。
- 真实译文远程下发：`common/i18n/getLocales`（语言列表）、`common/i18n/getDefaultLocale?code={uni locale}`（默认语言）、`common/i18n/getLocaleTranslations?localeCode={code}`（整包译文），i18n store init 时优先用缓存 localeLang，否则拉默认语言再拉译文并 `setLocaleMessage` 注入；同时同步 uni locale（zh 额外映射 zh-Hans）。
- key 形态：以中文原文为 key（`$t("订单管理")`、tab 文案、navbar title 均如此），缺译即显示中文原文；请求头 X-Locale-Code 恒空，语言不随后端请求传递（译文包按 localeCode 拉取）。

## 4. 还原注意事项

- 接口所属页面为静态追踪：经 store/组件间接触发的已标注；运行时条件分支（如 appVersion 仅 App 端、微信 OAuth 分支）H5 下不触发，还原时按条件保留。
- 动态段端点 `order/order/{action}`、`product/product/{action}` 的 action 实参已在明细备注列出（product 段已确认 create/copy/update）。
- Secret 密钥与高德 key 为产物内硬编码值，本报告只标注位置不抄录，还原时从主包对应函数/__uniConfig 照抄。
