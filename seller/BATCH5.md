# 批5：营销与设置

完成日期：2026-12-13。范围 8 页全部从占位还原：`marketing/index`、`coupon/list`、`coupon/edit`、`shippingTemplate/list`、`shippingTemplate/edit`、`shippingTemplate/freight`、`address/list`、`address/edit`。未本地构建、未推送、未部署。

正本：`~/workspace/tigshop-seller-demo/seller/assets/` 编译产物（pages-marketing/coupon/shippingTemplate/address 八 chunk）。CSS 机械换算 `rem × 32 = rpx`、去 `data-v-*`、编译形态 `:deep` 还原；数值、类名、文案、路由、接口参数照抄原产物，不自创功能（全部为原版有）。

## 批1遗留处置：coupon 图标静态前缀（已定性）

coupon/list 的 TypePicker 与 coupon/edit 类型行均为 `staticResource("promotion/" + icon)`（成功图同理 `promotion/success2.png`），即 CDN 前缀 `https://cdn.tigshop.com/seller/promotion/coupon-*.png`。`src/api/coupon.ts` 中 couponTypes 的 icon 保持相对文件名照抄，注释已更新为定性结论；两处使用点按原产物拼接 `promotion/`。

## 文件清单（10 个 Vue 文件）

### marketing/index
- `src/pages/marketing/index.vue`（navbar 用批1共享壳，fixed/100rpx/#fff）
- 菜单组「营销」按 hasFuncAuth 过滤；卡片标签按序轮换（转化/推广/客单/拉新/复购，含原产物未使用的 color 值照抄、标签色走 CSS 固定值）；描述文案映射 9 项 + 缺省「点击进入活动管理」；点击分流 path 跳转 / adminPath 走 openAdminPath / 否则 toast「功能开发中」；「营销工具」头点击跳 allFunctions 带 anchor=marketing。

### coupon/list + TypePicker
- `src/pages/coupon/list.vue`、`src/pages/coupon/components/TypePicker.vue`（原 chunk 内嵌组件，scope 独立）
- 三 tab（进行中/待生效/已失效，status 1/2/3，计数 statusCount）、分页 size=10、上拉加载、onShow 重置刷新；卡面折扣/满减两形态、门槛文案（无门槛/满X可用）、类型标签推导（新人/会员专享 + 满减/折扣/无门槛券）与 tag-orange/tag-blue 判定照抄；删除走 tig-confirm 确认；编辑/创建跳 coupon/edit（act=detail/add + couponType/isNewUser）；`data-list-rev="dv-seller-0007"`。
- TypePicker：tig-popup 底部弹窗、六类型图标（promotion/ 前缀）/标题/描述、选中 emit select 并关弹窗。

### coupon/edit
- `src/pages/coupon/edit.vue`
- 类型行（图标+标题，matchCouponType 推导）；适用商品（全部/部分，sendRange 0/3，切回全部清已选，部分时 tig-select-product 多选）；名称 60 字；用券时间固定时间段/领券后生效（sendType 1/0），固定段走日期范围弹窗 + u-datetime-picker 双选（关闭后 400ms 防误触重开照抄）、领券后 delayDay/useDay 输入；优惠内容满减/折扣两套 reduceType 选项、门槛金额 + 元/件单位切换（couponUnit）、减/打金额、折扣券优惠上限（0 无限制提示）；发放总量默认 1000、每人限领（新人禁用固定 1 + 提示）；会员专享等级 chips（config 接口 rankList/list/records 三形态兼容）；公开展示 u-switch（主题色 --general）；券适用说明 200 字；校验顺序与文案照抄（名称→时间→门槛→金额/折扣 0-10→总量→限领非负→会员等级→适用商品）；提交 payload 字段归一（reduceType=2 门槛归零、满减/折扣互清、limitNum 新人固定 1、sendRangeData/limitUserRank 按条件清空）；新建成功整页成功态（promotion/success2.png、返回首页/继续创建重置表单）、编辑保存 toast 后 600ms 返回（无历史 redirectTo coupon/list）；detail 回填归一（couponType/reduceType/couponUnit/sendType/sendRange/isNewUser 推导、sendRangeData 对象取 productId/id）；新建默认用券时间为当前起 7 天（604800000ms）；`data-form-rev="dv-seller-0008"`。

### shippingTemplate/list
- `src/pages/shippingTemplate/list.vue`
- 搜索框（keyword，confirm/按钮触发重置查询）、分页 size=10、上拉加载、onShow 刷新；卡面默认标/名称/编辑图标、计价方式与是否包邮文案；设为默认确认弹窗（文案含模版名）、删除（默认模版拦截 toast「默认模版不可删除」+ 确认弹窗）；整卡与编辑图标跳 edit act=detail、底栏新建 act=add；`data-list-rev="dv-seller-0014"`。

### shippingTemplate/edit
- `src/pages/shippingTemplate/edit.vue`
- 标题新建/修改运费模版动态；模版名称 30 字、发货时间 picker 弹窗（20 档选项照抄、点选即关）、是否默认 u-switch、是否包邮、计价方式（编辑态禁用）、运送方式行（已配置/去配置判定：默认规则 startNumber>0 或有地区规则）经 freightBridge 传参跳 freight；校验（名称、非包邮时默认运费 start/addNumber>0、逐条地区规则地区与数值完整性，文案照抄）；payload 组装 shippingTplInfo 单运送方式（isChecked=1、defaultTplInfo/areaTplInfo、价格空值归 "0"、regionData 透传）；保存 toast 后 600ms 返回（无历史 redirectTo list）；detail 回填（取首个含 defaultTplInfo 的 info）；原产物未使用的计价单位 computed（件/kg）照抄保留；`data-form-rev="dv-seller-0015"`。

