# 批3：商品域

完成日期：2026-12-13。范围 5 页全部从占位还原：`product/index`、`product/edit`、`product/spec`、`search/index`、`search/common`。未本地构建、未推送、未部署。

正本：`~/workspace/tigshop-seller-demo/seller/assets/` 编译产物。CSS 机械换算 `rem × 32 = rpx`、去 `data-v-*`、编译形态 `:deep` 还原；数值、类名、文案、路由、接口参数照抄原产物，不自创功能（全部为原版有）。

## 文件清单（33 个 Vue 文件 + 1 个共享小模块）

### search/common
- `src/pages/search/common.vue`
- 三种 scene（product/order/aftersale）：标题、placeholder、historyKey、event 名照抄；历史最多 10 条去重置顶；空搜索、清空历史、custom-back 逻辑照抄；`data-form-rev="dv-seller-0004"`。

### search/index
- `src/pages/search/index.vue`、`src/pages/search/components/SearchProductRow.vue`
- 综合/营销/商品/订单四 tab 按权限与结果显隐；商品 `searchAggregate` + `searchProduct` 分页、订单 `getOrderList` 预览与分页，均带序号防旧结果覆盖；营销入口取批1 `menuGroups` 营销组按 `hasFuncAuth` 过滤；订单归一化为 OrderCard 结构、状态类型映射照抄；点击商品优先 H5 webview、无 URL 进 edit detail；`data-form-rev="dv-seller-0005"`。

### product/spec
- `src/pages/product/spec.vue`
- 经批1 `getSpecBridge()` 接收 edit 状态，无 bridge 失效提示并返回；focus 锚点滚动；销售规格/商品属性/附加服务增删改、重复值校验、SKU 重建；vendorMode/structureDisabled 锁定与提示文案照抄；批量设置六字段应用规则（含编码/条码自动追加 `-序号`）照抄；vendor 价格拉 `getVendorMaxPrice`、blur 重算市场价。

### product/index
- `src/pages/product/index.vue`
- 子组件：`components/ProductCard.vue`、`MoreActionPopup.vue`、`ProductFieldEditPopup.vue`、`ProductAuditPopup.vue`、`ProductFilterPopup.vue`
- 自绘 Navbar + sticky 状态 tabs（出售中/已下架/待审核带计数 99+/审核失败/回收站）；类型筛选、关键词 chip、筛选弹窗（类型/精品热销新品/价格销量区间及校验文案）；卡片动作按状态分发（更多/上下架/编辑/详情/审核/重新审核/删除/还原），确认弹窗文案照抄；批量模式全选与五种批量动作；搜索入口跳 search/common 并监听 `seller-product:apply-search-keyword`；添加商品经 ProductTypePicker 进 edit；供应商导入逻辑保留。
- **原产物恒假照抄**：主包 `FE=()=>false`，供应商导入入口实际不可达；实现为 `canImportVendor = () => false` 并保留模板/逻辑，页脚显示条件同原产物。
- `data-list-rev="dv-seller-0006"`。

