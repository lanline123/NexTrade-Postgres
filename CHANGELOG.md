## 2027-01-01 补建 pay_outbox_event 表【我方新增】

- 建表脚本 rust/deploy/pg/2026-12-10_pay_outbox_event.sql 未进编号迁移，shop 迁站漏执行，支付 outbox worker 每 5 秒报缺表走降级（支付不中断，但无重试/幂等保护）。
- 修复：新增编号迁移 107_pay_outbox_event.sql 幂等补建（表+三索引，结构与原脚本一致），shop 执行登记、属主 nextrade。

## 2027-01-01 SKU 库存显示策略默认值修复【我方新增】

- f490149b 新增 showSkuStock 默认 2（自动），但 get_int 对缺失配置回 Some(0)，unwrap_or(2) 永不触发，check-rust 一测红且未配置时实际下发 0（隐藏）。
- 修复：showSkuStock/isGuestLikeGoods/autoRedirect 三处非零默认值改按 raw 缺失判定，配置存在（含 0）原样保留。

## 2027-01-01 电子卡券多行粘贴导入【我方新增】

- 用户看预览批准：admin 电子卡券「查看卡列表」工具行新增「多行粘贴导入」切换按钮，点击切多行模式、再点切回文件/单条模式。
- 多行编辑框粘贴自动拆分一行一条：行内 Tab/逗号/分号/竖线/----/空格分隔卡券名称与密码，单段同时作名称与密码（自动补齐），空行跳过，分隔符一侧为空或本次粘贴内重复标有误；实时显示可导入/自动补齐/有误/空行跳过条数与拆分预览（密码可显隐）。
- 导入复用现有单条创建接口逐条导入（批量导入接口只收 .xlsx），成功进卡列表并刷新，失败行留在编辑框改好可再导入；无后端改动、无迁移。

## 2027-01-01 后厨端点权限登记【我方新增】

- 后厨笔（0cfa29ea）新增 5 条 admin 端点未登记权限，check-rust 的 all_protected_routes_registered 测试红。
- 修复：supplemental_permissions.rs 手工补登记 recipes/workspace/item/operate/saveRecipes 五条，权限 kitchenManage 与既有 board 一致（未全量重跑生成器，避免其余端点权限名漂移）。

## 2027-01-01 迁移 105 时间口径修复【我方新增】

- 后厨笔（0cfa29ea）的迁移 105 kitchen_event.created_at、kitchen_cancelled.recorded_at 用 timestamptz，违反全站 bigint Unix 秒规范，check-rust 的 Migration time-column lint 红。
- 修复：迁移 105 与安装基线 baseline.sql 两列改 bigint（默认 extract(epoch from now())::bigint）；production.rs 日志时间改 to_timestamp(created_at) 输出，语义不变。shop 库已按旧口径执行的两列同步 ALTER 为 bigint 并更新登记 sha。
- 同类 sweep：本批新增时间列仅此两列，无残留。

## 2026-12-31 迁移 104 时间口径修复【我方新增】

- 商品预售/工作台笔（c9f59f72/c3cf6f4c）的迁移 104 product_presale.deposit_start_time/deposit_end_time 用 integer，违反全站 bigint Unix 秒规范，check-rust 的 Migration time-column lint 红、后端与迁移 102-104 部署被拦（admin/H5 已先行上线）。
- 修复：迁移 104 与安装基线 baseline.sql 两列改 bigint（manifest 产物 bytes/sha256 同步）；ProductPresale 实体与 PresaleSettings 的两字段 Option<i32> 改 Option<i64>，accepts_deposit 改收 i64（trade/check 改 now_seconds()、trade/order 传 i64::from(now_ts)），预售校验与尾款/发货日期比较处做 i64 转换，语义不变；repo SELECT/bind 随字段类型自动一致。
- 同类 sweep：迁移 102（supplier_ids integer[]）/103（transparent_pic_url text）无时间列；本批新增时间列仅此两列，无残留。前端 depositStartTime/depositEndTime 本就是 number，无需改。

## 2026-12-30 MCP 设置/导购配置页去掉框架标题行【我方新增】

- 用户令：admin ?page=aiMcpSettings 左上角「MCP 设置」与 ?page=aiGuideSettings 左上角「导购配置」为框架 AdminLayout 自动渲染的标题行，去掉。
- 修复：aiMcpSettings、aiGuideSettings 加入框架 HIDE_PAGE_TITLE_PAGES 隐藏名单（与 kefuHistoryList、素材中心等先例同机制），菜单名与页签标题不受影响；页面无依赖标题行占位的高度公式，无需调整 calc。
- 同类 sweep：只改这两页，aiMcpManage 等同组件入口未动。

## 2026-12-30 迁移 101 时间口径修复【我方新增】

- 商品问答笔的迁移 101 product_qa.created_at 用 timestamptz，违反全站 bigint Unix 秒规范，check-rust 的 Migration time-column lint 红、后端部署被拦，问大家等新接口未上线。
- 修复：迁移 101 与安装基线 baseline.sql 该列改 bigint（默认 extract(epoch from now())::bigint）；product_qa.rs 列表时间格式化改 to_timestamp(created_at)，语义不变。
- 同类 sweep：迁移 100 无时间列；本批新增 timestamptz 仅此一列，无残留。

## 2026-12-29 迁移 099 时间口径修复【我方新增】

- 游客购买笔 05007020 的迁移 099 三个时间列（guest_cart_session.expires_at、guest_order_grant.expires_at、guest_request_limit.reset_at）用 timestamptz，违反全站 bigint Unix 秒规范，check-rust 的 Migration time-column lint 红、后端部署被拦，游客查单接口未上线。
- 修复：迁移 099 与安装基线 baseline.sql 三列改 bigint；guest.rs 与 scheduler.rs 全部读写由 now()/interval 改 extract(epoch from now())::bigint 加秒数偏移（1 分钟=60、1 小时=3600、7 天=7*86400、清理宽限 86400），语义不变。
- 同类 sweep：该笔新增时间列仅此三列，代码中 guest 表 now() 比较共 9 处全改，无残留。

## 2026-12-28 客服历史会话页去掉框架标题行【我方新增】

- 用户确认预览方案 A：左上角「历史会话列表」为框架 AdminLayout 自动渲染的标题行（占 40px），页面身份已由页签与框内「会话列表」表明，独立标题行多余。
- 修复：kefuHistoryList 加入框架 HIDE_PAGE_TITLE_PAGES 隐藏名单（与 dashboard、素材中心等先例同机制），菜单名与页签标题不受影响；.kh-history 高度公式由 calc(100dvh - 156px) 改为 calc(100dvh - 116px)，省出的 40px 并入会话框高度，一屏多看约一行消息。
- 同类 sweep：标题行由框架统一渲染，隐藏名单为唯一判定处，无其它页面同需处理。

## 2026-12-27 H5 构建红修复（shared/memberServices 纳入 Taro compile.include）【我方新增】

- a2059b59 新增 shared/memberServices.ts 供 admin 与 H5 共用我的服务口径，H5 myService/myServiceV2 引用它；但 uniapp-react/config/index.ts 的 mini/h5 compile.include 只枚举既有 shared 子目录、未含该文件，源码根外的 TS 未经 Babel 转译，frontend-pr-checks 的 Build H5 与 build-h5 均红（typecheck 与 admin 绿），H5 未能部署。
- 修复：mini 与 h5 两处 compile.include 均补 shared/memberServices.ts，不改业务逻辑、不弱化检查。
- 同类 sweep：uniapp-react 全部 shared 引用逐一核对，其余（splash-ad/product-a2/goods-showcase/star-picks/promo-trio/aurora-header/search-page）均已在 include 内，仅 memberServices 一处漏。

## 2026-12-27 check-rust 测试红修复（退款分发表征断言同步 gateway_family）【我方新增】

- 支付笔 1018fc2e 把 yeepay/yunpay 退款分发由字面 matches!(other, "yeepay" | "yunpay") 重构为 gateway_family(other).is_some()，子渠道（yeepayAlipay/yeepayWechat/yunpayAlipay/yunpayWechat/yunpayYunshanfu）归一主渠道配置后走通用退款，行为保留且覆盖扩大；refund_characterization 的源码断言仍钉旧字面臂，Cargo Test 红、后端部署被拦。
- 修复：断言同步为 gateway_family(other).is_some()，不弱化——通用退款落点与未知渠道报错断言保留。另加根目录 ci-logs 符号链接指向 rust/ci-logs，修复 check-rust 日志 artifact 路径对不上（workflow 上传 ci-logs/、日志实际写 rust/ci-logs），失败日志可取。
- 同类 sweep：全仓旧字面 matches!(other, "yeepay" | "yunpay") 断言仅此一处；routes/payment/paylog.rs 的同名臂是回调分发实现、非断言，未动。

## 2026-12-25 商品列表行内改库存报错修复【原版有】

- 用户报 admin 商品列表直接改库存报「参数校验失败: 不支持的字段: productStock」。根因：后端 updateField 字段白名单（product_field_column）漏 productStock，多规格 field=productSku 数组分支亦未实现，两条行内改库存路径（原版 ProductStockPop）都走不通。
- 修复：白名单补 productStock→product_stock；update_field 新增 productStock 标量分支（非负整数校验）与 productSku 数组分支（逐规格带 product_id 守卫更新 sku_stock，汇总启用规格库存回写 product_stock）；仓储新增 update_sku_stock_scoped。
- 同类 sweep：全仓 /product/product/updateField 调用仅 Products.tsx（productSku/productStock/productStatus/sortOrder）与 VendorProducts.tsx（productStatus）两处，后两字段白名单原本就有，无其它漏接。

## 2026-12-25 搜索历史两行真删旧、猜你想搜千人千面【我方新增】

- 用户模型：搜索历史最多两行，按当前屏幕宽度实测排版（词长自适应），超出两行的最旧记录真删本地存储，去掉折叠/展开按钮；猜你想搜非固定词表，手配词优先、个人历史相关、全站热词、新品词依次补齐，不与已显示历史重复、同词只出现一次，无历史靠手配+热词兜底。
- 前台：SearchPageView 实测标签行高保留前两行并回调真删（测量前隐藏防闪、量不到全显不误删、宽度变化重测、预览只截断不删）；搜索提交上报热词统计；进入普通模式拉推荐层与手配合并去重。搜索框页（pageType=10）与搜索页（pageType=6）共用同一整页组件与本地历史，同口径生效；简版模式（门店/店铺/回调）历史呈现不变、同样上报热词。
- 后端：迁移 097 新表 search_keyword_stat 只存聚合词与计数、不绑用户；新增 POST /api/search/searchGuess/record（上报）与 /recommend（个人联想→全站热词→新品词合并去重排除历史）；表不存在时容错不 500。编辑器新增个人/热词/新品三来源开关，手配词保留优先展示，折叠条数设置移除（historyCount 字段保留兼容不再使用）。

## 2026-12-25 搜索历史两行真删与猜你想搜千人千面【我方新增】

