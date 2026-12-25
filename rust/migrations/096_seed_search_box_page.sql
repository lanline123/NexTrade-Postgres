-- 096 种子默认搜索框页（pageType=10）【我方新增】
--
-- 背景：97016ae9 新增独立搜索框页（decorate_type=1 / page_type=10）只落了
-- 代码、没落数据种子，库里无该页型记录，装修管理列表无条目、前台
-- h5Search?searchBox=1 返回 decorateId=null。其它页型均有存量默认页，
-- 本迁移补齐第一条，所有客户实例升级即有。
-- 内容：searchPage 整页模块默认配置（shared/search-page/model.ts
-- defaultSearchPageConfig 同源），isShow=true，pageModule 背景 #f7f8fa
-- （新建页面脚手架口径）。
-- 幂等：平台（shop_id=0）默认语言（locale_id=0/NULL）已有 page_type=10
-- 记录时整条跳过，不覆盖运营已建页面，可重复执行。
-- 部署顺序：先 SQL 后后端（或同批，后端只读该表）；执行后登记
-- sys_schema_migration（sha256 以落仓文件为准）。
-- 回滚：DELETE FROM decorate WHERE decorate_type=1 AND page_type=10
--   AND shop_id=0 AND decorate_title='搜索框页' AND is_home=1;
--   （仅回滚本种子行；运营改名/改内容后按 decorate_id 人工核对再删。）
-- 基线：纯数据种子、无结构变更，pg-baseline 不刷新（同 095 先例）。

INSERT INTO decorate (
    decorate_title, data, draft_data, decorate_type, page_type,
    is_home, shop_id, status, update_time, locale_id, parent_id,
    sort_order, binded_h5_id, share_info
)
SELECT
    '搜索框页',
    '{"moduleList":[{"type":"searchPage","url":"mobileSearch","label":"搜索框页","fixed":true,"isShow":true,"moduleIndex":1798167200000,"module":{"placeholder":"搜索商品","aiDefaultOn":false,"showHistory":true,"showGuess":true,"guessWords":[{"text":"无线耳机","badge":"热"},{"text":"快充充电宝","badge":"荐"},{"text":"保温杯","badge":"新品"},{"text":"蓝牙音箱"},{"text":"机械键盘","badge":"热"},{"text":"电动牙刷","badge":"荐"},{"text":"折叠雨伞"},{"text":"护眼台灯","badge":"新品"}],"showAiToggle":true,"submitLabel":"搜索","aiLabel":"问AI或按住说话","historyCount":3,"guessCount":4,"bannerHeight":209,"bannerRadius":14,"bannerInterval":3,"bannerAutoplay":true,"bannerDots":false,"showBanner":true,"banners":[],"showRank":true,"rankTabs":[{"title":"热销榜","source":"sale"},{"title":"新品榜","source":"new"},{"title":"精品榜","source":"best"}],"rankCount":10,"showAiButton":true,"accentColor":"#ff6900","backgroundColor":"#ffffff"}}],"pageModule":{"title":"搜索框页","backgroundColor":"#f7f8fa"}}',
    '{"moduleList":[{"type":"searchPage","url":"mobileSearch","label":"搜索框页","fixed":true,"isShow":true,"moduleIndex":1798167200000,"module":{"placeholder":"搜索商品","aiDefaultOn":false,"showHistory":true,"showGuess":true,"guessWords":[{"text":"无线耳机","badge":"热"},{"text":"快充充电宝","badge":"荐"},{"text":"保温杯","badge":"新品"},{"text":"蓝牙音箱"},{"text":"机械键盘","badge":"热"},{"text":"电动牙刷","badge":"荐"},{"text":"折叠雨伞"},{"text":"护眼台灯","badge":"新品"}],"showAiToggle":true,"submitLabel":"搜索","aiLabel":"问AI或按住说话","historyCount":3,"guessCount":4,"bannerHeight":209,"bannerRadius":14,"bannerInterval":3,"bannerAutoplay":true,"bannerDots":false,"showBanner":true,"banners":[],"showRank":true,"rankTabs":[{"title":"热销榜","source":"sale"},{"title":"新品榜","source":"new"},{"title":"精品榜","source":"best"}],"rankCount":10,"showAiButton":true,"accentColor":"#ff6900","backgroundColor":"#ffffff"}}],"pageModule":{"title":"搜索框页","backgroundColor":"#f7f8fa"}}',
    1, 10, 1, 0, 1,
    EXTRACT(EPOCH FROM now())::int,
    0, 0, 0, 0, NULL
WHERE NOT EXISTS (
    SELECT 1 FROM decorate
    WHERE decorate_type = 1
      AND page_type = 10
      AND shop_id = 0
      AND COALESCE(locale_id, 0) = 0
);
