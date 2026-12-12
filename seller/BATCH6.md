# 批6：客服域

完成日期：2026-12-13。范围 10 页全部从占位还原：`message/index`、`message/chat`、`message/detail`、`message/transfer`、`message/productSelect`、`message/orderSelect`、`message/queue`、`im/index`、`im/list`、`im/page`。未本地构建、未推送、未部署。

正本：`~/workspace/tigshop-seller-demo/seller/assets/` 编译产物（pages-message 七 chunk + pages-im 三 chunk，CSS 按 scope id 一一配对）。CSS 机械换算 `rem × 32 = rpx`、去 `data-v-*`、编译形态 `:deep` 还原（共 8 处：chat 图片 2、msg-index `.cs-body :deep(.chat-tab-wrapper)` 1、im-index emoji/van-image 3、im-list hairline emoji 2）；数值、类名、文案、路由、接口参数照抄原产物，不自创功能（全部为原版有）。

## 文件清单（15 个 Vue 文件 + 1 hook + 1 处批1修正）

### message/index（4 scope，拆 3 子组件）
- `src/pages/message/index.vue`（scope 1d549d22）：顶部 tab 横滚（客服 + 系统消息分类，分类名截前 2 字、未读徽标、点击居中滚动 createSelectorQuery 三段测量）、`panel/bg.png` 背景、`data-content-rev="dv-seller-0009"`；onShow 先拉分类（msg/adminMsg/msgTypeArr），再读存储键 `seller:message-initial-msgtype` 直达对应分类（读后删除），否则客服 tab 调子组件 refresh。catId=4 分类的显隐门在原产物为恒真函数（主包 `bf = () => true`），照抄保留 `alwaysTrue`。
- `src/pages/message/components/ServiceConversation.vue`（9a92df15）：会话中/AI 接待中/已结束三子 tab（计数分别为进行中条数、AI total）；客服状态 pill（在线/忙碌/离开，pill 忙碌色 #ff9f0a、弹窗内忙碌点 #ff3b30，照抄不一致）+ 状态弹窗（在线/离开/忙碌序、副文案、gou.svg 勾选）；待接入 pill 跳 queue；AI 列表行内「接入」stop 冒泡走 aiTakeover 后切回会话中并进 chat；普通行未读徽标 99+、转接标签（hasHandoffReason + transferTitle）、预览文案 HTML 剥离与实体还原、AI 预览加「小T：」前缀、时间格式（今天 HH:mm / 今年 MM-DD HH:mm / 跨年 YYYY-MM-DD）；WebSocket 订阅（aiReceptionChange 增删 AI 列表并联动待接入/进行中、aiHandoff 按 shouldNotify 播提示音、aiMessage 更新 AI 行预览、message 更新进行中行并置顶加未读，系统/AI 卡只刷新待接入数）、重连刷新三路；前台状态模块级单例（onAppShow/onAppHide 只注册一次）；expose refresh。
- `src/pages/message/components/MessageCenter.vue`（d3ffbf3b）：系统消息分类筛选 pill + 分类弹窗、全部已读、分页 20 上拉加载、代次防竞态、watch cat/initialMsgType immediate 重置。
- `src/pages/message/components/MsgCell.vue`（86b4a78a）：已读/未读标、类型名、rich-text 正文、有关联订单时「查看详情」stop 跳订单详情、点击标已读（msg/adminMsg/setReaded）。

