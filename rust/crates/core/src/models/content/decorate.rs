//! 页面装修域 DTO/VO。对应 `com.nextrade.bean.dto.decorate.*`、
//! `com.nextrade.bean.vo.decorate.*` 与 `param.decorate.DecorateDiscreteUpdateParam`。
//!
//! 字段名保持与原接口 JSON 一致（camelCase）；金额无涉，时间统一毫秒时间戳 `i64`
//! （库列 `update_time` 为秒，转换发生在实体 → VO 映射处）。

use serde::{Deserialize, Serialize};

use crate::entities::{
    Decorate, DecorateDiscrete, DecorateShare, MobileCatNav, PcCatFloor, PcNavigation,
};
use crate::types::PageQuery;

// ————————————————————— 通用小工具 —————————————————————

/// 解析库中的 JSON 文本列（`data` / `draft_data` / `link` 等）。
///
/// 空串或非法 JSON 一律返回 `None`，避免因历史脏数据把整个接口打挂。
pub fn parse_json_opt(text: &Option<String>) -> Option<serde_json::Value> {
    let raw = text.as_deref().unwrap_or("").trim();
    if raw.is_empty() {
        return None;
    }
    serde_json::from_str(raw).ok()
}

/// 库中 JSON 文本列写回（`None` 归一为 `null` 文本由调用方决定）。
pub fn to_json_string(value: &serde_json::Value) -> String {
    value.to_string()
}

/// 秒级时间戳 → 毫秒（VO 层统一毫秒）。
fn ms(sec: Option<i32>) -> Option<i64> {
    sec.map(|s| i64::from(s) /* T1: epoch 秒 */)
}

/// 逗号分隔整数列表解析（`decorateType=1,2`）。
pub fn parse_i32_csv(raw: &Option<String>) -> Vec<i32> {
    raw.as_deref()
        .map(|s| {
            s.split(',')
                .filter_map(|p| p.trim().parse::<i32>().ok())
                .collect()
        })
        .unwrap_or_default()
}

// ————————————————————— 装修页（decorate） —————————————————————

/// 装修页分页查询，对应 Java `DecorateListDTO`。
///
/// 多值过滤（`decorateType` / `pageType`）按逗号分隔传入，兼容原 Spring
/// 对 `List<Integer>` 的逗号解析；重复键形式由前端改为逗号拼接。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DecorateListQuery {
    pub keyword: Option<String>,
    /// 页面端类型：1:H5 2:PC 3:自定义，逗号分隔支持多值。
    pub decorate_type: Option<String>,
    /// 页面用途类型：1首页 2个人中心 3活动 4分类 5登录 6搜索 7导航 8商品详情。
    pub page_type: Option<String>,
    pub parent_id: Option<i32>,
    pub status: Option<i32>,
    /// 店铺精确筛选【我方新增】：移动装修管理页的店铺下拉选中值。
    /// 不传 = 全部店铺（与既有多租户可见口径一致）；传了（含 0=平台）
    /// 按 `shop_id = ?` 精确过滤，与 keyword/decorateType/pageType 条件 AND。
    /// 注意与仓储层 `DecorateFilter.shop_id` 的租户可见口径不同，勿混用。
    pub shop_id: Option<i32>,
    /// 排除某店铺【我方新增，店铺页签口径】：传了按 `shop_id != ?` 过滤。
    /// 移动装修「店铺」并列页签传 `excludeShopId=0` 表示只列商家店铺页
    /// （`shop_id != 0`）；与 `shop_id` 精确过滤、租户可见口径三者 AND 叠加，
    /// 不放宽租户范围（店铺账号在店铺页签仍只能看到本店）。
    /// 不传 = 不排除（与既有行为一致）。
    pub exclude_shop_id: Option<i32>,
    pub sort_field: Option<String>,
    pub sort_order: Option<String>,
    pub page: Option<u64>,
    /// 前端“装修页面”选择器会传 `size=-1` 表示取全部，故用 i64 接收。
    #[serde(alias = "size")]
    pub page_size: Option<i64>,
}

impl DecorateListQuery {
    /// 过滤后的合法 decorate_type 列表（仅 1/2/3，对应 `DecorateType.isValidCode`）。
    #[must_use]
    pub fn decorate_types(&self) -> Vec<i32> {
        parse_i32_csv(&self.decorate_type)
            .into_iter()
            .filter(|t| matches!(t, 1 | 2 | 3))
            .collect()
    }