- 搜索历史口径改为最多两行：整页按当前屏幕宽度实测标签排版（词长自适应），超出两行的最旧词真删本地存储，去掉折叠/展开按钮与装修「折叠显示」条数设置（historyCount 字段保留兼容存量数据、不再使用）；存储暂存上限放宽到 20 防爆，两行 trim 为真上限。编辑器预览同样实测只显前两行、不删示例词。
- 猜你想搜三层：装修手配词优先，其后个人历史相关→全站热词→新品词（后端 search/searchGuess/recommend 按此序返回、已排除历史并去重，前台合并再去重且不与已显示历史重复，同词只出现一次；无历史靠手配+热词兜底）。装修新增三来源开关（默认开），手配词列表文案改为优先展示说明；刷新轮换分批与眼睛隐藏保留。预览只显手配示例层。
- 真实搜索提交（含简版模式）经 search/searchGuess/record 上报供全站热词统计，fire-and-forget 失败静默；普通模式进入拉 recommend，失败静默只用手配词。

## 2026-12-25 H5 底部栏残留修复（同步路由判定）【我方新增】

- 用户报进搜索框页底部固定栏还在、刷新才消失。根因：底部栏显隐/高亮读全局 store currRoute，靠各页 useSyncCurrRoute 在 effect 同步，搜索页/结果页等漏接，从 tab 页进入读到上一页残留路由误判为 tab 页、底部栏整段残留；刷新后 store 初值为空才消失。
- 方案 A（结构性）：useTabbarDerived 同步取 useRouter().path 归一化判定是否命中底部导航链接，首帧即正确，store 仅作无路由上下文兜底；TigLayout 挂载与 TigTabbar 高亮共用同一派生值，安全区占位逻辑不变。商家把底部导航某项配成搜索页时仍正常显示并高亮。
- 全仓 sweep：443 个页面 tsx 中 132 个用 TigLayout，13 处未接 useSyncCurrRoute/usePageGuards（搜索/结果/图片搜索、订单礼品领取/线下付款、商品评论/咨询、用户礼品、登录子组件与装修预览等），方案 A 下全部被治好、无需逐页补接。

## 2026-12-25 搜索框页空白修复与默认页种子【我方新增】

- 用户报搜索框页（pageType=10）编辑器什么都看不见、装修管理列表无条目。根因两处：新建注入的固定模块 make() 漏 isShow:true，H5 预览判不可见画布整页空白；97016ae9 只落代码没落数据，库里无 page_type=10 记录、无默认页。
- admin normalize.ts：搜索框页 make() 补 isShow:true；ensureFixedModules 对存量固定模块缺 isShow 时回写可见（显式 false 不覆盖）。同类 sweep：固定模块注入共 2 处（搜索框页、会员中心 fixedFunctionalArea），会员中心原本已带 isShow:true，无其它漏写。
- 新增迁移 096_seed_search_box_page.sql：幂等种子默认搜索框页（decorate_type=1、page_type=10、is_home=1、searchPage 默认配置与 shared/search-page/model 同源），已有平台默认语言记录则跳过，所有客户实例升级即有。

## 2026-12-25 后端 Rust 工具链钉版升级 1.101.0【我方新增】

- rust/crates/rust-toolchain.toml 由 channel="stable" 浮动改为钉 "1.101.0"（2026-12-24 发布），CI 与本地同版，不再随 stable 漂移；workflow 的 dtolnay/rust-toolchain@stable 只装 stable 底座，实际编译由 toolchain 文件决定。
- 启用 1.101 稳定的 Cargo trim-paths="all"（release/release-ci/staging 三个 profile）：二进制不再内嵌构建机绝对路径，可复现构建与隐私更好，功能无变化。

## 2026-12-25 H5 搜索页小米式改造、装修新增「搜索」页签与整页搜索模块【我方新增】

- 用户要求搜索页照小米式样：大圆角橙边搜索卡（吸顶常驻、Ai 搜索开关、橙色搜索钮）、搜索历史、猜你想搜（角标/刷新/隐藏）、轮播图横幅、榜单页签+10 名榜单（1-3 彩色徽标、4-10 灰徽标）、底部 AI 悬浮钮；AI 一起接通，横幅为轮播图。
- H5 装修 pageType=6 新增「搜索」页签与整页模块 searchPage（与搜索结果 mobileSearchResult 互补共存、各自单例），可配占位热词、AI 默认态、猜词与角标、轮播图、榜单页签与来源（销量/热销/新品/精品/手动选品）、各区块显隐与主题色；共享模型 shared/search-page/model 单一源。无装修数据时前台 defaults 兜底完整页面；门店聚合/店铺内/回调模式保留原简版。
- AI 接通：开关开提交带问题进 AI 导购自动发送（未登录登录后补发），底部钮进 AI 导购（语音在导购页内）；输入联想接现有 searchGuess。零后端、零迁移。

## 2026-12-24 H5 编辑器模块库按功能分类、拾光好物改名、商品A1 移除【我方新增口径调整】

- 用户裁定：H5 编辑器模块库取消基础/高级分档，只按功能分类。首页模块分 7 组：商品（13）/营销活动（10）/图文广告（11）/导航搜索（11）/公告标题（6）/店铺（1）/辅助（2），共 54 个模块恰各进一组；中央映射在 contract/constants.ts（FUNCTION_GROUP_TYPES，组内序即展示序），模块库改为单页签「模块库」+ 7 个功能折叠组。会员中心/分类中心/商品详情/登录页/搜索页保留上下文专属过滤与组名；模块 url 契约字段不动，活动页与店铺账号原可见范围（原基础+营销+直播+点单卡片/门店导航/首焦轮播A2 豁免）由旧分组内部标记继续实现，不因重组扩大或缩小。
- 「拾光好物（商品A2）」改名「拾光好物」（模块 label 与中英 i18n）。
- 商品A1 彻底移除：admin 编辑器模块（注册/图标/演示填充/默认值）与 H5 前台渲染器（注册/店铺白名单/shopId 名单）整删，5 个内置模板中的商品A1 换为拾光好物，相关注释与购买按钮生效范围文案同步去掉该模块；存量页面若含该 type，编辑器与前台均按未注册类型处理（不渲染），需手动替换。未部署。

## 2026-12-24 素材中心选图弹窗点击缩放修复【我方新增口径调整】

- 用户报：从素材中心选择图片弹窗中，点击图片整个区域会缩放一下。根因：已选托盘条件渲染，首次选中插入约 73px 挤压图片网格区，滚动条出现/消失改变列宽重排；选中态 transform:none 还使卡片点击回落 2px。
- 修复：托盘常驻固定高度占位（未选显示空状态提示）、网格区 scrollbar-gutter: stable 稳定滚动条占位、选中态保留 hover 上浮。共享选图弹窗一处修复全部入口生效，只动 admin。

## 2026-12-24 H5 编辑器页面标题重复渲染修复【我方新增模拟件去除】

- 用户报：H5 编辑器画布出现两条相同页面标题。根因：编辑器 PageHeaderPreview 模拟件渲染 pageModule.title，画布 iframe 真实前台 DecorateModules 又渲染 navbar 标题；兼容画布移除后模拟件未撤，两层重复（前台现网只渲染一次、无此问题）。
- 修复：模拟件只保留手机状态栏框（page_header.png 只露状态栏一截、高度 89→44px），标题/标题栏背景/沉浸式/会员顶部背景模拟逻辑一并清理，标题只由真实前台 navbar 渲染，与前台一致；点状态栏与点标题栏进页面设置的覆盖层保留。PC 编辑器同类核查无模拟标题。只动 admin。

## 2026-12-24 选择链接抽屉商品不限类型【我方新增限制去除】

- 用户报：选择链接右侧抽屉「商品详情页」只有一个商品。根因 LinkPicker 请求 /product/product/list 写死 productType: 1（普通商品），卡密/虚拟等类型商品被过滤（生产库 3 件中 2 件卡密被挡）。删掉该参数，全部类型商品可链接；同类 sweep：PcDecorateEditor 现行版已无此限制，SupplyChainSupplierPages 货源绑商品限普通商品为有意保留，ProductFormDrawer/H5 specification 的 productType: 1 为默认值非过滤。

## 2026-12-24 编辑图片弹窗固定高度【我方新增口径调整】

- 用户报：编辑器「编辑图片」弹窗高度随图片变化跳动，编辑时难受，要求固定一个合适的高度。排查两处同名弹窗：H5 AdPictureDialog 预览图高 clamp(100px,22vh,200px) 随视口变、有无图与相册条出现也变高；PC/H5 共用 PicItemEditModal 随模块字段数变高。
- 修复同口径：AdPictureDialog 固定 720px、PicItemEditModal 固定 600px（均按字段最多组合核算，小屏钳制 calc(100vh-48px) 内），body 内部滚动；预览区固定尺寸 contain 完整显示不裁切（H5 200px、共享弹窗 160px），舞台/预览面板弹性填充剩余高度，字段少不留大片空白。换图、换模块打开高度一致。

## 2026-12-24 H5 地址页类名撞车修复【我方新增】

- a93f0cb7 地址管理重构新增共享 _shipping.scss，与 list.scss/editRegion.scss 同名裸类 .shipping-address-list/.address-edit-main 声明不同，触发类名撞车门禁。共享容器样式改唯一类名 .shipping-page-main，地址列表/编辑两页根节点并加该类，原类名各归其文件，样式语义不变。

## 2026-12-24 营销通栏左侧字号/行间距可调、独立图片、去「配置商品」提示【我方新增 + 原版有·我方补齐】

- 用户报：PC 营销通栏最左侧类目应可调整字体大小与上下行间距；每项前面默认为 icon，除 icon 外也应可上传独立图片；PC 编辑器中营销通栏卡位没有商品时「配置商品」提示不需要。
- 字体大小/上下行间距【我方新增】：装修配置新增 left.fontSize（默认 14，编辑器滑杆 12–28）与 left.lineGap（默认 3，对齐改造前 PC 前台实际行间 gap2+margin1，滑杆 0–24）；行高=字号+14、图标尺寸=字号+4 随字号走。编辑器设置/预览、PC 前台、pc2 三端同口径，存量无新字段按默认值渲染不变。
- 独立图片【原版有·我方补齐】：pc_cat_floor.floor_ico 字段原版已有、admin 列表已显示，但编辑抽屉无上传入口、getCatFloor 接口未下发、前台只渲染 ICO 图标。本次补：分类楼层编辑加「独立图片（可选）」上传（存 floorIco）、CatFloorListVO 下发 floorIco、编辑器预览/PC/pc2 图标优先级统一为独立图片 > ICO 图标 > 首分类图兜底，删除图片即恢复图标。不改表、无迁移。
- 「配置商品」提示【我方新增的空状态，用户裁定去掉】：编辑器预览卡位非自动来源无商品时不再显示该提示、卡片留空；自动来源的请选择商品分组/加载中/暂无商品/商品加载失败保留。未部署。