### message/chat
- `src/pages/message/chat.vue`：自绘头（返回 history.back、标题+AI 接待中状态、右侧更多进 detail）；转接摘要卡（展开/收起文案与折叠态照抄、generating 10 秒后只重试一次）；消息流（queue 卡过滤、5 分钟时间分隔、type=3 系统通知 agentJoined 文案、AI 气泡 bot 样式与头像回退链 extend.aiAvatar→AI 配置头像→空占位、昵称三路、已读/未读仅人工客服消息、文本剥 HTML 后含 [表情] 走 emojiHtml、图片 tig-image preview、商品卡跳 H5 webview、订单卡）；上拉到顶按 firstId 加载更早并恢复滚动位；底部三态（已结束 / AI 接待中接入条 / 输入栏）；工具面板（图片/转接/查看订单/推荐商品 + 条件 AI 帮回，高度公式 66+146×行+32×(行-1)）、表情面板 324rpx；图片手拼上传 galleryPic/uploadImg（头含 Authorization/X-Client-Type/X-ADMIN-TYPE/X-Shop-Id/Secret，照抄）；AI 帮回（生成 30 秒超时取消、previous 去重保留最近 5、依据来源文案、换一条/填入 collapseWhitespace、canAiSuggest 变化自动关闭）；WebSocket（message 播提示音+标已读、aiMessage 静默、aiReceptionChange 被他人接入 toast、aiHandoff 刷摘要、read 全标已读）、重连全量 reload、`im:messageSent` 事件接收选品/选单回流且 onShow 补滚动；恒真 adjust-position、空 keyboardheightchange 处理照抄；`data-view-rev="dv-seller-0011"`。

### message/detail、transfer、productSelect、orderSelect、queue
- `detail.vue`：客户资料（头像回退 common/avatar.jpeg、用户名/昵称、会话来源）、总结/备注各 500 字 blur 自动保存（与已存值比对）、保存按钮；`data-panel-rev="dv-seller-0010"`。
- `transfer.vue`：搜客服（size=9999）、本人行禁用标「（我）」、状态点色、当前接待人数、单选确认转接后 navigateBack delta=2；头像统一取店铺 logo/站点 ico（照抄，不取客服头像）。
- `productSelect.vue`：搜索+分页 20、多选上限 3、逐个 sendMessage custom 商品并 emit `im:messageSent`；`data-panel-rev="dv-seller-0012"`。
- `orderSelect.vue`：按 userId 拉订单（addTime desc）、件数求和回退 items.length、发送 custom 订单卡并 emit；`data-list-rev="dv-seller-0013"`。
- `queue.vue`：待接入列表 onShow 拉 50、排队时长文案（秒/分钟/小时分钟/天小时分钟）、最近两条消息预览、来源标签（PC/H5/小程序/APP）、转接标签、删除确认弹窗、接入走 transfer 接口（仅 conversationId）后进 chat status=1。

### im/index、list、page（旧 IM 系，与 message 系并存照抄）
- `src/pages/im/index.vue` + `components/Emoji.vue`（e068f9b8）：thanos 布局、店铺横幅返回、消息流（in/out/card-type/image-type 类、时间行、type=3 通知、头像背景图、文本/图片/custom 商品订单卡、已读标 type=1）、本地商品卡「发送宝贝」、输入栏（表情/发送/plus 三态）、相册 up-upload afterRead 上传 user/user/uploadImg（仅 Authorization+Secret 头）、表情面板；onLoad 按 shopId 拉店铺、productId 拉商品种本地卡、orderId 拉用户订单并在未发送过时自动发 custom 订单卡；**无 token 时不建连不拉消息**（照抄门控）；WebSocket 直连 `ws(s)://origin/ws?token=&platform=`（WebSocketClient，open/close/error 均为空处理照抄）、message 播提示音、read 标 type=1 已读；商品/订单链接 pc/mobile 两套（pc 开新窗、mobile 跳页、礼品卡 productType=8 分流，链接表在 setup 时以初始 shopId=0 构建照抄）；CSS 变量 8 个（44px 头、安全区、底部高、五张 im 图标）以原 hash 变量名内联绑定；恒真 adjust-position、空 keyboardheightchange、恒假 isOverseas（主包 `DE = () => false`）照抄。
- `src/pages/im/list.vue`：会话列表分页 15、店铺 logo/标题回退站点信息、末条文本剥标签、非文本显示 [类型]、空态文案走 $t、点击进 im/index 带 shopId/conversationId。
- `src/pages/im/page.vue` + `components/ImNav.vue`（1fadc9fe）：自绘导航（全部已读）、系统三入口（订单通知/站内消息/资讯中心，徽标与红点、订单通知点击先标已读）、未读计数定标题「消息(N)」、会话卡（官方标 shopId=0、时间今天/昨天/MM-DD、头像 shop 分支走 staticResource 照抄）、点击未读先 setRead 再带 token 进 im/index；tig-layout 传未声明的 bg-color 属性照抄。