    /// 过滤后的 page_type 列表（去重去空）。
    #[must_use]
    pub fn page_types(&self) -> Vec<i32> {
        let mut out = parse_i32_csv(&self.page_type);
        out.sort_unstable();
        out.dedup();
        out
    }

    /// 组装分页参数。
    #[must_use]
    pub fn page_query(&self) -> PageQuery {
        PageQuery {
            page: self.page.unwrap_or(1).max(1),
            // size=-1（选择链接“装修页面”tab）表示取全部
            page_size: match self.page_size {
                Some(v) if v > 0 => u64::try_from(v).unwrap_or(20),
                _ => 200,
            },
        }
    }
}

/// 装修页子级（多语言子页），对应 `DecorateVO.ChildrenVo`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateChildVO {
    pub decorate_id: i32,
    pub locale_id: Option<i32>,
    pub language: Option<String>,
}

/// 装修页 VO，对应 Java `DecorateVO`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateVO {
    pub decorate_id: i32,
    pub decorate_title: Option<String>,
    /// 已发布的页面模块数据
    pub data: Option<serde_json::Value>,
    /// 草稿页面模块数据
    pub draft_data: Option<serde_json::Value>,
    /// 页面类型 1:h5 2:PC 3:自定义
    pub decorate_type: Option<i32>,
    /// 页面用途类型 1首页 2个人中心 3活动 4分类 5登录 6搜索 7导航 8商品详情
    pub page_type: Option<i32>,
    pub is_home: Option<i32>,
    pub shop_id: Option<i32>,
    /// 店铺名【我方新增】：服务层按 `shop_id` 回填 `shop.shop_title`；
    /// `shop_id = 0` 固定为「平台」（shop 表平台行标题为脏数据，不可直用），
    /// 查不到店铺行时为 `None`，前端回退显示店铺 ID。
    pub shop_name: Option<String>,
    /// 1:已发布 0:未发布
    pub status: Option<i32>,
    /// 更新时间（epoch 秒，T1 起）
    pub update_time: Option<i64>,
    pub sort_order: Option<i32>,
    pub binded_h5_id: Option<i32>,
    /// 绑定的 H5 页面名称
    pub bingding_h5_name: Option<String>,
    /// 扩展：父级/语言（原 Java VO 未暴露，编辑器多语言保存需要）
    pub parent_id: Option<i32>,
    pub locale_id: Option<i32>,
    /// 分享信息 JSON（shareTitle/shareDesc/shareImage）
    pub share_info: Option<serde_json::Value>,
    pub children: Option<Vec<DecorateChildVO>>,
}

impl From<&Decorate> for DecorateVO {
    fn from(d: &Decorate) -> Self {
        Self {
            decorate_id: d.decorate_id,
            decorate_title: d.decorate_title.clone(),
            data: parse_json_opt(&d.data),
            draft_data: parse_json_opt(&d.draft_data),
            decorate_type: d.decorate_type,
            page_type: Some(d.page_type),
            is_home: d.is_home,
            shop_id: Some(d.shop_id),
            // 店铺名由服务层 to_vos 按 shop_id 批量回填，这里先置空
            shop_name: None,
            status: d.status,
            update_time: ms(d.update_time),
            sort_order: d.sort_order,
            binded_h5_id: d.binded_h5_id,
            bingding_h5_name: None,
            parent_id: d.parent_id,
            locale_id: d.locale_id,
            share_info: parse_json_opt(&d.share_info),
            children: None,
        }
    }
}

/// 装修页店铺筛选选项【我方新增】（`GET /decorate/decorate/shopOptions`）。
///
/// 来源为 `decorate` 表按 `shop_id` 的 distinct 聚合（join `shop.shop_title`），
/// 只含真正有装修页的店铺；`shop_id = 0` 的 `shop_name` 固定为「平台」。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateShopOptionVO {
    pub shop_id: i32,
    pub shop_name: Option<String>,
    /// 该店铺在当前 decorateType 下的装修页数量（parent_id = 0）
    pub page_count: i64,
}

