-- 097 搜索热词聚合表 search_keyword_stat【我方新增】
--
-- 背景：搜索页「猜你想搜」需要全站热词来源。原版只有
-- searchGuess/index 按商品 keywords 做联想，没有搜索行为聚合；
-- 本表为我方新增的聚合计数，供 POST /api/search/searchGuess/record
-- 写入、POST /api/search/searchGuess/recommend 的 hot 来源读取。
-- 隐私口径：只存聚合后的词与计数、最近搜索时间，不绑用户/店铺/设备，
-- 无任何可回溯到个人的字段；record 接口 optional_auth，游客与登录
-- 用户同口径只累加计数。
-- 幂等：CREATE TABLE IF NOT EXISTS，可重复执行，不覆盖已有计数。
-- 部署顺序：先 SQL 后后端（或同批）；后端对表不存在（42P01
-- undefined_table）已容错（record 忽略、hot 返回空），迁移未跑的
-- 客户实例接口不 500，只是没有热词来源。执行后登记
-- sys_schema_migration（sha256 以落仓文件为准）。
-- 回滚：DROP TABLE IF EXISTS search_keyword_stat;
--   （仅删除热词聚合数据，不影响商品/订单等业务表；回滚后 recommend
--   自动退化为 personal + new 两来源。）
-- 基线：新增表，pg-baseline 需随本迁移刷新（与 096 纯数据种子不同）。

CREATE TABLE IF NOT EXISTS search_keyword_stat (
    keyword          TEXT PRIMARY KEY,
    search_count     BIGINT NOT NULL DEFAULT 0,
    last_searched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE search_keyword_stat IS
    '搜索热词聚合【我方新增】：只存聚合词与计数，不绑用户';
COMMENT ON COLUMN search_keyword_stat.keyword IS '归一化后的搜索词（trim、1-30 字）';
COMMENT ON COLUMN search_keyword_stat.search_count IS '累计搜索次数';
COMMENT ON COLUMN search_keyword_stat.last_searched_at IS '最近一次搜索时间';
