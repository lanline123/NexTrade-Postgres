# 批4：订单域

完成日期：2026-12-13。范围 7 页全部从占位还原：`order/index`（XL）、`order/info`、`order/deliver/index`、`order/aftersale/index`、`order/writeOff/index`、`order/verify/index`、`order/verify/manual`。未本地构建、未推送、未部署。

正本：`~/workspace/tigshop-seller-demo/seller/assets/` 编译产物（pages-order-* 七 chunk + 扫码共享 chunk `index.CSzqt3sG.js` 尾部组件）。CSS 机械换算 `rem × 32 = rpx`、去 `data-v-*`、编译形态 `:deep` 还原；数值、类名、文案、路由、接口参数照抄原产物，不自创功能（全部为原版有）。

## 文件清单（17 个 Vue 文件）

### order/index（XL）
- `src/pages/order/index.vue`
- 子组件：`components/OrderTimeFilter.vue`、`OrderMarkFilter.vue`、`OrderFilterMore.vue`、`AftersaleCard.vue`、`AftersaleSingleFilter.vue`、`AftersaleView.vue`
- 订单/售后双 tab 按权限显隐（orderManagement/orderManage、aftersaleManagement/aftersalesManage）；状态 tab（全部固定位 + 待支付/待发货/已发货/已完成/已取消/已删除，计数 99+、选中滚动居中）；下单时间（今日/昨日/近7天/近30天 + 日期选择器）、订单标记、更多筛选（支付状态/支付方式/发货状态）三弹窗，打开时 body 锁滚动、互斥且退出批量；搜索 chip（手机号正则分流 mobile/keyword）、批量模式全选与批量添加标记；OrderCard + buildOrderActions 动作分发（取消/备货/发货/核销/备货核销/完成配送/删除/催发货，确认文案照抄）；售后视图（申请类型/退换状态单选筛选、关键词双查合并去重、AftersaleCard）；初始 tab/status 存储键消费、order:refresh 与搜索事件监听/卸载解绑照抄；`data-list-rev="dv-seller-0018"`。
- **原产物恒假照抄**：头部扫码图标由主包 `RE=()=>false`（az 导出）控制、永不显示；实现为 `showScanIcon = () => false` 并保留模板/跳转逻辑。

### order/info
- `src/pages/order/info.vue`（mobile-toggle 用批1共享件）
- 状态头（状态名/副标题推导照抄）、发货/自提/预约三形态信息节、买家信息、商品信息（含等待核销 chip、运费/实收）、订单信息、买家备注；卖家备注弹窗（OrderAddMarkPopup）、取消弹窗（OrderCancelPopup）、底栏动作（备注 + buildOrderActions，标签覆盖立即核销/立即发货/立即备货/催发货）；onLoad 加载、onShow 非首次刷新、自定义返回（无历史 switchTab 订单页）。
- **原产物恒假照抄**：电话/导航入口由主包恒假 `RE` 控制、永不显示，up-action-sheet 电话单与 openLocation 逻辑完整保留不可达。

### order/deliver/index
- `src/pages/order/deliver/index.vue`、`components/TigNumberBox.vue`（up-number-box 封装，CSS 变量 `--280613e4` 经 useCssVars 注入照抄）
- 四配送方式 tab（物流/商家/无需/电子面单，单件非 1/7 型强制无需配送并禁用切换）、电子面单提示、拆单提示、物流公司选择弹窗（搜索/分页滚动/默认公司预选）、快递单号/发货备注输入、选发货商品（勾选 + 待发货数量，改数量自动勾选）、提交校验（未选商品/电子面单未选物流/未填单号确认/部分发货拆单确认）；`data-nav-rev="dv-seller-0019"`。提交 payload 照抄原产物（不含 billRemark/shippingTypeId，电子面单备注框 placeholder 仍为「请输入快递单号」）。

### order/aftersale/index
- `src/pages/order/aftersale/index.vue`、`components/AftersaleHandlePopup.vue`、`components/AftersaleMessagePopup.vue`
- 状态头、售后商品、售后明细（退款金额/退款进度线上·线下·余额三腿/物流/退货地址/编号复制）、协商记录时间线（买/商/供/平台角色标、凭证图预览）；同意/拒绝弹窗（退款金额校验不超最大可退款、退货地址必填、拒绝说明 + 常用理由标签）、确认收货、关闭售后、发表留言（300 字 + 最多 6 张凭证上传预览删除）；vendor 状态 21/22 分支照抄；留言入口仅 status=1 显示。