/// 创建装修页请求，对应 Java `DecorateCreateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DecorateCreateDTO {
    pub decorate_title: Option<String>,
    pub data: Option<String>,
    pub draft_data: Option<String>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub decorate_type: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub page_type: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub is_home: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub shop_id: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub status: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub sort_order: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub parent_id: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub locale_id: Option<i32>,
}

/// 兼容原版前端把数字字段作为字符串提交（`"1"`）。
fn de_opt_i32_lenient<'de, D>(deserializer: D) -> Result<Option<i32>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(match value {
        Some(serde_json::Value::Number(n)) => n.as_i64().and_then(|v| i32::try_from(v).ok()),
        Some(serde_json::Value::String(s)) => s.trim().parse::<i32>().ok(),
        _ => None,
    })
}

/// 更新装修页请求，对应 Java `DecorateUpdateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DecorateUpdateDTO {
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub decorate_id: Option<i32>,
    pub decorate_title: Option<String>,
    pub data: Option<String>,
    pub draft_data: Option<String>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub decorate_type: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub page_type: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub is_home: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub shop_id: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub status: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub parent_id: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub locale_id: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub sort_order: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub binded_h5_id: Option<i32>,
}

/// 保存草稿/发布请求，对应 Java `DecorateSaveDTO`（`data` 为 JSON 对象）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DecorateSaveDTO {
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub id: Option<i32>,
    pub data: Option<serde_json::Value>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub parent_id: Option<i32>,
    #[serde(default, deserialize_with = "de_opt_i32_lenient")]
    pub locale_id: Option<i32>,
}

/// 装修分享信息保存请求，对应 Java `DecorateShareInfoDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateShareInfoDTO {
    pub decorate_id: i32,
    pub share_title: Option<String>,
    pub share_desc: Option<String>,
    pub share_image: Option<String>,
}

/// 装修分享信息 VO，对应 Java `DecorateShareInfoVO`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateShareInfoVO {
    pub decorate_id: i32,
    pub share_title: Option<String>,
    pub share_desc: Option<String>,
    pub share_image: Option<String>,
}

/// 前台装修模块读取结果，对应 Java `DecorateModuleListVO`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateModuleListVO {
    pub decorate_id: Option<i32>,
    /// 模块列表（元素结构同 `DecorateModuleListDTO`：type/isShow/label/module...）
    pub module_list: Option<Vec<serde_json::Value>>,
    pub page_module: Option<serde_json::Value>,
    pub bind_decorate_id: Option<i32>,
    pub is_home: Option<i32>,
}

/// 前台首页装修查询，对应 `HomeController#index` / `#pcIndex` 参数。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HomeDecorateQuery {
    pub preview_id: Option<i32>,
    pub id: Option<i32>,
    pub decorate_type: Option<i32>,
}

// ————————————————————— PC 导航（pc_navigation） —————————————————————

/// PC 导航分页查询，对应 Java `PcNavigationListDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PcNavigationListQuery {
    /// 1导航条 2顶部站点地图导航 3底部快捷导航 4侧边导航
    pub r#type: Option<i32>,
    pub parent_id: Option<i32>,
    pub keyword: Option<String>,
    pub page: Option<u64>,
    #[serde(alias = "size")]
    pub page_size: Option<u64>,
}

impl PcNavigationListQuery {
    /// 组装分页参数。
    #[must_use]
    pub fn page_query(&self) -> PageQuery {
        PageQuery {
            page: self.page.unwrap_or(1),
            page_size: self.page_size.unwrap_or(20),
        }
    }
}

/// PC 导航 VO，对应 Java `PcNavigationVO`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcNavigationVO {
    pub id: i32,
    pub title: Option<String>,
    pub is_show: Option<i32>,
    pub sort_order: Option<i32>,
    pub is_blank: Option<i32>,
    /// 链接数据 JSON `{name,label,link,app_link,id,sn...}`，空时为 `{}`
    pub link: serde_json::Value,
    pub r#type: Option<i32>,
    pub type_name: Option<String>,
    pub parent_id: Option<i32>,
    pub icon: Option<String>,
    pub has_children: i64,
}

/// 导航类型名（对应 `PcNavigationType`）。
#[must_use]
pub fn pc_navigation_type_name(code: Option<i32>) -> String {
    match code {
        Some(1) => "导航条",
        Some(2) => "顶部站点地图导航",
        Some(3) => "底部快捷导航",
        Some(4) => "侧边导航",
        _ => "",
    }
    .to_string()
}