## 2026-12-20 天天特价默认数量对齐原版口径【原版有·我方改口径】

- 用户裁定按照原版：原版逐项标题不封顶（手动选几件出几组、分组默认 6 组后按组数量出组，无上限），且原版无全部/按分类/按标签来源与默认 100 件。我方新增来源的 productNum 默认值由 100 改为 6（对齐原版分组默认 6 组），编辑器 Settings 逐项标题计数与商品数量输入、Preview 取数、H5 前台取数兜底同步改 6；逐项标题仍按配置数量出组不封顶，用户改大数量标题组数随之增加。存量已存 productNum=100 的模块不自动改值。未部署。

## 2026-12-19 装修选品 8 处补按分类/按标签，统一调共享组件【原版有·我方改口径】

- 全量审计后用户裁定 8 处全接：PC 营销通栏推荐卡位、H5 商品分组（顶层单列表）、H5 天天特价、H5 组合推荐/分组滑动/商品混排（逐组）、H5 倒计时/商品轮播（顶层）。原版按分类/按标签只在商品设置类模块（productSelectType 2/3），此 8 处原只有手动/分组/全部或手动快照；现统一调共享组件 ProductSourceSelect 的 ProductCategoryField/ProductTagField（标量 productCategoryId/productTag 契约），编辑器 Settings/Preview 与前台（PC/pc2/H5）取数四环同步，接口 product/product/list 传 categoryId/introType，未选分类不发请求，旧数据无新字段行为不变。
- 顺带修：pc-semi 营销通栏服务端预取误读 centerCards 永不命中（改 center.modules）；pc2 商品分组预取旧拷贝改转出 shared 单一实现（首组分类/标签首屏不再缺失）；H5 真实渲染画布价格预取收集补 productSource=all/category/tag、商品分组、productList 快照，动态来源抑制旧快照收集。未部署。

## 2026-12-18 商品分组模块补按分类/按标签选品，抽共享组件【原版有·我方改口径】

- 用户报：商品分组模块「选择商品」缺少「按分类」「按标签」，参照分类商品-简约补齐并抽共享模块。原版分类商品-简约商品设置有选商品/按分类/按标签/全部商品四种来源；商品分组此前只有手动选品/商品分组/全部商品。
- 抽共享组件 `components/decorate/ProductSourceSelect.tsx`：分类树抽屉 CategoryPickerDrawer、useCategoryTree、findCategoryPath 自 PcDecorateEditor 迁出，新增 ProductCategoryField/ProductTagField/ProductNumberField；分类商品-简约等模块的商品设置与商品分组共用同一实现，数据契约 productCategoryId/productTag/productNumber 不变。
- 商品分组每组新增 sourceType=category/tag：分类走分类树抽屉（存 productCategoryId+名称），标签走精品推荐/上新品/热销（productTag，默认 best），数量按列数×3 与商品分组/全部商品同口径。共享取数 shared/pc-product-group/products.ts 同步扩展，编辑器预览、PC、pc2 三端共用同一查询（categoryId / introType），单测补按分类/按标签用例。未部署。

## 2026-12-18 PC 编辑器分组轮播 Banner 图片右侧多余距离修复【原版有】

- 用户报：分组轮播 banner 在 PC 编辑器中图片右侧距离模块最右侧存在一些距离，PC 首页显示不存在。排查：编辑器预览每张 slide 都带 paddingRight:30px（含每页最后一张），右缘多出 30px；PC 前台 GroupBanner 是 item 宽 calc((100%-(perView-1)*30px)/perView) + item 间 gap 30，最后一张贴齐。
- 修复：编辑器预览几何对齐前台，slide 宽改同款 calc、间距改 track gap 30、翻页位移同步为每页 -(100%+30px)。只动 admin 预览，未部署。

## 2026-12-18 PC 编辑器卡位子标题显示字数对齐 PC 前台【原版有】

- 用户报：PC 编辑器卡位「子标题」在 PC 前台可以显示更多的字。排查：前台 modules-source.scss 已去掉子标题徽标 60px 限宽（对齐旧版），编辑器预览 pcHomeHero.css 还留 max-width:60px + flex-shrink:0，约 5 个汉字即省略号。
- 修复：编辑器徽标对齐前台口径，去限宽、flex-shrink:1 + min-width:0、行高 1.4、内边距 1px 5px；窄容器（<=900px）32px 限宽同类一并去掉。两处预览共用同一 css。未部署。

## 2026-12-18 PC 编辑器选中框颜色统一加深【我方新增】

- 用户报：PC 编辑器中营销通栏被选中后选中框颜色太淡、和其他模块不一致。判断：框色同为 --semi-color-primary，1.5px 细框压在营销通栏浅色整幅背景上显淡。
- 修复：全部画布模块与 PC 头部预览选中框统一改深一档 --semi-color-primary-active 并叠同色 inset 内描边，线宽仍 1.5px。未部署。

## 2026-12-18 PC 编辑器营销通栏选中框修复、选中线条减细【我方新增】

- 用户报：PC 编辑器中营销通栏被选中后没有选中框；现在的选中框线条可以适当细一些。判断属实：画布模块选中框此前用内侧 outline（2px、offset -2px），营销通栏子元素整幅铺满且带不透明背景/定位层级，内侧 outline 被盖住（与 PC 头部预览此前同病、已改 ::after 覆盖层）。
- 修复收敛一法：全部画布模块选中/悬停框改 ::after 覆盖层（border + z-index 999 + pointer-events none），绘在子元素之上，同类模块一并受益；选中线条 2px 改 1.5px，PC 头部预览选中框同口径减细。未部署。

## 2026-12-18 页签晃动同类全站排查修复【我方新增】

- 订单页签晃动同类全站扫（admin 全部 css+tsx、PC/H5 全部 scss、seller/POS/pc2 样式）：确证横排内容定宽、选中加粗改字宽挤动兄弟的共 59 处——admin 8 处（全站 Semi Tabs 选中默认 600、消息中心页签与 chip、素材中心页签、装修右栏页签、装修分段单选、热区页签、设置模式切换）、pc2 3 处、PC 40 处（搜索/店铺/商详/会员/登录等页签与排序）、H5 8 处（商品/礼品卡导航、分组页签、拍卖/文章排序、规格标签边框增宽）。PC 另有页面级滚动条显隐横移（html 无 scrollbar-gutter）与两处选中才加底边框的增高晃动。
- 修复收敛：选中加粗改 text-shadow 伪粗（不改字宽），颜色/底线/背景选中态保留；底边框常驻透明、选中只变色；PC html 加 scrollbar-gutter: stable。等宽 flex/grid、竖排固定宽、轮播圆点动画经核不晃，未动；H5 四处选中放大字号为原版层级设计，保留未改。

## 2026-12-18 营销通栏最左侧类目改靠上【原版有·我方改口径】

- 用户报：PC 营销通栏最左侧整体还是垂直居中，没有靠上；如果只有一条，那一条靠上就行。判断属实：PC 现代化层 modules-source.scss 的 cate-list 写死 justify-content: center，类目少时整组居中（原版源层本为靠上）。
- 修复三端一致：PC modules-source.scss 改 flex-start、decorate-source.scss 显式 flex-start；编辑器预览 pcHomeHero.css 显式 flex-start；pc2 左列改 flex column + flex-start、类目项 flex-shrink:0。未部署。

## 2026-12-18 全部订单页签点击晃动修复【我方新增】

- 用户报：全部订单页状态页签（全部/待支付/待发货/已发货/已完成/已关闭/已删除）点一个其余都晃。判断属实，双根因：选中页签字重 500 改 600 后文案变宽，把后面页签挤移；主内容区 .page-content 无 scrollbar-gutter，长列表（全部 103）有滚动条、空页签（待支付 0）无滚动条，内容宽度差一条滚动条，整行横移。
- 修复：页签文案用同文案 600 隐形层预留宽度，选中只变色不变宽（计数徽标类名同步收窄为 ol-tab-count）；共享 .page-content 加 scrollbar-gutter: stable 预留滚动槽，全部页面长短列表切换不再横移。未部署。

## 2026-12-18 092 迁移时间列 integer 改 bigint【我方新增】

- 背景：092 上游货源六表时间列（last_sync_time/last_synced_at/expires_at/submitted_at/started_at/finished_at 及各表 add_time/update_time，共 16 列）为 integer，违反 2026-12-13 时间列定案（新时刻列只许 bigint epoch 秒），check-rust 的 Migration time-column lint 红 16 处。六表刚建且为空表，此时改型零数据风险。
- 修复三处对齐：092 文件 16 列改 bigint；shop 库六表对应列 ALTER TYPE bigint；sys_schema_migration 登记 sha256 同步更新为新文件哈希。Rust 侧上游货源模型/仓储/服务时间字段同步 i32 改 i64（now 走 now_seconds()），否则 bigint 列与 i32 解码不兼容、货源接口会再报系统繁忙。

## 2026-12-18 上游货源页加载失败系统繁忙修复（补 092 迁移）

- 用户报：admin 上游货源页（upstreamSourceManage）提示「加载失败：系统繁忙，请稍后重试」。判断属实，根因不在页面：2026-12-09 上游货源建表 SQL 只落在 `rust/deploy/pg/`，未进 `rust/migrations` 编号序列；shop 库由 2026-12-13 备份恢复 + 075–091 迁移补齐，两份 deploy/pg SQL（upstream_source 六表、product_sku.card_group_id）从未在该库执行，现网缺六表缺一列，三区接口查询缺表统一报系统繁忙（今早数据库备份核实：upstream 相关表 0 张）。
- 修复：新增编号迁移 `rust/migrations/092_upstream_source_tables.sql`，把两份 SQL 原样收编（仅去 BEGIN/COMMIT），全幂等。部署时须先执行 092 并登记 sys_schema_migration，页面三区才恢复；未部署。

## 2026-12-18 营销通栏最右侧模块内页改靠上【原版有·我方改口径】

- 用户报：营销通栏最右侧模块内页不应该是垂直居中，应该是靠上。判断属实：右侧会员卡用 space-between 分布、资产区 flex 拉伸后数字垂直居中、快捷入口网格行拉伸填满面板，内页呈居中/分散观感；原版同此口径，本次按用户口径改。
- 修复三端一致（编辑器预览 pcHomeHero.css、PC decorate-source.scss、pc2 styles.ts）：右列与会员卡/店铺街面板 justify-content 改 flex-start，资产区不再 flex 拉伸、资产项靠上、操作区去掉 margin-top:auto，快捷入口网格 align-content/align-items 改 start、入口项靠上。未部署。

## 2026-12-18 分类抽屉「是否显示」开关系统繁忙修复【原版有】

