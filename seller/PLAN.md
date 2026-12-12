# seller 独立重构 — 盘点结论与分批计划

用户裁定：独立一套 seller 代码，Vue uniapp，效果一模一样。工程目录 ~/workspace/seller-rebuild/，不进 NexTrade 仓，不推送不部署（施工期）。

## 前提
- v6 包内无 seller 源码/构建产物（用户确认）；正本 = demo 拉下编译产物 ~/workspace/tigshop-seller-demo/seller（137 文件，2.73MB，uniapp+Vue3.4.21+Vite，无 sourcemap），现部署 ymh /seller/。
- 本地 v6 uniapp 源码只作同栈脚手架与同名件借用来源。

## 盘点结果
- 路由 38 条与 38 页面 chunk 一一对应，入口 / = 登录页；tabBar 自绘 tig-tabbar 五项（工作台/订单/商品/消息/营销），原生层被 hideTabBar 隐藏；路由守卫：4 页白名单、身份门（强制选店）、10 页 authoritySn 权限门。
- 接口 123 个去重端点（GET77/POST46；/adminapi/ 109、/im/ 14）+ 上传 3 + WebSocket 1；API base=location.origin；请求封装头含 Bearer/X-Shop-Id/Secret=AES-ECB(秒戳)；token 键 seller_token 等 17 组存储键；译文远程下发、中文作 key。
- 页面分级：XL4（product-edit、dataCenter、order-index、product-index）、L10、M10、S14；客服域 10 页成组；verify 两页拖 336KB 扫码库。
- 共享：主包 = Vue+uni-h5+Pinia+vue-i18n+dayjs+marked+uView Plus；业务共享 chunk 35 个仅 93KB（组件 19 + API/工具 15）。
- 样式：主色 --general:#3D5EFE 可换肤派生；产物 rem、源码按 rpx 写；iconfont 与本地同源、约 13 图标 seller 独有需补；逐页 CSS 210KB+共享 34KB。
- 可借本地：tig-button/button2/image/layout、format-price、useList、request/ws/region/upload 骨架、theme 结构等；须新写：tig-confirm/input/radio、OrderCard、SelectProductPopup、ShopSwitchDrawer、ProductTypePicker、全部商家 API 模块；新增库：marked、uCharts、扫码库。
- 证据：inventory-routes-api.md（412 行）、inventory-pages.md。

## 分批计划（每批逐页对照原产物验收：结构/样式数值/接口）
1. 脚手架+全局层：工程骨架（借本地 uniapp 配置）、pages.json 路由/tabBar、请求封装、store、守卫、语言、主题、iconfont 补齐、共享组件 19 个、API 模块 15 个。
2. 登录与壳：login、selectShop、index 工作台、allFunctions、user、404、webview。
3. 商品域：product-index、product-edit（XL）、spec、search 两页。
4. 订单域：order-index/info/deliver/aftersale/writeOff/verify 两页（扫码库）。
5. 营销与设置：marketing、coupon 两页、shippingTemplate 三页、address 两页。
6. 客服域：message 7 页 + im 3 页（WebSocket）。
7. 数据中心：dataCenter（uCharts）。
8. 全量对照验收：逐页截图/数值/接口清单核对，构建产物与原产物页数/路由对账。

未定小项（不阻塞）：coupon 图标静态前缀、mobile-toggle 是否实存、index.DujdqpvW.js 小件定性。