impl From<&PcNavigation> for PcNavigationVO {
    fn from(n: &PcNavigation) -> Self {
        let link = parse_json_opt(&Some(n.link.clone())).unwrap_or_else(|| serde_json::json!({}));
        let link = if link.is_array() && link.as_array().is_some_and(|a| a.is_empty()) {
            serde_json::json!({})
        } else {
            link
        };
        Self {
            id: n.id,
            title: Some(n.title.clone()),
            is_show: Some(n.is_show),
            sort_order: Some(n.sort_order),
            is_blank: Some(n.is_blank),
            link,
            r#type: Some(n.r#type),
            type_name: Some(pc_navigation_type_name(Some(n.r#type))),
            parent_id: Some(n.parent_id),
            icon: Some(n.icon.clone()),
            has_children: 0,
        }
    }
}

/// 上级导航树节点，对应 Java `PcNavigationController#getParentNav` 返回的
/// `List<Tree<Integer>>`（这里按 `id/parentId/title/children` 还原）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcNavTreeVO {
    pub id: i32,
    pub parent_id: i32,
    pub title: String,
    pub children: Vec<PcNavTreeVO>,
}

/// 创建 PC 导航请求，对应 Java `PcNavigationCreateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PcNavigationCreateDTO {
    pub title: Option<String>,
    pub is_show: Option<i32>,
    pub sort_order: Option<i32>,
    pub is_blank: Option<i32>,
    pub link: Option<serde_json::Value>,
    pub r#type: Option<i32>,
    pub parent_id: Option<i32>,
    pub icon: Option<String>,
    /// 入口类型（我方新增）：`qrcode` = 扫码入口，其余/缺省 = 普通链接
    pub entry_type: Option<String>,
    /// 二维码类型（我方新增）：`wecom` 企业微信 / `official` 公众号
    pub qr_type: Option<String>,
    /// 二维码图片 URL（我方新增）
    pub qr_image: Option<String>,
}

/// 更新 PC 导航请求，对应 Java `PcNavigationUpdateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PcNavigationUpdateDTO {
    pub id: Option<i32>,
    pub title: Option<String>,
    pub is_show: Option<i32>,
    pub sort_order: Option<i32>,
    pub is_blank: Option<i32>,
    pub link: Option<serde_json::Value>,
    pub r#type: Option<i32>,
    pub parent_id: Option<i32>,
    pub icon: Option<String>,
    /// 入口类型（我方新增）：`qrcode` = 扫码入口，普通链接为空串
    pub entry_type: Option<String>,
    /// 二维码类型（我方新增）：`wecom` 企业微信 / `official` 公众号
    pub qr_type: Option<String>,
    /// 二维码图片 URL（我方新增）
    pub qr_image: Option<String>,
}

// ————————————————————— PC 分类楼层（pc_cat_floor） —————————————————————

/// PC 分类楼层分页查询，对应 Java `PcCatFloorListDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PcCatFloorListQuery {
    pub is_show: Option<i32>,
    pub keyword: Option<String>,
    pub page: Option<u64>,
    #[serde(alias = "size")]
    pub page_size: Option<u64>,
}

impl PcCatFloorListQuery {
    /// 组装分页参数。
    #[must_use]
    pub fn page_query(&self) -> PageQuery {
        PageQuery {
            page: self.page.unwrap_or(1),
            page_size: self.page_size.unwrap_or(20),
        }
    }
}

/// PC 分类楼层 VO，对应 Java `PcCatFloorVO`（JSON 文本列在此还原为数组）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcCatFloorVO {
    pub cat_floor_id: i32,
    pub cat_floor_name: Option<String>,
    pub category_ids: Vec<i32>,
    pub category_names: Vec<String>,
    pub floor_ico: Option<String>,
    pub hot_cat: Option<String>,
    pub is_show: Option<i32>,
    pub sort_order: Option<i32>,
    pub floor_ico_font: Option<String>,
    pub brand_ids: Vec<i32>,
}