- 用户报：pcCatFloorManage「是否显示」开关提示「系统繁忙，请稍后重试」。根因：updateField 值统一按字符串绑定（Java/MySQL 隐式转换口径），PostgreSQL 无 text→integer 赋值转换，整数列绑定 TEXT 直接报 42804。
- 修复收敛共享层：infrastructure db 新增 FieldVal，按目标列名判定绑定类型（整数类列绑 i64、金额类绑 f64、其余文本），全仓 50 个仓储文件 54 处动态单字段更新站点一并迁移（含 PC 导航、商品分类热门/显示、手机分类导航等同类开关）。

## 2026-12-18 选择链接弹窗选中态不可见修复【我方新增】

- 用户报：选择链接弹窗选中了没样式，人眼看不出是否选中。判断属实：商品/分类/品牌/优惠券/文章/装修六类列表行根本没挂选中类（只有 hover），预置项虽有 is-active 但只是淡蓝底，自定义链接点「使用此链接」后也无任何已用标记。
- 修复：列表行按 path+id 判定选中并挂 is-selected；预置项与列表行选中态统一为主题蓝边框+内描边+浅蓝底+右侧蓝色对勾徽标，aria-pressed 同步；自定义链接已用时按钮变实心主色并显「已使用此链接」。同类排查：素材选图/选项选择/商品选择/图标选择/商品类型/购买按钮样式等选择器均有选中边框或对勾，商品分组/店铺导航为复选框，选店铺点击即切换无选中态，未发现同类缺失。未部署。

## 2026-12-18 类目管理是否热门/是否显示开关参数校验失败修复【原版有】

- 用户报：类目管理页「是否热门」开关失效，提示参数校验失败：不允许更新的字段 isShow。判断属实且两开关同病：前端 CategorySwitch 把驼峰字段名 isHot/isShow 直接发给 updateField，后端白名单 CATEGORY_FIELDS 只认数据库列名 is_hot/is_show（对齐原版 CheckFieldConstants），故校验必失败。
- 修复：前端发送时映射为 is_hot/is_show，是否热门与是否显示两开关一并恢复。未部署。

## 2026-12-18 素材中心拖拽上传到对应文件夹 + 选中文件夹上传定位【原版有·我方改口径】

- 用户报：素材中心不支持拖拽直接上传到对应文件夹，选中了文件夹上传图片也无法定位到该文件夹。判断属实，根因在共享选图弹窗 GalleryPickerModal：图片上传写死 `uploadImg?galleryId=0`（视频却带选中文件夹），且无文件拖拽上传、上传后还跳回「全部图片」。原版 GalleryPicker 有 DragUploadZone 拖拽区，拖拽与上传弹窗均带选中文件夹 topGalleryId（`utils/galleryUpload.ts` getImageUploadUrl(galleryId)）。
- 修复：选图弹窗上传改带落点文件夹（默认当前选中，上传后留在该文件夹并刷新分组计数）；右侧网格加拖拽上传区（松开上传到当前选中文件夹，带虚线提示层）；文件拖到左侧任一文件夹行上直接上传进该文件夹。素材中心页同类补齐：文件夹行可接文件拖拽上传进该文件夹（原只有右侧网格拖拽到当前选中），上传图片弹窗拖拽区补 onDrop（文案写了可拖拽但此前无落点处理）。拖到文件夹行上传为原版之外的扩展，其余对齐原版。未部署。

## 2026-12-18 类目管理分类图片列快捷选图/删图【我方新增】

- 用户问：类目管理页「分类图片」列能否直接在页面上选择或删除图片，这样比较快捷。判断对：原版分类图片字段与编辑页选图为【原版有】（原版 admin `product/category/List.vue` 列表仅展示图片、`Info.vue` 编辑表单 FormAddGallery 选图），列表内快捷操作原版没有，属我方新增。
- 实现：分类图片列改为可点缩略图（空图为虚线「+ 选择」），点击打开共享素材中心 GalleryPickerModal 单选，选中即保存；已有图右上角 × 直接删图（清 category_pic，不删素材文件）。后端 updateField 白名单 CATEGORY_FIELDS 新增 category_pic，走单字段更新，不整行覆盖其它字段；编辑抽屉原选图入口保留。未部署。

## 2026-12-18 PC 编辑器页面设置背景图去掉重复的「从素材中心选择」按钮【我方新增】

- 用户报：PC 编辑器页面设置背景图选择里多了一个「从素材中心选择」按钮，令删掉并排查同类。判断属实：背景图走共享 SinglePicField，缩略图本身可点打开素材中心（空图加号、已有图悬停「更换」），右侧按钮是同一入口的重复。
- 修复收敛共享层：SinglePicField 删除该按钮（页面背景图、购物车图片、公告图标及全部模块单图字段同受益），选图只点缩略图；无图且无恢复默认时操作行整行不渲染，删除/恢复默认保留。同类排查：AdPictureDialog 已有图时预览可点更换、按钮重复，改为仅无图时显示按钮（无图时它是唯一素材入口）；ImageUploader「素材中心」添加格、PicItemEditModal「从商品选择图片」、settingWidgets 更换图片条均为唯一入口或不同来源，不删。未部署。

## 2026-12-18 PC 编辑器顶部去掉「PC头部装修」按钮【我方新增】

- 用户令：PC 编辑器顶部「PC头部装修」按钮不需要。核入口不丢功能：画布顶部头部预览（PcHeaderPreviewStrip，非登录页恒渲染）点击即打开同一 PcHeaderPanel（onOpen setPanelTab('pcHeader')，悬停提示「点击配置 PC 头部装修」），顶部按钮只是重复入口。
- 修复：删除顶部工具栏该按钮，页面设置按钮保留；右栏空态提示同步改「点击画布顶部的头部预览配置 PC 头部」，不指向已删按钮。未部署。

## 2026-12-18 售后说明编辑器没展开修复 + 恢复开关控制显示【原版有·我方改口径】

- 用户纠正：上一笔移除 visibleWhen 改错了，他指的不是内容被开关隐藏，而是编辑器本身没有展开。恢复 templateContent 的 visibleWhen（showTemplateContent=true 时才显示，开关控制显示口径不变）。
- 编辑器没展开根因：AutoConfigPage 富文本写死 height=260，且控件列 .auto-config-control max-width 640px 封顶；原版 Editor 组件默认高 500px、占满表单宽。修复收敛共享层：AutoConfigPage 两处 RichTextEditor 高度改 500，styles.css 给含 .rich-editor 的宽字段控件解除 640 封顶占满列宽，全部配置页富文本同受益。未部署。

## 2026-12-18 售后说明内容未完全展开修复【原版有】

- 用户报：售后说明页内容没有完全展开。判断属实：页面定义给 templateContent 加了 visibleWhen（仅开关打开时显示），开关关着时富文本整块不渲染、只剩开关一行，无法先编辑再开启。原版 AfterSalesService.vue 富文本 Editor 无条件恒渲染，开关只控制商品详情页售后服务页签显隐。
- 修复：移除 templateContent 的 visibleWhen，富文本恒展开；两入口（商城/设置）共用定义同受益。未部署。

## 2026-12-18 三级菜单「商品 MCP 设置」改名「MCP 设置」【我方新增】

- 用户令改名。adminMenu 三级菜单 label 与页标题映射 aiMcpSettings 同改「MCP 设置」，AiMcpSettings 文件头注释同步；key 与路由不变。未部署。

## 2026-12-18 admin 商品批量删除按原版收进回收站【原版有】

- 用户问原版 admin 批量删除是否也不进回收站，令按原版修复。核原版（b2b2b v6 List.vue + ProductServiceImpl.batchOperation）：批量删除本身是物理删除，但按钮仅回收站页签显示（v-if activeKey==7），后端 del 先 assertAllInRecycleBin 校验全部 isDelete=1，未进回收站报错「这些商品还没有移入回收站，请先移入回收站再删除」，通过后 removeByIds 物理删并连带删 SKU。我方此前批量删除所有页签可见、后端无校验且只删 product 主表（SKU 留孤儿），等于绕过回收站闸。
- 修复三处：admin 商品列表批量删除按钮仅回收站状态显示，确认文案补「删除后不可恢复」；服务层 batch del 先查商品并校验全部已进回收站（缺失/未进回收站同报错）；仓储 hard_delete_products 连带删 product_sku，SQL 层再以 is_delete=1 兜底。未部署。

## 2026-12-18 设置页底部保存栏白条与卡片分离修复【我方新增】

- 用户报：售后说明页最底部多一行白色，保存按钮所在整行白条与上方卡片分离。判断属实，根因在共享 AutoConfigPage 现代版式：保存栏 `.base-settings-list__actions` 是卡片外的粘性白底栏，列表 gap 16px + margin-top 6px 把它与卡片隔开 22px 灰底，短页（售后说明仅两项）时就像多出一行白条。长页粘性保存本身是既有设计，不动。
- 修复（共享层一处，全部现代版式设置页同受益）：保存栏 margin-top -16px 抵消列表 gap 贴合卡片底部，补与卡片同款边框/下圆角/左右内边距，背景改纯白，作卡片页脚条；粘性定位保留。未部署。

## 2026-12-18 PC 编辑器商品模块无商品时标题跑到模块最下面修复【原版有】

- 用户报：PC 编辑器商品模块没有商品时样式不对，标题跑到模块最下面。判断属实，根因在预览 JSX 顺序：`pc-product/Preview.tsx` 把无商品空态占位（点击添加商品，约 210px 高）写在 ModuleTitlePreview 之前，有商品时空态不渲染、标题在顶部正常，无商品时空态先占满上部、标题被挤到空态下方即模块最下面。不是标题样式或定位问题。
- 修复：标题恒渲染在内容区顶部，空态占位移到标题下方（与商品分组及其余 PC 模块标题在上、内容/空态在下的顺序一致）。同类排查 decoratePc 全部带 ModuleTitlePreview+空态的模块：分类导航/图片广告/图文导航/魔方等均为标题在上 body 在下，仅商品模块一处倒置（previews/ 下 legacy 死副本同写法、无引用未同步）。未部署。

## 2026-12-18 商品售后服务改名售后说明并恢复真实页（原占位称已被商品服务覆盖，判断不成立）【原版有·我方改口径】

- 用户问：商城 > 商品管理 > 商品售后服务页只有一句「该模块能力已由统一商品服务管理 (productServicesManage) 全面覆盖」，令同原版核对并改名售后说明。核原版（b2b2b v6 源码）：两页独立并列——商品服务 productServicesManage 是服务标签列表（正品保障/7天无理由退换等，views/product/productServices/List.vue）；商品售后服务 AfterSalesServiceManage 路由在商品管理下、组件为 views/setting/config/AfterSalesService.vue，内容是商品详情页售后服务说明的显隐开关 showTemplateContent + 富文本 templateContent，接口 setting/config/afterSalesSettings 与 saveAfterSales。占位说法错误，商品服务覆盖不了售后说明。
- 修复：菜单与页标题「商品售后服务」改名「售后说明」（用户裁定名，原版名为商品售后服务）；占位块删除，afterSalesServiceManage 接入真实配置页（开关+富文本，接口与原版一致，后端早已存在）。此前设置里另有一个同数据入口「售后模板设置」(afterSalesTemplateManage)，两入口收敛共用同一份页面定义并同改名售后说明，避免两处改同一份数据口径漂移。协议管理里的售后服务 (afterSaleService) 是另一页（原版路由已注释、我方保留），不在本次范围。未部署。