### shippingTemplate/freight + SelectAreaRegion
- `src/pages/shippingTemplate/freight.vue`、`src/pages/shippingTemplate/components/SelectAreaRegion.vue`（原 chunk 内嵌组件，scope 独立）
- 数据源为 freightBridge 传入对象（与 edit 页 form 的 defaultRule/areaRules 同引用、直接回写），无桥数据 onLoad 返回（无历史 redirectTo list）；默认运费（首件/续件/满额免邮）+ 指定地区规则增删；按件/按重量标签与输入类型切换（件数/重量、件内/kg内、件/kg、number/digit）；原生 input 数值清洗照抄（整数去非数字并归一、金额小数清洗含 "."→"0." 等边界）；完成校验逐条地区已选后 navigateBack；`data-form-rev="dv-seller-0016"`。
- SelectAreaRegion：地区树接口 + `region_tree_cache` 本地缓存（24h 有效、失效先删后拉、写缓存容错）；树形展开/收起（缩进 32+32×depth rpx）、勾选父级自动清子级已选、祖先已选时子级禁用、其它规则已占地区（disabledLastIds）禁用；已选汇总行；打开时按 modelPaths 回显（索引命中用树内路径/名称、未命中用传入路径/名称）；确定 emit areaRegions（路径数组）/areaRegionNames 并关弹窗，关闭清展开态。

### address/list、address/edit
- `src/pages/address/list.vue`、`src/pages/address/edit.vue`
- 双数据源按 adminType 分流照抄：admin 走 setting/config/shippingSettings（send/receive 前缀字段拆分），shop 走 merchant/shop/currentDetail 的 shipInfo/receiveInfo；"0"/空值归一为空串、省市区空格拼接过滤。
- list：默认发货/收货两卡（名称未设置、手机号、地区、详细地址、空态文案、默认标行）、整卡/编辑图标跳 edit 带 type、onShow 加载 + `refreshData` 事件监听/卸载解绑；`data-list-rev="dv-seller-0001"`。
- edit：标题编辑发货/收货地址动态，六字段（发货人/收货人、联系方式、发货地/收货地省/市/地区、详细地址 textarea 120 字 auto-height），必填校验顺序与文案照抄；保存 admin 走 saveShipping（原设置对象展开 + 当前类型字段覆写）、shop 走 merchant/shop/setting（原详情展开 + shipInfo/receiveInfo）；成功 toast 后 600ms emit `refreshData` 并返回（无历史则停留，照抄原产物无 redirect 兜底）；`data-form-rev="dv-seller-0002"`。

## 接口
全部走批1 API 定义，无新增端点。实际调用：coupon 域（getCouponList、getCouponDetail、createCoupon、updateCoupon、delCoupon、getCouponConfig）、shippingTpl 域（getShippingTplList、getShippingTplDetail、createShippingTpl、updateShippingTpl、delShippingTpl、setDefaultShippingTpl）、baseLogistics（getShippingSettings、saveShipping）、main（getCurrentShopDetail、saveShopSetting）、page（getAllRegionTree）。

## 静态验收（脚本 `/tmp/seller5/verify.py`，对照原产物）
- CSS 声明多重集对账：10 个文件逐 scope 比对（选择器+声明，rem→rpx 归一、:deep 解包），**共 864 条声明，缺失 0、多余 0**；8 个原 CSS 文件全部 scope 均有映射（coupon-list/freight 各含子组件 scope，分别落 TypePicker/SelectAreaRegion）。`:deep` 还原 1 处（marketing `.marketing-navbar :deep(.navbar-box)`）。
- 类名（CSS 类名在模板+脚本中命中）：marketing 17/19、coupon-list 41/41、coupon-edit 42/43、ship-list 24/24、ship-edit 20/20、freight 43/44、addr-list 14/14、addr-edit 13/15；未命中均为原产物死 CSS（section-arrow、success-check、sar-tip.sm、address/edit 的 row-arrow/row-value 在原 JS 中同样未使用，CSS 照抄保留），marketing 的 navbar-box 为 :deep 目标（批1 Navbar 共享件内）。
- 路由命中：marketing 1/1、coupon-list 1/1、coupon-edit 1/1、ship-list 1/1、ship-edit 2/2、freight 1/1、addr-list 1/1（addr-edit 无路由字符串，经 navigate 带 type 跳入）。
- 中文文案命中（原 JS 字符串字面量，含菜单/couponTypes 共享定义）：marketing 18/18、coupon-list 28/28、coupon-edit 61/61、ship-list 26/26、ship-edit 48/48、freight 33/33、addr-list 6/6、addr-edit 21/21。
- import 全部可解析到文件；template/script/style 及 view/text 标签平衡、括号平衡；无 `<redacted>`、无 `page-stub` 残留于批5八页；easycom 组件名（tig-layout/button2/confirm/input/radio/popup/select-product、u-switch、u-datetime-picker、loading-box、empty-box）均在 pages.json easycom 规则覆盖内。

## 遗留项
- 未本地构建（纪律），Vue 编译、easycom 组件名、uView 契约（u-switch/u-datetime-picker）待批8构建实证。
- 静态资源走 `staticResource` CDN 路径（promotion/coupon-*.png、promotion/success2.png、panel/*.png 等），文件本体不在本地，与原产物一致。
- marketing 卡片标签 color 值原产物定义未用、ship-edit 计价单位 computed 未用、数处死 CSS 类名，均照抄保留；若后续版本产物变化需复核。
- 真机渲染对照（截图逐块）未做，待出包后验收。