### product/edit
- `src/pages/product/edit.vue`
- 子组件（`components/edit/`，共 22 个）：TigSelectCategory、TigSelectBrand、FormCard、FormRow、TigAlbumPicker、MediaUpload、SelectECard、SelectGiftCardGroup、BasicInfo、PresaleConfig、ServiceFeeConfig、SaleInfo、TigSelectShippingTpl、CycleSpec、DeliveryCycle、RedemptionCard、CycleDelivery、LogisticsInfo、OrderInfo、ProductDescEditor、DescInfo、AdvancedInfo；另 `examine.ts`（provide/inject 审核态，edit 主页 provide `productFormExamineKey`）。
- 主页：act（add/copy/detail/again）/id/productType/examine 参数；标题四态；config 与店铺设置并行加载；详情回填（brandId/shippingTplId 0 转空、productPrice 0 转 `0.00`、limitNumber、SKU 归一化、定时上下架、presaleInfo、服务费按 shopType 取 store/platform 值）；非 1/7 型 `noShipping=1` 并清预售；校验顺序 basic→sale→logistics→desc，type5/6 追加 order；提交 payload 清洗照抄（统一/多规格价格库存汇总、cycleConfig 星期/日期排序或删除、extra 加价数值化、服务费回填后删除中间字段等）；create/copy/update + again 后 `auditProductAgain`；成功页（返回首页/继续发布重置表单）；退出确认与 onBackPress 拦截照抄。
- 子组件要点：类目树/品牌搜索选择、相册图片视频分页上传、礼品卡/电子卡券组选择、基础信息锁定规则（examine/平台分配/vendor）、预售定金尾款、服务费固定/比例、销售模式与规格类型切换保存恢复、运费模板、周期规格/配送周期/兑换卡/周期交付、物流配送、预约模板与时间段、详情图文块编辑（图片/视频/文本上下移删除）、付费内容/虚拟商品信息、高级信息推荐/服务说明/显示销量/相关商品。
- **原产物恒假照抄**：LogisticsInfo 中周期交付/多配送方式分支由主包恒假函数控制、实际不可达；实现保留完整模板与逻辑、开关恒假，实际走快递运费/无需配送分支。CycleDelivery/RedemptionCard 等代码完整保留待开关恢复时直接可用。
- 等价实现说明：PresaleConfig 给 props→state 同步加了防回环 guard（原产物 deep watch 双向 assign），外部行为等价；上传走批1封装。

## 批1小修（2 处，均对齐原产物内联调用）
1. `src/api/page.ts`：`searchAggregate`、`searchProduct` 补 `cancelPrevious:true` 与 `requestKey:"searchAggregate"/"searchProduct"`。
2. `src/utils/upload.ts`：`uploadGalleryImg` 改为 `galleryId !== undefined` 时拼 `?galleryId=`，使 `galleryId=0` 也与原产物一致。

## 接口
全部走批1 API 定义，无新增端点。实际调用：product 域（getProductList、getWaitingCheckedCount、updateProductField、recycleProduct、batchProduct、auditProduct、getProductDetailById、getProductConfig、submitProduct create/copy/update、auditProductAgain、getAllCategory、searchBrand、getProductShippingTplList、getGiftCardGroups、getGiftCardGroupDetail、getReservationTplList）、productVendor（getVendorProductPage、vendorProductImport、getVendorMaxPrice）、page（searchAggregate、searchProduct、gallery list/pic/video、createGalleryVideoInfo、getLocalDeliveryConfig、getShopPickupTpl、getServerFundSettings）、order（getOrderList）、上传（uploadGalleryImg/uploadGalleryVideo）。

## 静态验收（脚本 `/tmp/seller3/verify.py`，对照原产物）
- CSS 声明多重集对账：33 个文件逐 scope 比对（选择器+上下文+声明），**共 2440 条声明，缺失 0、多余 0**；原 CSS 5 个文件全部 scope 均有映射、无未映射 scope。`:deep` 共 4 处还原（`.desc-info:deep(.form-card)`、`:deep(.order-card)`、`.product-navbar:deep(.navbar-box)`、`.batch-bar.batch-check:deep(.check)`）。
- 类名命中：product-index 87/87、product-edit 309/309、spec 44/44、search-index 27/27、search-common 16/16。
- 路由命中：product-index 2/2、product-edit 2/2、search-index 3/3、search-common 1/1（spec 无路由字符串）。
- 中文文案命中：spec 15/15、search-index 17/17、search-common 6/6；product-index 83/85、product-edit 249/251，未命中为模板插值拆分串（`已选 … 件`、`…期`）及抽取伪串，人工核对均在新文件中。
- import 全部可解析到文件；template/script/style 标签平衡；无 `<redacted>`、无 `page-stub` 残留于批3五页。

## 遗留项
- 未本地构建（纪律），Vue 编译、easycom 组件名（tig-*、u-switch/u-datetime-picker、format-price、empty-box、loading-box 等）、uView 契约待批8构建实证。
- 静态资源走 `staticResource` CDN 路径，文件本体不在本地，与原产物一致。
- 供应商导入入口、周期交付/多配送方式分支为原产物恒假，照抄保留不可达状态；若后续版本产物开关变化需复核。
- 真机渲染对照（截图逐块）未做，待出包后验收。