## 2026-12-18 后厨出单（kitchenBoard）白屏修复：懒加载 chunk 失效自动刷新 + 页面错误边界【我方新增】

- 用户报：admin `?page=kitchenBoard` 进入后白屏。判断：页面本身与接口无致命问题——路由/菜单/knownPages/pageTitles 注册齐全，现网 KitchenBoard chunk 与其导入分包均 200 application/javascript，后端 `GET /adminapi/order/kitchen/board` 路由存在（未登录回 401 业务码），返回字段 camelCase 与前端 VO 对齐，order/order_item 相关列 NOT NULL。根因在部署窗口：admin 整包替换后已打开的旧入口仍引用旧 hash 懒加载 chunk，旧 chunk 已删，服务器 SPA 回退把 index.html 以 200 text/html 返回（旧入口 index-BwKZG9fB.js 实测即如此），动态 import 因 MIME 不符失败；全站无错误边界、无 vite:preloadError 处理，React.lazy 抛错整棵树卸载 = 整页白屏。任何部署后首访的懒加载页都会中，后厨出单只是恰好被点开。
- 修复收敛共享层：新增 `framework/PageErrorBoundary`（chunk 类错误自动刷新一次拿新入口，sessionStorage 60 秒守卫防死循环；其它渲染错误显示可读兜底+手动刷新，不依赖 Semi 纯内联样式），main.tsx 根部包裹并监听 `vite:preloadError` 同口径刷新一次。后厨看板卡片补数据守卫（items 缺失按空、lastUrgeTime 转字符串再 slice），单条脏数据不再整页崩。未部署。

## 2026-12-18 商品分组选组弹窗只剩一个分组修复【原版有】

- 用户报：PC 编辑器商品分组模块与手动选品并列的「商品分组」弹窗只能看到一个分组。判断属实且根因坐实：弹窗走管理页 `product/productGroup/list`，该接口恒按 `shop_id` 过滤，平台入口 shop_id=0；现网数据（2026-12-13 全库备份）共 8 个分组、shop_id=0 仅 1 个（失效分析解决方案），其余属各店铺，故弹窗只剩一个。原版选择器接口为 `clientList`（getProductGroupClientList，平台入口列全部、店铺入口限本店）。
- 修复同类全覆盖：PC 选组弹窗（商品分组/首页通栏共用 ProductGroupPickerModal）与 H5 共享 ProductGroupSelect（列表+按 ids 回拉）改走 clientList，名称搜索传 productGroupName，H5 不分页前端 20/页切片；后端 clientList 补店铺范围（x-admin-type shop/pos 限本店、缺失匹配不到，平台不限）并兼容 keyword 参数。管理页 list 口径不变。未部署。

## 2026-12-18 其余 8 个带商品卡 PC 模块对齐商品分组基准【原版有·我方改口径】

- 用户裁定：分类商品-简约/宽屏、拼团、首页通栏（Hero）、秒杀、手动推荐、推荐、搜索结果 8 个模块一并对齐商品分组基准（价格小数/万、标题占位等高、描述占位、标签占位），三端（编辑器预览/PC 前台/pc2）同改。核现状：8/8 价格小数/后缀至少一处不一致（整串不拆或小数非 14px/400）；多处标题两行行高 20px 非 1.5 倍或无 min-height 占位（pc2 分类-宽/秒杀/拼团、拼团前台、搜索前台默认短标题塌行）；分类-简约空描述塌行；搜索活动标签行无标签不占位；搜索前台「万」22px 粗体。
- 修复收敛共享层：admin 新增共享 PcPriceText、PC 前台 shared 新增 CardPriceText、pc2 FormatPrice 改走 splitDisplayPrice 且 .pc2dec-price__dec 由 .72em 改固定 14px/400——整数随价格字号，小数 .XX 与万/亿/起后缀固定 14px/400（价格本身 12px 的异形小卡小数同 12px）；标题两行统一 line-height 1.5 + min-height 3em 占满、1 行定高；描述开启定高占位无描述留空行；搜索活动标签行定高占位（PC 前台以 fixedNameTwoLines 为搜索标记常驻渲染、pc2 列表定高、编辑器预览秒杀标签/划线行同列占位）；搜索店铺名编辑器预览改分组同款 14px/#269636/600。划线价/市场价弱化行口径不变。可见变化：PC 前台推荐模块整数恢复 CSS 预留的 20px 粗体（此前整串未命中约 14px）；大额价缩写阶梯（万/亿）首次作用于简约/宽屏/秒杀/拼团/手动推荐主价，与基准一致。未部署。

## 2026-12-18 商品模块对齐商品分组（一行六个/价格小数与万/标题占位/店铺名/描述占位）【原版有·我方改口径】

- 用户裁定：商品模块展示样式也要有一行 6 个；价格 XXXX.XX 的 .XX 与 XXX万的万和商品分组保持一致；标题行数 2 行行间距 1.5 倍；官方自营店铺名称样式参考商品分组；描述有的有有的没有，开启展示就统一高度占位，标题处也一样。判断核实属实：商品此前只有一行四/五个；价格整串同字号（.XX/万随价格大小变），分组为整数随价格大小、小数/后缀固定 14px/400；标题两行 1.5 已有但无 min-height 占位（短标题卡片矮一截）；店铺名商品为 12px 灰字、分组为 14px/#269636/600；描述无定高（编辑器预览还拿「商品描述」假文案填充）。
- 修复三端（编辑器预览/PC 前台/pc2）：展示样式新增一行六个（style=3，存量 1/2 口径不变）；价格拆整数与小数/后缀，小数/万/起固定 14px/400（pc2 商品分组小数此前为裸 span 无样式类，一并补类）；标题占位对齐分组（一行定高 22px、两行 1.5 倍行距 + min-height 3em）；店铺名改分组同款并补 shop.shopTitle 回退；描述开启即定高占位、无描述留空行（预览去掉假文案）；已售同步分组 14px/#888b94/定高 18px；卡片改 flex 等高、价格行 margin-top:auto 对齐。未部署。

## 2026-12-18 商品标题两行行间距改 1.5【原版有·我方改口径】

- 用户裁定覆盖此前 1.3：标题行数 2 行时行间距改 1.5。三端同改：商品分组编辑器预览/PC 前台 CSS line-height 1.3em→1.5em、min-height 2.6em→3em（一行档 22px 不变）；pc2 商品分组 line-height 公式改一行 1.45/两行 1.5；商品模块编辑器预览/PC 前台/pc2 两行分支 lineHeight 1.3→1.5。未部署。

## 2026-12-18 商品信息新增活动标签占位开关（共享组件）【我方新增】

- 用户裁定：商品分组秒杀/拼团等标签与价格之间要有合理间距，所有卡片高度一致，不能因无标签就关掉占位；可在商品信息中设开关，关掉永远不显示、打开永远占位。核现状：PC 前台/pc2 标签行仅 tags.length 时渲染（无标签卡片矮一截、价格上移），编辑器预览根本没有标签行；商品模块卡片（ShopProductCard）无活动标签行。
- 修复收敛共享层：productInfoFields 新增活动标签开关 showActivityTag（显示/不显示，缺省显示），同商品简介走 opt-in——商品分组传 includeActivityTag，商品模块无标签行不挂死开关；分组新模块默认值补 showActivityTag:1，存量无键按显示处理（自动占位）。
- 渲染三端同口径：编辑器预览（恒留空占位行）、PC 前台、pc2 均改为开关开时标签行永远渲染（无标签留空）、关时永不渲染；标签行定高 18px（多标签溢出裁切不撑高）保卡片等高，与价格间距 8px（PC/预览 margin-bottom、pc2 价格行既有 margin-top）。未部署。

## 2026-12-18 商品信息新增价格大小/￥大小/￥与价格间距（共享组件）【我方新增】

- 用户裁定：商品分组右侧栏「商品信息」缺价格字体大小，价格标签￥的大小、价格与￥的距离也要设置项，且商品信息是通用组件。核现状：productPriceSize 键与默认值 28 早已存在（分组 defaults/编辑器预览在用），但共享字段集 productInfoFields 未暴露滑杆；PC 前台/pc2 分组渲染甚至未注入 --dec-price-size（前台整数实际吃 CSS 回退 22px、pc2 写死 24px，与编辑器预览 28px 三处不一致）；￥大小三处写死 14px、间距恒 0；商品模块价格为整串 14px。
- 修复收敛共享层：productInfoFields 在「商品价格」开关下新增三滑杆——价格大小 productPriceSize（12–40，opts.priceSize 分组默认 28/商品默认 14 保现行观感）、￥大小 productPriceCurrencySize（10–32，默认 14）、￥与价格间距 productPriceCurrencyGap（0–20，默认 0），价格不显示时三项隐藏；商品/商品分组同调用一份。两模块新模块默认值补齐三键。
- 渲染三端同接：编辑器预览（分组 CSS 变量 --dec-price-currency-size/gap、商品拆符号与数字分别控大小间距）、PC 前台（分组补注入 --dec-price-size/currency 变量——存量已存 28 的分组前台整数由 22px 回到与预览一致的 28px；商品价格拆 splitDisplayPrice 符号段）、pc2（同 PC，整数由写死 24px 改读变量）。划线价、询价/门控文案口径不变（询价文案随价格大小）。未部署。

## 2026-12-18 Admin 现代化层正文升 14px + 浅灰加深 + 删未引用 less 源【原版有·我方改口径】

- 判断核实：admin 样式 148 文件 font-size 中 13px 占 11.4%（原版 view/admin 7.2%）、14px 占 23.3%（原版 28%），小只在手写现代化层正文；styles.css 尺寸对齐批已升共享层，但 decorate-editor/material-center/KefuH5/salesman 等手写文件仍留 13px。修复：手写非预览样式 28 文件正文 13px 全升 14px 共 117 处（decorate-editor 29、material-center 15、KefuH5 10、salesman 7、NewMenuPages/gallery-picker/TemplateLibraryModal 各 5 等）；12px 辅助档保留（我方 29.7% 与原版 29.6% 一致）。不动：H5 模块 Preview.css（39 处，画布预览对前台）、PC 模块预览渲染（7 处，同理，groupListEditor 编辑器 UI 已升）、*.generated.css（4 处）、styles/css/module.* 与 decorate.* 原版搬运（6 处）、editor-shell/inspector 装修右栏（15 处，右栏密度基准：字段行 52px/标签 14px 已按 H5 原版几何上收共享层，升字号会破密度）。
- 浅灰次级文字加深一档：#98a2b3→#667085 共 36 处、#667085→#475467 共 6 处（两色原版均无、系我方引入），tokens.css --muted 同步 #475467；同上排除范围内的浅灰（右栏基准 8+9 处、生成/PC 预览 3+2 处）不动。
- decorateEditorH5/styles/css 下 module.less/decorate.less 未引用核实：全仓 grep 无任何 import/@import 引用两文件（仅注释提及原版同名文件），index.tsx 只引同名 module.css/decorate.css，非双加载；删两 less 源文件（3262+2207 行），加载的 .css 不变。未部署。