impl From<&PcCatFloor> for PcCatFloorVO {
    fn from(f: &PcCatFloor) -> Self {
        Self {
            cat_floor_id: f.cat_floor_id,
            cat_floor_name: Some(f.cat_floor_name.clone()),
            category_ids: parse_json_opt(&Some(f.category_ids.clone()))
                .and_then(|v| serde_json::from_value::<Vec<i32>>(v).ok())
                .unwrap_or_default(),
            category_names: parse_json_opt(&Some(f.category_names.clone()))
                .and_then(|v| serde_json::from_value::<Vec<String>>(v).ok())
                .unwrap_or_default(),
            floor_ico: Some(f.floor_ico.clone()),
            hot_cat: Some(f.hot_cat.clone()),
            is_show: Some(f.is_show),
            sort_order: Some(f.sort_order),
            floor_ico_font: Some(f.floor_ico_font.clone()),
            brand_ids: parse_json_opt(&Some(f.brand_ids.clone()))
                .and_then(|v| serde_json::from_value::<Vec<i32>>(v).ok())
                .unwrap_or_default(),
        }
    }
}

/// 创建 PC 分类楼层请求，对应 Java `PcCatFloorCreateDTO`
/// （`catFloorName` 由服务端按分类名拼接，忽略入参）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PcCatFloorCreateDTO {
    pub cat_floor_name: Option<String>,
    pub category_ids: Option<Vec<i32>>,
    pub category_names: Option<Vec<String>>,
    pub floor_ico: Option<String>,
    pub hot_cat: Option<String>,
    pub is_show: Option<i32>,
    pub sort_order: Option<i32>,
    pub floor_ico_font: Option<String>,
    pub brand_ids: Option<Vec<i32>>,
}

/// 更新 PC 分类楼层请求，对应 Java `PcCatFloorUpdateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PcCatFloorUpdateDTO {
    pub cat_floor_id: Option<i32>,
    pub cat_floor_name: Option<String>,
    pub category_ids: Option<Vec<i32>>,
    pub category_names: Option<Vec<String>>,
    pub floor_ico: Option<String>,
    pub hot_cat: Option<String>,
    pub is_show: Option<i32>,
    pub sort_order: Option<i32>,
    pub floor_ico_font: Option<String>,
    pub brand_ids: Option<Vec<i32>>,
}

// ————————————————————— 手机分类导航（mobile_cat_nav） —————————————————————

/// 手机分类导航分页查询，对应 Java `MobileCatNavListDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MobileCatNavListQuery {
    pub is_show: Option<i32>,
    pub keyword: Option<String>,
    pub page: Option<u64>,
    #[serde(alias = "size")]
    pub page_size: Option<u64>,
}

impl MobileCatNavListQuery {
    /// 组装分页参数。
    #[must_use]
    pub fn page_query(&self) -> PageQuery {
        PageQuery {
            page: self.page.unwrap_or(1),
            page_size: self.page_size.unwrap_or(20),
        }
    }
}

/// 手机分类导航 VO，对应 Java `MobileCatNavVO`（明细的品牌/子分类/图片列表
/// 由调用方按需补充，这里保留库中可还原的字段）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileCatNavVO {
    pub mobile_cat_nav_id: i32,
    pub category_id: Option<i32>,
    pub category_name: Option<String>,
    pub cat_color: Option<String>,
    pub child_cat_ids: Vec<i32>,
    pub brand_ids: Vec<i32>,
    pub is_show: Option<i32>,
    /// 分类 banner 图片数组
    pub img_url: serde_json::Value,
    pub sort_order: Option<i32>,
    pub cat_name_alias: Option<String>,
}

impl From<&MobileCatNav> for MobileCatNavVO {
    fn from(n: &MobileCatNav) -> Self {
        Self {
            mobile_cat_nav_id: n.mobile_cat_nav_id,
            category_id: Some(n.category_id),
            category_name: None,
            cat_color: Some(n.cat_color.clone()),
            child_cat_ids: parse_json_opt(&Some(n.child_cat_ids.clone()))
                .and_then(|v| serde_json::from_value::<Vec<i32>>(v).ok())
                .unwrap_or_default(),
            brand_ids: parse_json_opt(&Some(n.brand_ids.clone()))
                .and_then(|v| serde_json::from_value::<Vec<i32>>(v).ok())
                .unwrap_or_default(),
            is_show: Some(n.is_show),
            img_url: parse_json_opt(&Some(n.img_url.clone()))
                .unwrap_or_else(|| serde_json::json!([])),
            sort_order: Some(i32::from(n.sort_order)),
            cat_name_alias: n.cat_name_alias.clone(),
        }
    }
}