### order/writeOff/index
- `src/pages/order/writeOff/index.vue`：订单商品摘要（规格/附加属性价）、确认核销弹窗、取消/确认底栏、成功 emit `order:refresh` 后返回（无历史 reLaunch 订单页）。

### order/verify 两页 + 扫码组件
- `src/pages/order/verify/index.vue`：店铺卡（背景/Logo/店名）、扫码核销/手动核销双入口、扫码成功直接 writeOff 核销（loading/成功失败 toast/order:refresh）。
- `src/pages/order/verify/manual.vue`：核销码输入卡（长按粘贴菜单）、数字键盘（32 位上限、删除键 SVG 图标照抄）、物理键盘/粘贴监听、扫码入口（扫到自动提交）、验证成功 600ms 返回（无历史 redirectTo verify/index）。
- `src/pages/order/verify/components/H5Scanner.vue`：原扫码共享 chunk 尾部组件还原，`html5-qrcode`（批1已备依赖）Html5Qrcode 摄像头扫码（environment、fps 10、qrbox 70%）、HTTPS/浏览器支持/权限/无摄像头错误文案照抄、成功去重与停扫清理。

## 批1小修（1 处，对齐原产物）
- `src/components/navbar/index.vue`：高度换算补原主包 `qE` 逻辑（数字直用、rpx/upx 字符串走 upx2px、其余 parseInt）；此前 `Number("100rpx")` 为 NaN，order/product 两页 100rpx 高度实际失效。

## 接口
全部走批1 API 定义，无新增端点。实际调用：order 域（getOrderList、getOrderStatusCount、getOrderDetail/getOrderDetail2、orderAction cancelOrder/delOrder/confirmReceipt/cancelDeliver、deliverOrder、remindDeliver、setOrderAdminNote、writeOffOrder）、aftersales 域（getAftersalesList、getAftersalesApplyType、getAftersalesReturnGoodsStatus、getAftersalesDetail、updateAftersales、receiveAftersales、completeAftersales、recordAftersales）、page（getLogisticsCompanyList）、上传（uploadGalleryImg，留言凭证；原产物内联手拼上传头，改走批1封装、端点与结果处理一致）。

## 静态验收（脚本 `/tmp/seller4/verify.py`，对照原产物）
- CSS 声明多重集对账：17 个文件逐 scope 比对（选择器+上下文+声明），**共 1673 条声明，缺失 0、多余 0**；原 CSS 8 个文件全部 scope 均有映射，唯一未映射为 info CSS 内 mobile-toggle scope（批1共享件，类名 phone-display-kseller0015/mobile-toggle-text 已在共享件中核对存在）。`:deep` 还原含扫码组件 `uni-video`/`#qr-shaded-region` 两处。
- 类名命中：order-index 72/72、info 45/47（差 2 为 mobile-toggle 共享件类名）、deliver 41/41、aftersale 76/76、writeOff 18/18、verify 15/15、manual 11/11。
- 路由命中：order-index 5/5、info 2/2、aftersale 1/1、writeOff 1/1、verify 1/1、manual 1/1（deliver 无路由字符串，经 navigateTo 拼 id 跳入）。
- 中文文案命中：info 48/48、deliver 27/27、aftersale 39/39、writeOff 9/9、manual 7/7；order-index 68/69（差「 已选 」模板首尾空格，Vue 空白压缩后等价）；verify 页文案逐串人工 grep 核对全在（抽取脚本对该 chunk 引号配对失效）。
- import 全部可解析到文件；template/script/style 及 view/text 等标签平衡；无 `<redacted>`、无 `page-stub` 残留于批4七页。

## 遗留项
- 未本地构建（纪律），Vue 编译、easycom 组件名（tig-*、u-datetime-picker、up-action-sheet、up-number-box、format-price、empty-box、loading-box、mobile-toggle 等）、uView 契约、html5-qrcode 打包待批8构建实证。
- 静态资源走 `staticResource` CDN 路径（order/*.svg、common/loading.gif 等），文件本体不在本地，与原产物一致。
- 扫码图标（order-index 头部）、电话/导航入口（info）为原产物恒假，照抄保留不可达状态；若后续版本产物开关变化需复核。
- 真机渲染对照（截图逐块）未做，待出包后验收。