## 2026-12-18 商品标题两行行间距 1.3【原版有·我方改口径】

- 用户裁定：右侧栏「标题行数」为 2 行时行间距 1.3。核现状：商品分组标题行高写死 22px（标题大小默认 18 时约 1.22、调到 30 时被压到 0.73），商品模块两行分支无行高、吃 CSS 18px；pc2 商品分组 1.45。修复同类全覆盖：商品分组编辑器预览/PC 前台 CSS 按 --dec-title-rows 在一行 22px 与两行 1.3 间切换、min-height 同步（两行 2.6em 保卡片对齐），pc2 两行 1.3（一行保持 1.45），商品模块编辑器/PC 前台/pc2 两行分支补 lineHeight 1.3。一行档观感不变。随批部署。

## 2026-12-18 PC 现代化层一二三档合并清理【原版有·我方改口径】

- 判断核实：一档 modern.scss 独占 45 类无一被 tsx 使用、其余与 globals 重名覆盖，整删并摘 globals 末尾 @import；.pc-container 基座本就 1600/38 无回退，pages-source 被压死的移动端容器规则一并摘除防复活（容器内边距始终 38px）。member-*-modern ×5 不是覆盖层、是新 DOM 类名（mcc/mol/mgl/miq）唯一样式，整删即裸奔，改名 member-*-cards 并入会员层。
- 二档：auth-page/auth-modern 两套都有独占在用类（13/48），不能二选一删，按加载顺序合并为单一 auth.scss（删同名同体 @keyframes 一份）；globals Cart 段死类（.pc-cart* 全仓零使用）删除，.pc-cart-title/.cart-state 全站借用保留；cart-modern 改名 cart.scss。
- 三档：会员三重层 74 文件按 33 域合并为 member-<域>.scss（完全重复顶层块为 0，共享块此前已收敛）；装修三源全活无死文件，跨文件完全重复去重 40 块约 283 行（globals dec 9、modules-source 14、decorate-source 17），异值覆盖关系保留。生成器脚本加注勿重跑复活旧切片。级联变化一处：会员合并段整体在 cards 之前（原 member-pages 段在 cards 后），重叠类仅 browsinghistory 2 个，其余域零重叠。未部署。

## 2026-12-18 H5 现代化层/小字核查 + 礼品卡浅灰加深【原版有·我方改口径】

- 判断核实：H5 无 PC 式现代化层小字问题。uniapp-react 样式 font-size 分布（24rpx 24.8%/28rpx 18.2%/26rpx 12.1%/22rpx 8.5%）与原版 view/uniapp（25.2%/16.3%/11.4%/8.3%）基本一致，无 *-modern 文件；全局正文档 app.scss 为 28rpx，商详/购物车等正文 28rpx 抽查属实；类名多处重复（.btn/.item/.price 等）系原版 scoped 样式逐页移植的通用名，已有类名撞车 CI 门禁把关。字号不动。
- 仅修浅灰：#98a2b3（5 处）、#667085（3 处）原版均无、系我方引入，集中在礼品卡 myCards/myCardDetail 两文件次级文字，加深一档 #98a2b3→#667085、#667085→#475467，与 PC 前台同日口径一致。未部署。

## 2026-12-18 PC 前台正文升 14px + 浅灰加深 + 商详悬停切图【原版有·我方改口径】

- 判断核实：PC 前台看起来小不是缩放、不是基准字号（html/body 12px、版心 1600/38 与原版新版口径一致），是我方现代化层把正文从原版 14px 降到 13px——13px 声明占比原版 3.9%、我方 17.1%，集中在 globals dec-*、product-detail-styles 与 *-modern 系列新写样式；标题/价格反比原版大，小只在正文/说明层。修复：现代化层 16 个手工维护文件（globals、product-detail-styles、auth/cart/member-*-modern、modern、auction、member-home、login-modes、coupon、guide-chat、inquiry-form）正文级 13px 全升 14px；原版逐字搬运层（pages-*/-source/生成文件/core-*）的 13px 是原版数值，不动；12px 辅助档保留（原版亦占 26%）。
- 浅灰次级文字加深一档：#98a2b3→#667085、#667085→#475467（两色原版均无、系我方引入，全为文字色），--ui-text-3 同步，与 --ui-text-2 #475467 成阶。
- 商详缩略图悬停切大图对齐原版：原版 Thumb/ThumbNew/OverseasThumb 全是 @mouseover 即切（退出规格图、视频缩略图悬停即进入视频态自动播放），我方只有 onClick 必须点才切。PC 前台图片/视频缩略图补 onMouseEnter 走同一 handler（点击保留给触屏/键盘），pc2 缩略图同补。未部署。

## 2026-12-18 商品模块新增商品信息（与商品分组共享）+ 分组首组可排序【原版有·我方改口径】

- 判断核实：商品模块右侧栏此前只有「商品内容」三开关（显示名称/简介/价格），商品分组有完整「商品信息」组（商品标题显示/行数/粗细/大小、商品价格、划线价、已售、商品店铺），两模块同为商品卡却两套口径。抽共享字段集 productInfoFields（contract，与 buyBtnFields 同座位），商品分组与商品同调用一份，商品独有简介收进同组；键名以分组为准，商品存量旧键 showName/showPrice 渲染端回退读取。默认值保现行观感：商品标题 13px、划线/已售/店铺默认关（分组 18px 默认开），已发布页面不突变，打开开关即生效。编辑器预览、PC 前台、pc2 三处渲染同接新键（标题大小/粗细/行数、划线价、已售、店铺）。
- 商品分组首组不参与排序根因：原版 GroupListEdit 即写死首组固定（drag-handle 仅 index>0、onDragMove 拒绝拖动/落入首位、首组不可删），我方照抄并加锁图标。各组结构相同、首组只是前台默认展示组，无业务理由固定。解除：全部组可拖拽排序（含拖到首位），删除改为至少保留一组时任意组可删；提示文案改「首组为前台默认展示组」。未部署。

## 2026-12-18 分类商品-简约风格二渲染修复 + 商品分组标题大小上限【原版有·我方改口径】

- 判断核实：风格二重大偏差属实。原版 CatProductSimple 右栏写死 950px 是按 1200 版心定的（左图 230+间距 12+950=1192 恰填满）；我方 PC 版心已扩到 1524 仍照抄 950，风格二右侧留约 332px 空白、商品网格不填满，风格一整宽故只有风格二中招。编辑器预览、PC 前台、pc2 同源。修复：右栏改占满剩余宽（1200 版心下 958≈950 与原版等效），左图填满列高 cover（原 contain 自然高，商品两行时左下留白），pc2 左栏 280 改回原版 230、间距 12、风格二图高 210。
- 右侧设置栏对原版：原版「添加左侧大图」仅风格二显示（v-if baseStyle==2）并带建议尺寸提示 540*800/270*400；我方 picList 无条件常显、无提示，风格一也露左侧大图入口。补 showIf 仅风格二 + 原版提示文案。编辑器空态补：风格二已加左图但无商品时左图照常渲染（此前整块被空态吞掉）、无左图时左栏占位不再空白列；前台无商品整块隐藏不变（原版口径）。
- 商品分组商品信息「标题大小」（productNameSize，用户裁定）：上限 16 改 30、默认 16 改 18（新模块默认值+滑杆 defaultValue+编辑器预览/PC 前台/pc2 缺省回落三处同步）；存量已存 16 的模块不自动改值，拖滑杆即可到 30。未部署。

## 2026-12-18 编辑器右侧栏页签切签位置固定【原版有·我方改口径】

- 判断核实：PC 商品分组「分组/商品/标题/边距」四签点击位置变动属实，根因两处叠加——页签按钮 `flex:1 1 auto` 基底按内容宽，选中态字重 600 使该签变宽、邻签被挤移位（四签槽位窄最明显，三签同理）；各页签内容高度不同，右栏滚动条出现/消失让整栏可用宽跳 8px，页签再横移一截。
- 修复收敛共享层：inspector.css 页签改等宽固定槽位 `flex:1 1 0`（选中只改字重/颜色/下划线，不改槽宽），editor-shell.css 右栏 `scrollbar-gutter:stable` 预留滚动槽；H5 与 PC 共用同一 .ad-tabs/右栏，同受益。字段与数据口径不变，未部署。

## 2026-12-18 PC 编辑器单色字段对齐 H5 颜色布局【原版有·我方改口径】

- PC 右侧栏单色字段原为「重置文字链 + 色块靠右、无色值显示」，与 H5「色块 + 色值文字（空值显默认）+ 重置图标靠最右、值已是重置值时禁用」不一致；根因是单色外壳两套并存（共享 components/ColorField 的 .dec-color-group 与 H5 InspectorFields 的 .ad-color），此前只收敛了取色芯与双色对。现单色外壳收敛为共享 components/ColorField 一份 .ad-color 形态，H5 与 PC 共用，色块尺寸随之统一 32×32 圆角 7；字段与数据口径不变，双色对不变。

## 2026-12-18 PC 编辑器右侧栏扫尾 A 线（开关口径/空页签/串卡/同名/无入口/死代码）【原版有·我方改口径】

- 营销通栏「付费会员」开关拨开无效属实：通用 switch 写 1/0，子字段 showIf 与两处画布预览只认 `show===true`。统一为 1/0（与全部 switch 字段同口径，默认值 false 改 0），showIf/预览兼容存量 true；PC 前台本就兼容 true/1，不受影响。
- pc-title-ad 空「内容」页签：通用面板页签改为按实际字段派生（无内容字段不显内容签，首签落标题），与 H5 [标题,边距] 同口径，不给单模块特判。
- 分组继承串卡：pc-image-nav 背景/边距/边角/指示器原落在「添加图片」卡，现归「导航样式」卡；pc-image-square-ad 图片边距归「图片设置」卡（H5 同名分组）。
- 同名重复：square「添加图片」、hero「入口列表」分组与字段同名补 hideLabel；quick-nav/category-nav3/product-group 头卡与页签同名「内容」重复，去头卡标题。
- 有默认值无入口：头部 isWhite 有画布消费无控件，补「头部白底」开关（仅简约风显，跨境风不消费不显假入口）；hero left.title 画布与 PC 前台均无消费，属死字段，删新模块默认值（存量透传不受影响），不加改了无效果的假入口。
- 死代码/注释漂移：页签死类名钩子 settings-tabs-nav/item 清理（inspector 间距变量与头部胶囊规则已由并行线处理，不重复）；「36 模块」过期注释改 30；首页模块名单改注册表自动派生（既有顺序仅作排序键），新模块注册后自动进库/进面板，不再手工加名单。未部署。