/// 创建手机分类导航请求，对应 Java `MobileCatNavCreateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MobileCatNavCreateDTO {
    pub category_id: Option<i32>,
    pub cat_color: Option<String>,
    pub child_cat_ids: Option<Vec<i32>>,
    pub brand_ids: Option<Vec<i32>>,
    pub is_show: Option<i32>,
    pub img_url: Option<Vec<serde_json::Value>>,
    pub sort_order: Option<i32>,
    pub cat_name_alias: Option<String>,
}

/// 更新手机分类导航请求，对应 Java `MobileCatNavUpdateDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MobileCatNavUpdateDTO {
    pub mobile_cat_nav_id: Option<i32>,
    pub category_id: Option<i32>,
    pub cat_color: Option<String>,
    pub child_cat_ids: Option<Vec<i32>>,
    pub brand_ids: Option<Vec<i32>>,
    pub is_show: Option<i32>,
    pub img_url: Option<Vec<serde_json::Value>>,
    pub sort_order: Option<i32>,
    pub cat_name_alias: Option<String>,
}

// ————————————————————— 装修分享（decorate_share） —————————————————————

/// 装修分享分页查询，对应 Java `DecorateShareListDTO`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DecorateShareListQuery {
    pub page: Option<u64>,
    #[serde(alias = "size")]
    pub page_size: Option<u64>,
}

impl DecorateShareListQuery {
    /// 组装分页参数。
    #[must_use]
    pub fn page_query(&self) -> PageQuery {
        PageQuery {
            page: self.page.unwrap_or(1),
            page_size: self.page_size.unwrap_or(20),
        }
    }
}

/// 装修分享 VO，对应 Java `DecorateShareVO`。
///
/// 注：Java 侧 `BeanUtils.copyProperties` 因属性名不一致（`shareSn` vs `sn`）
/// 实际回传全空对象，这里按字段真实含义还原，供管理端列表/详情使用。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateShareVO {
    pub share_id: Option<i32>,
    pub sn: Option<String>,
    pub token: Option<String>,
    pub decorate_id: Option<i32>,
    /// token 失效时间（epoch 秒，T1 起）
    pub valid_time: Option<i64>,
    pub create_time: Option<i64>,
    pub update_time: Option<i64>,
    /// 分享导入链接：`/api/home/share/import?sn=..&token=..`
    pub api_url: Option<String>,
}

impl From<&DecorateShare> for DecorateShareVO {
    fn from(s: &DecorateShare) -> Self {
        Self {
            share_id: Some(s.share_id),
            sn: Some(s.share_sn.clone()),
            token: Some(s.share_token.clone()),
            decorate_id: Some(s.decorate_id),
            valid_time: Some(i64::from(s.valid_time) /* T1: epoch 秒 */),
            create_time: Some(i64::from(s.create_time) /* T1: epoch 秒 */),
            update_time: Some(i64::from(s.update_time) /* T1: epoch 秒 */),
            api_url: Some(share_api_url(&s.share_sn, &s.share_token)),
        }
    }
}

/// 分享导入链接（对应 `DecorateShareConstants.API_URL`）。
#[must_use]
pub fn share_api_url(sn: &str, token: &str) -> String {
    format!("/api/home/share/import?sn={sn}&token={token}")
}

// ————————————————————— 装修组件（decorate_discrete） —————————————————————

/// 装修组件 VO，对应 Java `DecorateDiscreteVO`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateDiscreteVO {
    pub id: Option<i32>,
    pub decorate_sn: Option<String>,
    pub decorate_name: Option<String>,
    pub shop_id: Option<i32>,
    /// 模块数据（原样 JSON，Java 侧对 openAdvertising/PcIndexTips 保留原文）
    pub data: Option<serde_json::Value>,
}

impl From<&DecorateDiscrete> for DecorateDiscreteVO {
    fn from(d: &crate::entities::DecorateDiscrete) -> Self {
        Self {
            id: Some(d.id),
            decorate_sn: Some(d.decorate_sn.clone()),
            decorate_name: d.decorate_name.clone(),
            shop_id: Some(d.shop_id),
            data: parse_json_opt(&Some(d.data.clone())),
        }
    }
}

