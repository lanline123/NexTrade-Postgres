# 批2：登录与壳 — 完成记录

7 页从占位还原为完整页面。未本地构建、未推送、未部署。数值照抄原产物：CSS 由原配对 CSS 机械换算（rem×32=rpx、去 data-v，两处原 `:deep` 选择器按编译形态还原为 `:deep(...)`），文案/接口/跳转/存储键逐项对照原 chunk。

## 每页文件

- **login** `src/pages/login/index.vue`（壳：onLoad 收 loginType/url/code、url 存 `URL` 键；onShow 已登录判定——有 token 且 identity_ready 或 shopId 已置则 reLaunch 工作台、否则 redirectTo 选店，未登录才显示登录表单）+ 内嵌四件套 `src/pages/login/components/`：
  - `BaseLogin.vue`：密码/验证码双 tab（切换清手机号/验证码/verifyToken）、预填演示账号 demo/demo123（原产物即如此，照抄）、密码显隐（open-eye/close-eye.svg）、+86 前缀、协议勾选与三协议（用户服务/隐私/售后，termsOfServiceShow 强制置 1）、协议正文底部弹窗（rich-text，70vh）、未勾选提交弹 tig-confirm「同意并登录」、登录先 createCsrf 再 signin（X-CSRF-Token 头）、成功 setToken/setAdminType 后 redirectTo selectShop、错误码 1002 弹滑块验证、其余 code>0 toast 并清验证码；shopName 由 getAdmin 下发（缺省 Tigshop）。
  - `VerifySlide.vue`：滑块拼图（captcha/check 两接口、pointJson 与 verifyToken 经 secretKey AES-ECB 加密、触摸+鼠标拖动、四色主题 active/success/error/default、成功「x.xxs验证成功」1s 后 close+success、失败刷新、refresh 暴露、350ms 后量 verify-bar-area 矩形）。
  - `Verify.vue`：tig-popup 居中壳（mask-click=false、宽=imgSize.width、padding 10rpx 30rpx），标题「请完成安全验证」，expose show，close 时刷新滑块。
  - `VerificationCode.vue`：获取验证码（btnType button=text 两形态、up-code 60s、未同意协议先报错、手机/邮箱格式校验含 isOpenMobileAreaCode 分支、先过滑块再 sendMobileCode、verifyTokenData 回写）。
- **selectShop** `src/pages/login/selectShop.vue`：状态栏占位、返回（clear 后 reLaunch 登录）、手机号脱敏（1[3-9] 十一位 → 前3****后4）、getMyShop(sortField=lastLoginTime) 过滤 shopType 1/2、平台管理后台项（adminType=admin 时）、店铺/门店标签、只有一个可进入工作台时自动进入、进入时写 identity_ready=1 并拉 getUserInfo/fetchAuthority/getAdminBaseData 后 reLaunch 工作台、空态「您还没有已绑定的店铺～」+返回登录。原 chunk 中恒真函数 HE() 的无副作用调用未保留。
- **index 工作台** `src/pages/index/index.vue`：tig-layout need-safe-top、panel/bg.png 全屏背景、ShopHeaderBar（加号菜单/开抽屉）、consoleManage 权限门内三指标（支付金额/买家数/订单数+昨日）与待办四项（待付款/待发货/待售后/待回复，分别写 order-initial-tab/status 存储键跳订单页或 openAdminPath 评价/留言）、消息条（homeSummary 最新消息+未读角标 99+，点击写 message-initial-msgtype 跳消息页）、基础功能宫格（pinned 过滤自建/核销/权限后最多 7 个+「全部」，发布商品开 ProductTypePicker、订单/售后写 tab 键、adminPath 走 SSO webview、无路径 toast「功能开发中」）、加号菜单（发商品/扫一扫/优惠券/我的店铺，过滤条件照抄——「扫一扫」被恒排除不可达）、ProductTypePicker 确认跳商品编辑 act=add、ShopSwitchDrawer。onShow 拉 pinned/shopInfo/storeSetting/panel/消息摘要。
- **allFunctions** `src/pages/allFunctions/index.vue`：page-meta 拖拽时 overflow hidden、tig-layout 标题「全部功能」、首页展示条（非编辑态图标叠排/暂未添加）、编辑态宫格（减号移除、最多 7 个、长按拖动排序含幽灵跟随/格位命中/松手重排且不可见 key 尾随/拖后 400ms 点击守卫/震动/锁 body 滚动）、五分组宫格（商品/交易/营销/发货/其它，权限+自建+核销过滤，编辑态加减号、非编辑态 NEW 角标）、编辑底栏取消/完成（savePinned+保存成功 toast）、anchor 参数锚点滚动（80ms 后 pageScrollTo #group-*，duration 280 offsetTop -20）、发布商品开类型选择器。
- **user** `src/pages/user/index.vue`：原产物占位页照抄——「我的」导航、商家账号卡（登录后查看店铺信息）、菜单四项（店铺信息/客服消息/账号安全/设置）无点击处理。
- **404** `src/pages/404.vue`：tig-layout 内 common/404.png、文案 $t、返回上一页（history.back）/返回首页（navigate 工具跳工作台）双 tig-button 各 50% 宽。
- **webview** `src/pages/webviewPage/index.vue`：onLoad 收 url/title（decodeURIComponent，title 同步导航栏标题，缺省「详情」）、自绘 44px 头（返回箭头+标题省略）、iframe 全高、postMessage 约定（source=tigshop-seller-webview、action=navigateBack）触发 navigateBack；原 CSS 中未用的 .service 类一并保留。

## 批1 件小修

- `src/api/page.ts` getCaptcha 补 params 形参（原 VerifySlide 内联调用带 captchaType，批1 归档时漏参）；其余接口均直接复用批1 API 模块（signin/createCsrf/sendMobileCode/getAdminConfig/getLoginProtocol/getLoginProtocolContent/getMyShop/getPanelIndex/getAdminMsgHomeSummary/checkCaptcha）。

## 对照验收（静态脚本，未构建）

- CSS 声明逐条对账：login 367 条、selectShop 74、index 134、allFunctions 125、user 44、404 18、webview 37，与原配对 CSS 换算后多重集完全一致（缺失 0、多余 0）。
- 类名覆盖：原 chunk 中 class 字符串 login 51/selectShop 25/index 34/allFunctions 29/user 12/404 4/webview 6，全部在新页出现；路由字符串全部命中。
- 中文文案：逐页抽取原 chunk 中文串比对，仅差模板首尾空格（Vue 空白压缩后等价），无缺失文案。
- `@/` 与相对 import 全部可解析；括号平衡；无 `<redacted>` 残留。
- 接口清单：本批新用端点 11 个（captcha/check/signin/csrf/sendMobileCode/getAdmin/getLoginProtocol/getLoginProtocolContent/myShop/panel-index/homeSummary）均走批1 已登记定义，无新增端点。

## 遗留项

- 未构建验证（纪律禁止本地构建）：defineModel（loginType）、page-meta、up-code/up-transition、tig-popup/tig-confirm 的 v-model 与 expose 契约按批1 件与 uView easycom 静态核对，待批8 全量构建时实证。
- 静态资源均为 staticResource CDN 路径（login-bg2/open-eye/close-eye/panel/* 等），与原产物一致，文件本体不在本地。
- login 预填 demo/demo123 为原产物行为，照抄未改；上线前是否去除待用户定。
- selectShop 恒真函数 HE() 调用、VerifySlide 中未使用的空 ref 赋值未保留（无副作用）。