## 2026-12-18 PC 编辑器图片列表整类迁 H5 行内直改【原版有·我方改口径】

- 判断核实：PC 全部 picList 字段（15 个模块 24 个字段：banner2、group-banner、image-ad、image-nav、image-square-ad、image-hotarea、home-quick-nav、category-nav3、home-hero×2、banner-hero×3、custom-ad1×3、custom-ad2×3、cat-product-normal×2、cat-product-wide×2、cat-product-simple）此前走旧 PicListEditor 网格卡+点卡弹窗编辑，H5 同类字段走 AdPictureList 单列行卡行内直改，整类异形态且 PC 无计数，用户裁定整类迁。
- 修复：PcDecorateEditor 的 picList 唯一出口改调 H5 同一共享件 AdPictureList（不复制两套）——拖拽柄排序、标题行内编辑+编辑 icon、链接行+清除、40px 虚线添加条、N/max 计数（无 picMax 的字段上限取 H5 同款 20，hero 入口 4/图片魔方 2-4 的既有上限不变）；--ad-accent 经共享件可选 accent 覆写为编辑器固定蓝 #2467ef（行卡+编辑弹窗），不跟商城 --primary，H5 不传该选项维持原口径。
- 数据口径/回写键不变：整表回写同一字段键、条目自有字段展开合并保留，showDesc/showLink/showText 映射不变；商品批量选图经共享件可选 makeProductItem 保持 PC 旧形状（picName/picTitle=商品名、picDesc 空串、picLink.link=/product/{id}），不写 H5 的 path/data 链接形状。
- 旧 PicListEditor 全仓无其他实际引用，退役删除（含 .dec-pic-grid 网格样式）；PicItem 类型定义迁至 PicItemEditModal（其 TitleColorField 仍被 AdPictureDialog 使用，文件保留）。未部署。

## 2026-12-18 PC 编辑器右栏扫尾线E（确证 7/8/9/11/15/17/18）【原版有·我方改口径】

- 第7条：pc-product-group 边距页模块样式/内容区样式两卡补共享 SpacingDiagram 示意图+ResetSpacingButton 重置（重置只回间距键默认值，不动颜色/圆角）；contentStyle 的 paddingTop/Bottom/LeftRight 三字段此前只有默认值无入口，补滑杆；container/title 展开行去掉裸 div 包裹、成为 Section 直属子，嵌套行 padding 不再逃逸清零。
- 第8条：pcSearchResult 上/下边距移出样式组、归「内外间距」并进边距页签，带示意图+重置；PC 头部搜索条（分类上间距）/导航栏（上/下间距）分组卡头补重置间距，登录页补「重置尺寸」（头部高度/logo 宽高/登录区高度回 PC_LOGIN_DEFAULTS）。
- 第9条：添加按钮五形态统一共享 AddItemButton 整宽虚线条（linkList 添加链接、groupList 添加一组、头部添加提示/提示组/菜单、hero 添加/更换商品分组与 groupList 同形）；productIds 旧入口改 ProductPickGrid 缩略图卡（名称/图/价、拖拽排序，展示缓存只放本地 state 不落数据）；groupon 已选改名称+类型/时间卡+虚线更换钮。列表类字段（groupList/linkList/productIds/category/categoryMulti）进 blockKinds 整宽。
- 第11条：未知/旧 type 选中不再只有空态，兜底面板明示 type、数据原样保留可查看原始 JSON、可确认删除该模块。
- 第15条：首签按模块类与 H5 同名同 icon（图片类「图片」图片 icon、商品类「商品」网格 icon、其余「内容」），不再恒「内容设置/商品设置」命中齿轮。
- 第17条：PC 独有「设置」后缀分组去后缀（参数/商品参数/商品/算法/筛选/样式/图标/布局/内容/商品颜色/分组标题/背景/LOGO 及商品字段标签）；H5 同名的轮播设置/模块样式设置/内容区样式设置保留。
- 第18条：squareTemplate 自制 7 钮改共享 TemplateOptions tiles（图示+名称）+布局实图宫格点选图片位，picList 单槽编辑同一位（删除=清空该位、槽位定长）；image-ad 每屏图片下拉改 radio 分段（ChoiceGroup）；选分类统一树抽屉（category 单选、categoryMulti 多选勾选，分类商品-宽 categoryId 语义单选但存量数组形状不改）。
- 数据契约不变，未构建未部署。

## 2026-12-18 PC/H5 编辑器右栏几何以 H5 原版为准上收共享层 + 主题蓝统一 + 行高统一【原版有·我方改口径】

- 判断核实：inspector.css 名义共享，但 H5 入口在其后加载 right-rail-original.css，同特异性后加载胜出，H5 与 PC 字段行几何实际分叉（行 padding 10px 16px vs 0、标签 14px/#667085 vs 13px/#48566c、标题区底横线、整栏白底+底部 100px vs 灰底）；主题蓝四源并存（固定蓝 #2467ef / Semi 主色 / 商城 --primary #1456f0 / 写死同值），弹窗抽屉挂 body 层取不到 --accent；自定义行（登录开关行、hero 卡位行、HeaderField、block 行、卡头开关）无统一 min-height，开关行矮 8px 且 hero 行间横线未清。均属实。
- 修复（收敛共享层，不逐模块改）：right-rail 胜出项全部上收 inspector.css（面板白底+底部 100px、标题区 24px 16px+底线+18px 标题、字段行 padding 10px 16px/标签列 88px+padding-top 7px/标签 14px #667085、分组标题带灰带+蓝竖线、分隔线可见形态、滑杆/颜色重置/输入 32px 节奏），right-rail-original.css 只剩 H5 右栏宽 380px 与页签头 sticky；字段说明 desc 保留整行换行（与 H5 nowrap 唯一可见差异，防说明被挤压）。图标单选 H5 形态（整宽独立块+选中实心填充）去掉 H5 限定两端共用。
- 主题蓝统一固定 #2467ef：--accent 唯一源定义在编辑器壳根/设置面板，作用域内 --semi-color-primary 一并钉固定蓝（Semi 控件与自写规则同源）；Modal/SideSheet/Popover 各 portal 根（分组/拼团/选品/商品选图/图片编辑/图片广告/素材库/分类抽屉/链接抽屉/取色弹层/模板导入/H5 分组弹窗）补齐同值变量；右栏与 portal 内 var(--primary)、写死 #2467ef、热区 rgba(21,91,212)、ico-picker #428ce8、链接抽屉 #2563eb、AdPictureList --ad-accent 全改走 --accent。画布预览的商城 --primary 不动（前台主题色）。
- 行高统一 min-height：非 block 字段行 52px（10px×2 padding+32px 控件）、block 行 80px、控件区 32px、分组卡头 32px；hero 卡位行 52px+行间横线清零+标签列 88px；HeaderField（原 118px 标签列）与登录开关行已随非模块三面板进共享 SettingRow，由共享行 min-height 与 88px 标签列承接。字段与数据口径不变，未部署。


## 2026-12-18 PC 编辑器非模块三面板进共享座位 + 分段单选/颜色行收敛【原版有·我方改口径】

- 判断核实：右侧栏扫尾审计确证第 4/5/10/13/19 条属实——页面设置/PC 头部/登录页三面板整面未进 DecSettingsPanel/Section/共享字段行（头部 6 条内联 borderTop 横线、登录旧标题带+分组色带+负边距溢出、标签列三套几何），FieldControl 之外 25 处分段单选仍是 Semi RadioGroup，页面背景图/购物车图两处裸 URL 填图且登录背景图换图不更新 picThumb，颜色行三套外壳四种重置形态，头部两分组同名「顶部提示条」+benefit 中英混排 label+搜索商品列数错放筛选组。
- 修复：三面板整面套 DecSettingsPanel 标题区 + Section 分组卡 + 共享 SettingRow 字段行（88px 标签列，与模块面板同结构），HeaderSection 内联横线与登录旧标题带 CSS 整段删除；25 处 RadioGroup 全迁共享 ChoiceGroup（登录 1/页面 2/头部 17/products 2/hero 2/groupList 1，选项值原样回写），头部胶囊死规则与 mode 容器 Semi 等分规则删除，Semi Radio/RadioGroup 导入摘除。
- 两处裸 URL 改 SinglePicField 素材中心选图器（页面背景图/购物车图片，picUrl/picThumb 同步写、数据形状不变），登录背景图换图同步写 picThumb；颜色行收共享：页面双色、头部八色改 SharedColorField，hero 子标题/标签双色改 ColorPairField（重置合并一次补丁、重置值不变，标签背景原无重置统一补上），HeaderColorInput 与 AlphaColorInput 直用删除。
- 文案：简约风第二组「顶部提示条（简约风）」按内容改「顶部菜单」，benefit 相关 label 全中文（展示提示条/提示条背景色/提示主·副标题颜色），搜索结果商品列数由「筛选设置」移入「商品设置」组。字段与数据口径不变，未部署。

## 2026-12-17 PC 右侧栏残留横线/页签/购买按钮与 H5 对齐

- 判断核实：商品内容「显示商品名称」下方横线属实，来源非显式分隔组件，而是 editor-shell.css 基础字段行自带 border-bottom 分隔线——H5 由 right-rail-original.css 覆盖清零，PC 分组卡只清 padding 未清边框，上一批删 inspector.css 的 border-top 未覆盖此源，故非末行全有线。修复在 inspector.css 共享层统一清零字段行底边框与 hover 底色（裸行合并卡卡底边框由高特异性规则承接），同类全清。
- 页签整体与 H5 对齐：PC 内容/标题/边距页签此前无 icon、label 带「设置」后缀、选中下划线不跟主题蓝——根因 --accent 只定义在 .ad-inspector，PC 页签由外壳渲染在其外取不到值（H5 页签在 ad-inspector 内故正常）。修复：页签本体补齐同值变量；icon 口径抽共享 settingsTabIcon（H5 SettingsTabs 与 PC 共用一份），页签数 <=3 带 icon、去「设置」后缀、切页签回滚右栏顶部，与 H5 同呈现。
- 商品购买按钮右侧栏样式不匹配属实：PC 裸渲染 BuyBtnStylePicker，未套 H5 的 .ad-buy-options 三列网格共享样式，且分组卡标题与字段标签同为「购买按钮」重复。修复：PC 同包裹 .ad-buy-options；buyBtnFields 在分组为「购买按钮」时 hideLabel。字段与数据口径不变，未部署。

## 2026-12-17 Admin 尺寸对齐原版（按钮升档/字号/卡片内边距/次级文字）