## 批1遗留修正
- `src/utils/imKefu.ts` 的 `transferTitle` 签名与原产物不符：原收 conversation 对象取 `aiName`，批1写成收字符串。本批改为原签名（queue 与 ServiceConversation 两处调用）。
- 新增 `src/hooks/useScrollTop.ts`：原产物 tig-layout chunk 具名导出 u（onPageScroll 记录 scrollTop），im/page 调用且结果未用，照抄补齐。

## 接口
全部走批1 API 定义，无新增端点。实际调用：servant 域（getConversationList、getMessageList、sendMessage、setMessageRead、getWaitServantList、getAiActiveList、aiTakeover、transferConversation、getTransferList、delConversation、getConversationDetail、saveConversationRemark、getServantStatus、modifyServantStatus）、imSocket 域（subscribeImMessage/unsubscribeImMessage、onImReconnect/offImReconnect、getAiSummary、getAiAssistStatus、getAiAssistSuggest/cancelAiAssistSuggest、getAiAvatar）、im 域（getConversationList、getMessageList、sendMessage、setMessageRead）、page 域（getAdminMsgTypeArr、getAdminMsgList、setAdminMsgReaded、setAllAdminMsgReaded、updateOrderMessageRead、updateAllMessageRead、getShopDetailById）、main 域（getUnreadCount、getUserOrderDetail）、product/order 域（getProductList、getProductDetail、getOrderList）；上传两处手拼（galleryPic/uploadImg、user/user/uploadImg）与原产物一致。

## 静态验收（脚本 `/tmp/seller6/verify.py` + `verify2.py`，对照原产物）
- CSS 声明多重集对账：15 个文件逐 scope 比对（选择器+声明，rem→rpx 归一、:deep 解包），**共 1737 条声明，缺失 0、多余 0**；10 个原 CSS 文件全部 15 个 scope 均有映射（msg-index 4 scope、im-index/im-page 各 2 scope 分落子组件）。
- 类名（CSS 类名在模板+脚本中命中）：10 页全部 100%（msg-index 81/81、chat 83/83、detail 17/17、transfer 16/16、productSelect 16/16、orderSelect 16/16、queue 23/23、im-index 82/82、im-list 19/19、im-page 34/34），无死 CSS。
- 路由命中：msg-index 3/3、chat 4/4、queue 1/1、im-index 4/4、im-list 1/1、im-page 4/4（其余页无路由字符串，经 navigate 带参跳入）。
- 中文文案命中（CJK 串提取，含 imKefu/page 共享定义）：msg-index 35/35、chat 37/37、detail 13/13、transfer 11/11、productSelect 12/12、orderSelect 11/11、queue 23/23、im-index 10/10、im-list 2/2、im-page 9/9。
- import 全部可解析到文件；template/script/style 及 view/text 标签平衡、括号平衡；无 `<redacted>`、无 `page-stub` 残留于批6十页（全站仅剩 dataCenter 占位，属批7）；easycom 组件名（tig-layout/popup/image、format-price、empty-box、up-icon/input/upload/loading-icon、u-badge/icon/empty）均在 pages.json easycom 规则覆盖内。

## 遗留项
- 未本地构建（纪律），Vue 编译、easycom 组件名、uView 契约（up-input/up-upload/u-badge 等）、WebSocket 实连待批8构建与真机实证。
- 静态资源走 `staticResource` CDN 路径（im/*.png|svg、common/avatar.jpeg、panel/bg.png 等），文件本体不在本地，与原产物一致；表情图走 oss.tigshop.com 外链照抄。
- 恒真/恒假/空处理三类原产物形态照抄保留：msg-index catId=4 恒真门、chat 与 im/index 恒真 adjust-position 及空 keyboardheightchange、im/index 恒假 isOverseas 与空 socket open/close/error；若后续版本产物变化需复核。
- 真机渲染对照（截图逐块）未做，待出包后验收。