/// 装修组件更新请求，对应 Java `DecorateDiscreteUpdateParam`（按 sn + 店铺 upsert）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateDiscreteUpdateParam {
    #[serde(default)]
    pub id: Option<i32>,
    pub decorate_sn: String,
    #[serde(default)]
    pub decorate_name: Option<String>,
    #[serde(default)]
    pub shop_id: Option<i32>,
    pub data: serde_json::Value,
}

// ————————————————————— 个人中心基础数据 —————————————————————

/// 个人中心菜单项，对应 Java `DecorateDiscreteMenuItemDTO`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateDiscreteMenuItemDTO {
    pub is_show: Option<i32>,
    pub r#type: Option<String>,
    pub pic_title: Option<String>,
    pub pic_thumb: Option<String>,
    pub pic_url: Option<String>,
    pub pic_link: Option<DecorateDiscretePicLink>,
}

/// 菜单链接，对应 Java `DecorateDiscreteMenuItemDTO.PicLink`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateDiscretePicLink {
    pub path: Option<String>,
    pub label: Option<String>,
    pub name: Option<String>,
    pub link: Option<String>,
}

/// 个人中心基础数据 VO，对应 Java `DecorateMemberDataVO<T>`。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecorateMemberDataVO {
    pub menus: Vec<DecorateDiscreteMenuItemDTO>,
}