- 判断核实：用户感觉 admin 整体比原版 Java admin 小属实，但非缩放（两边 viewport initial-scale=1、基准字号同 14px）；主因按钮 small 档占比 46%（原版 7%，矮 8px 字小 2px）、13px 正文偏多、卡片内边距 16/18（原版 20/24）、次级文字更浅。框架尺寸（顶栏/栏宽/表格）此前已对齐。
- 修复（共享层收敛，不逐处改调用点）：styles.css 末尾统一 small 按钮/InputNumber 升 default 档 32px/14px，表格行内操作与装修编辑器壳内真紧凑场景保留 small；styles.css 内 13px 正文全升 14px，12px 辅助档保留（原版亦大量使用）；卡片 body 内边距 20px 24px 24px、卡头 16px 24px；tokens 次级文字加深（--text-secondary #344054、--muted #667085 等）且 Semi text-2/text-3 加深（深色不覆盖）。字段与数据口径不变，未部署；tsx 内联 fontSize:12 存量未动，属后续尾巴。

## 2026-12-17 PC 编辑器页签/边距/单选与 H5 全统一【原版有·我方改口径】

- 判断核实：H5 页签为「商品/样式/标题/边距」并列（标题、边距各占一页，边距页含模块外观+内外间距示意图+重置间距）；PC 原为内容/扩展设置两页、标题埋内容页、边距无示意图与重置，用户所指属实。PC 扩展非边距项（组件样式等）H5 本就放边距页内分组，改名边距成立。
- 修复：PC 页签改内容/标题/边距并列（无标题字段模块不显标题页）；内外间距卡补共享 SpacingDiagram 示意图+ResetSpacingButton 重置（重置回模块默认值），H5 FrameSettingsField 同步改用同一共享组件，禁止两套。
- 分组卡字段行横线全去掉（上一批 PC 对齐时加入，H5 基准无此线）：inspector.css 删除分组卡内与裸行合并卡的行间 border-top，行间只靠间距；显式分隔线组件保留。
- 样式一/二/三等单选小圆点选中态与 H5 不一致：PC radio 改共享 ChoiceGroup 分段按钮（选中蓝字浅蓝底，与 H5 同控件），选项值原样回写，字符串选项不再被 Number() 强转成 NaN。字段与数据口径不变，未部署。

## 2026-12-17 PC 公告/商品分组编辑器渲染塌陷修复【原版有】

- 判断核实：用户所指属实。PC 编辑器画布套前台 .home-warp 两列 flex，模块外层 flex:0 0 auto 按内容固有宽度收缩，只有写死名单 6 个模块独占整行；公告（pc-notice）与商品分组（pc-product-group）不在名单、根节点 width:100% 只能撑满已收缩的外层，故塌陷。原版编辑器画布为块级全宽列表（gallery-list-ul），原版前台 home-warp 两列中只有分类商品普通型写死 608px 半宽，其余模块本就整行。
- 修复：编辑器画布与 PC 前台 DecorateRenderer 同步改为默认整行、仅 pc-cat-product-normal 半宽例外；同类 width:100% 模块（类目导航/秒杀/拼团/图片广告/商品/分割线/标题广告等）一并恢复整行。字段与数据口径不变，未部署。

## 2026-12-17 PC 右侧栏字段行高统一【原版有·我方改口径】

- 判断核实：商品模块标题设置区行高正常、商品内容显示名称/简介/价格行塌陷属实——前者多为输入/颜色/滑杆控件（约 32px），后者为开关控件（约 24px），共享行样式无 min-height，行高被控件决定。
- 修复：共享 inspector.css 字段行统一 min-height 32px（分组卡内与裸行同口径），同类 20 处开关行（7 个 PC 模块）与 H5 SettingRow 一并受益。字段与数据口径不变，未部署。

## 2026-12-17 PC 右侧栏以 H5 为准对齐（图片广告1）【原版有·我方改口径】

- 判断核实：PC 图片广告仍旧分组（选择模板/添加图片平铺、指示器等无卡、通宽在扩展页），图片卡为直角网格无标题编辑 icon/链接行，添加钮灰色；蓝色主题共享变量虽在，但 --accent 跟随商城 --primary 会被主题色覆盖。用户所指属实。
- 对齐 H5 图片广告1：图片排版/广告图片/轮播设置/图片样式分组文案，广告图片下方尺寸+排序编辑提示，PC 端通宽开关归图片样式；分组卡内字段行横线分割；图片卡标题带编辑 icon、链接行链 icon 蓝色、卡片圆角描边悬停蓝框、添加图片虚线蓝钮；编辑器主题色固定蓝 #2467ef（滑杆/单选/开关同蓝）。字段与数据口径不变，未部署。

## 2026-12-17 PC 编辑器扩展设置/标题设置与 H5 同分组【原版有·我方改口径】

- 判断核实：PC 扩展页主体确与 H5 边距同源（frame.backgroundColor/boxRadius/boxPadding*），但不止边距——组件高度/通宽排版/公告图标字号等非边距项也在扩展页；上一批只按 field.section 分组，containerFields 无 section 且面板套单张「容器设置/外边距」头卡，所以没套上 H5 的模块外观/内外间距两卡。
- 修复：containerFields 及优惠券/拼团平铺扩展字段按 H5 FrameSettingsField 分组文案（模块外观：背景颜色/模块圆角；内外间距：内边距/左右·上·下外边距），非边距项归组件样式，删除单头卡口径。
- 标题设置：H5 已单独拉成显示标题栏/标题样式/更多链接三卡（开关上卡头），PC 原为单张「标题设置」卡平铺约 18 字段；现同三卡呈现，PC 独有字号/标题边距/倒计时等字段保留归入对应卡。字段与数据口径不变，未部署。

## 2026-12-17 H5 编辑器设置面板全模块排查：包裹层内裸行合并【原版有·我方改口径】

- 71 个模块 Settings 面板逐个排查拆散/间距：类目导航、类目导航A1/A2、分类推荐的「参数设置」组（SettingGroup 包裹层）内嵌图片缓动效果 Section，包裹层 display:contents 后组内裸标题/字段行失去直属合并规则，逐项散开且间距为网格 gap；其余模块为 Section 分组、SettingGroup 通用卡或直属裸行合并，均已覆盖。
- 共享 inspector.css 修齐：contents 包裹层内裸行与直属子项同等承接合并卡外观与共享分组间距；分隔线夹在裸行之间不拆卡；分组级 margin-top 压过面板自写 inline margin；纯文本提示通用卡（直播/视频号 TIP）加左右内边距不贴边。字段与数据口径不变，未构建未部署。

## 2026-12-17 H5 编辑器顶栏语言切换/退出编辑与顶栏按钮统一【原版有·我方改口径】

- 语言切换原为自带内联深色块，与现代化顶栏白色按钮格格不入；退出编辑只有文字样式。两者统一走共享 .dec-topbar-btn（editor-shell.css，H5/PC 同壳），删除 editor.less 深色 .lang-btn 块，更多按钮同走白色顶栏样式并补焦点环。功能口径不变。

## 2026-12-17 H5 编辑器画布增量更新

- 插入/修改模块时中间画布像全量刷新：原版同进程 Vue 响应式同一对象引用原地修改只更新被改模块；我方 iframe 已有 patch 通道，但分发器每次把全部模块重新归一化成新对象且槽位无 memo，身份全丢全模块重渲染；插入删除移动走全量快照同样全换新对象；价格表到达整树重挂；父侧 200ms 防抖攒成一跳。
- 修复：归一化按身份缓存、槽位 memo、全量快照深比较复用未改模块、价格表单独下发只重挂价格类槽位、发送改下一帧合并、单模块页也走 patch。字段口径不变，未部署。

## 2026-12-17 PC 编辑器应用 H5 编辑器样式（收敛共享）

- inspector 设置面板样式从 H5 私有目录上收 `components/decorate/inspector.css` 并泛化作用域，DecSettingsPanel 统一引入，H5/PC 共用一份；Section 分组卡抽为共享组件，H5 原入口转出兼容。
- Studio 工作区样式（顶栏白底、画布点阵底、模块库卡片网格）从 H5 workspace.css 上收共享 editor-shell.css，PC 顶栏按钮/画布窗口同形态；H5 专属设备框/视图工具条保留原处。
- PC 模块设置按 section 收进共享 Section 分组卡（ad-inspector/ad-content），页签改 H5 的 ad-tabs 下划线形态；页面/头部/登录设置同套分组卡。删除 PC 私有 pc-module-settings 旧样式与共享壳旧胶囊页签，不复制两套。字段与数据口径不变，未部署。

## 2026-12-17 H5 编辑器右侧分组间距共享统一【原版有·我方改口径】

- 点单卡片右侧栏样式仍拆散、扩展页模块外观与内外间距贴太近：根因是通用 div 成卡规则特异性高于裸行兜底（裸字段逐项成卡），且含裸行时 row-gap 置 0 只补了裸行前间距、分组与分组之间被压到 0。
- 分组间距抽为共享变量 --h5-group-gap（12px，以图片广告1 图片排版/广告图片之间为准），ad-content 与无页签 body 的网格 gap、裸行合并卡与各分组的 margin 全部引用同一变量，各面板不自写数值；连续裸字段行合并为一张卡。字段与数据口径不变。

## 2026-12-17 H5 编辑器模块样式设置分组收敛【原版有·我方改口径】

- 模块样式/内容区样式/图片缓动/小标题共享字段原为片段直出，在新版面板网格里逐项成卡散开；收进共享 Section 分组卡一组呈现，裸字段行 CSS 兜底合并为连续卡。字段与数据口径不变。

## 2026-12-17 「我收到的礼物」入口挪至我的服务模块【我方新增】

- 入口自 H5 订单列表（状态页签下方白卡）移除，订单页恢复原版；改由会员中心我的服务模块（myServiceV2）程式化补入，装修已配置同名入口时不重复添加。

## 2026-12-17 我的订单「我收到的礼物」入口间距修复【我方新增】

- 入口为我方新增（原版订单列表无此入口），位置在状态页签下方、订单列表上方。原 margin 与页签栏下边距叠加且下方无间距，白卡与首张订单白卡粘连；改上下均 20rpx 卡距对齐订单卡间距。

## 2026-12-17 pc-astryx 与现 PC 差距全量补齐【我方新增】

### 变更

- **视觉壳对齐现 PC**：主题读后台 themeSettings 换肤（品牌/价格色）、版心 1600、顶栏+主头部三层（公告轮播/分类下拉/搜索建议/主导航读 pcHeader 配置）、页脚同构、商品卡圆角与价格形态对齐。
- **会员中心 3 页扩到 74 路由**：订单/售后/资产/收藏足迹/资料安全/地址/实名/发票/站内信/询价/拼团/拍卖/账期，接口照 pc-semi。
- **店面长尾**：商品列表/图片搜索/品牌/拍卖/领券中心/积分兑换/礼品卡/店铺证照与店内搜索/装修预览，列表筛选排序分页共享座位。
- **认证与支付**：注册/找回/绑手机、OAuth 与 federation 回调、12 个支付渠道页、收银台重写、fulfill、step-up 全局拦截、结算配送/支付方式选择与送礼/预售/自提。
- 路由 32 → 142。接口与形态对齐 pc-semi（原版有），皮肤 Astryx。