/// 首页分频道保存校验【原版有·v6.0.1】。
///
/// 口径（对齐 v6 editor/config/channel.ts）：
/// - 频道配置在 `pageModule.channel`，商城频道模块在 `moduleList`、
///   配送频道模块在 `deliveryModuleList`，整页一次保存/发布；
/// - 只有移动端商城首页（decorate_type=1、page_type=1）可启用分频道
///   （门店版门控在编辑器构建期 isStore，后端按页型复核）；
/// - 启用时两频道名称必填、不能同名、最多 4 字，角标最多 4 字；
/// - `deliveryModuleList` 出现时必须是数组；未启用/无配置时不拦截
///   （关闭保留两频道模块，重新开启恢复）。
pub fn validate_decorate_channel(
    data: Option<&serde_json::Value>,
    decorate_type: Option<i32>,
    page_type: i32,
) -> Result<(), String> {
    let Some(data) = data else { return Ok(()) };
    if let Some(delivery) = data.get("deliveryModuleList") {
        if !delivery.is_array() && !delivery.is_null() {
            return Err("配送频道模块数据格式不正确".into());
        }
    }
    let Some(channel) = data
        .get("pageModule")
        .and_then(|pm| pm.get("channel"))
        .filter(|c| c.is_object())
    else {
        return Ok(());
    };
    let enabled = channel
        .get("enabled")
        .and_then(|v| v.as_i64().or_else(|| v.as_bool().map(i64::from)))
        .unwrap_or(0)
        == 1;
    if !enabled {
        return Ok(());
    }
    if decorate_type != Some(1) || page_type != 1 {
        return Err("只有移动端商城首页可以分频道".into());
    }
    let list = channel.get("list").and_then(|v| v.as_array());
    let name_of = |key: &str, idx: usize| -> String {
        list.and_then(|l| {
            l.iter()
                .find(|c| c.get("key").and_then(|k| k.as_str()) == Some(key))
                .or_else(|| l.get(idx))
        })
        .and_then(|c| c.get("name"))
        .and_then(|n| n.as_str())
        .unwrap_or("")
        .trim()
        .to_string()
    };
    let (name0, name1) = (name_of("mall", 0), name_of("delivery", 1));
    if name0.is_empty() || name1.is_empty() {
        return Err("请输入频道名称".into());
    }
    if name0 == name1 {
        return Err("两个频道名称不能相同".into());
    }
    if name0.chars().count() > 4 || name1.chars().count() > 4 {
        return Err("频道名称最多 4 个字".into());
    }
    if let Some(list) = list {
        for item in list {
            let badge = item.get("badge").and_then(|b| b.as_str()).unwrap_or("");
            if badge.chars().count() > 4 {
                return Err("频道角标最多 4 个字".into());
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_csv_filters_invalid_type() {
        let q = DecorateListQuery {
            decorate_type: Some("1,9,2".into()),
            ..Default::default()
        };
        assert_eq!(q.decorate_types(), vec![1, 2]);
    }

    #[test]
    fn list_query_accepts_shop_id_filter() {
        // 店铺筛选【我方新增】：shopId 精确过滤入参可解析，缺省为 None（全部）
        let q: DecorateListQuery = serde_json::from_str(r#"{"shopId":1667501125,"pageType":"1"}"#)
            .expect("shopId 入参应可解析");
        assert_eq!(q.shop_id, Some(1667501125));
        let q_all: DecorateListQuery =
            serde_json::from_str(r#"{"pageType":"1"}"#).expect("无 shopId 应可解析");
        assert_eq!(q_all.shop_id, None);
        // 平台 shop_id = 0 是合法筛选值，不得被当作缺省丢弃
        let q_platform: DecorateListQuery =
            serde_json::from_str(r#"{"shopId":0}"#).expect("shopId=0 应可解析");
        assert_eq!(q_platform.shop_id, Some(0));
    }

    #[test]
    fn list_query_accepts_exclude_shop_id() {
        // 店铺页签口径【我方新增】：excludeShopId=0 表示排除平台、只列商家店铺页
        let q: DecorateListQuery = serde_json::from_str(r#"{"excludeShopId":0,"pageType":"1"}"#)
            .expect("excludeShopId 入参应可解析");
        assert_eq!(q.exclude_shop_id, Some(0));
        assert_eq!(q.shop_id, None);
        let q_all: DecorateListQuery =
            serde_json::from_str(r#"{"pageType":"1"}"#).expect("无 excludeShopId 应可解析");
        assert_eq!(q_all.exclude_shop_id, None);
        // 与 shopId 精确过滤同传时两字段独立保留（仓储层 AND 叠加）
        let q_both: DecorateListQuery =
            serde_json::from_str(r#"{"shopId":5,"excludeShopId":0}"#).expect("同传应可解析");
        assert_eq!(q_both.shop_id, Some(5));
        assert_eq!(q_both.exclude_shop_id, Some(0));
    }

    #[test]
    fn create_dto_accepts_original_string_numbers() {
        let dto: DecorateCreateDTO = serde_json::from_str(
            r#"{"decorateTitle":"测试","sortOrder":"1","decorateType":"2","status":"0"}"#,
        )
        .expect("原版前端把排序/类型作为字符串提交");
        assert_eq!(dto.sort_order, Some(1));
        assert_eq!(dto.decorate_type, Some(2));
        assert_eq!(dto.status, Some(0));
    }

    #[test]
    fn channel_validation_follows_v6_rules() {
        let ok = serde_json::json!({
            "pageModule": {"channel": {"enabled": 1, "list": [
                {"key": "mall", "name": "商城", "badge": ""},
                {"key": "delivery", "name": "配送", "badge": "附近"}
            ]}},
            "moduleList": [],
            "deliveryModuleList": []
        });
        assert!(validate_decorate_channel(Some(&ok), Some(1), 1).is_ok());
        // 非移动首页启用分频道拒绝
        assert!(validate_decorate_channel(Some(&ok), Some(2), 1).is_err());
        assert!(validate_decorate_channel(Some(&ok), Some(1), 3).is_err());
        // 同名/空名/超长拒绝
        let same = serde_json::json!({"pageModule": {"channel": {"enabled": 1, "list": [
            {"key": "mall", "name": "商城"}, {"key": "delivery", "name": "商城"}]}}});
        assert!(validate_decorate_channel(Some(&same), Some(1), 1).is_err());
        let long = serde_json::json!({"pageModule": {"channel": {"enabled": 1, "list": [
            {"key": "mall", "name": "商城频道一"}, {"key": "delivery", "name": "配送"}]}}});
        assert!(validate_decorate_channel(Some(&long), Some(1), 1).is_err());
        // 关闭保留配置不拦截；无配置不拦截；配送列表非数组拒绝
        let off = serde_json::json!({"pageModule": {"channel": {"enabled": 0, "list": []}},
            "deliveryModuleList": [{"type": "storeNav"}]});
        assert!(validate_decorate_channel(Some(&off), Some(2), 3).is_ok());
        assert!(validate_decorate_channel(None, None, 1).is_ok());
        let bad = serde_json::json!({"deliveryModuleList": {"type": "storeNav"}});
        assert!(validate_decorate_channel(Some(&bad), Some(1), 1).is_err());
    }
}
