//! 平台联邦 P1 服务（设计 `~/workspace/hub-federation-design/proposal.md`）。
//!
//! 来源标注：**我方新增**——原版 tigshop 无实例联邦概念。本服务实现：
//! 开关体系（§2，config 表 `federationSettings` 单行 JSON，口径同 systemMode）、
//! 通用凭证（§4，新表族 hub_credential*，不改 feed 旧表；商品范围/价格规则
//! 复用 product_feed 的 FeedAudience 纯口径）、三档连接与配对（§3）、
//! 商品上行聚合（§5，拉取为主）、心跳与注册表（§8）。
//!
//! 二期（迁移 028）续补「同步核」：会员同步（§6.1/§6.2/§6.4：全局 ID 映射、
//! 手机号匹配与冲突队列、资料快照后写优先、锚点核对）与订单头级上行
//! （§7.1：幂等 + 版本守卫）。推送类端点按 §9.3 加 HMAC 签名：签名密钥为
//! secret 的 SHA-256 摘要（中枢侧只存哈希、永不存明文，故以摘要为共享密钥，
//! 与设计「hmac(secret, …)」等价强度）。
//!
//! 三期（迁移 042 起，设计 `~/workspace/federation-phase3/DESIGN.md`）续补：
//! 登录互认（§6.3 授权码模式，042）、配置分发（§8.3，043）、跨店下单
//! （§7.2，044）、中央账本（§6.5，045）、跨站结算（§11，046）。账本与
//! 结算只记账与生成结算单，不做真实跨站资金划拨（资金红线）。
//!
//! 安全口径：入站钥 secret 只存 SHA-256 哈希、明文仅签发时回一次；
//! 出站钥 secret 以 AES-GCM 加密落库（主密钥 env `NEXTTRADE_FED_SECRET_KEY`，
//! 32 字节 hex 或 base64，永不入库/日志）；配对码与 claim token 只存哈希。

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use hmac::{Hmac, Mac};
use rust_decimal::Decimal;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use nextrade_common::utils;
use nextrade_core::models::catalog::product_feed::{
    expand_categories, validate_rule, FeedAudience, FeedProductListQuery, PriceRule,
    SCOPE_CATEGORIES, SCOPE_PRODUCTS,
};
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

use crate::catalog::product_feed::ProductFeedService;

mod aggregation;
mod catalog;
mod common;
mod config_sync;
mod credentials;
mod members;
mod orders;
mod pairing;
mod settings;
mod settlement;
mod sso;
mod wallet;
mod xorders;

use common::{
    config_package_signature, constant_time_eq, decimal_of, gen_pairing_code, hex_decode,
    hub_signature, normalize_pairing_code, up_scopes_for_modules, verify_signature_with_hash,
};

/// 本实例对外版本号（meta / 心跳上报用）。
const INSTANCE_VERSION: &str = env!("CARGO_PKG_VERSION");
/// 联邦 API 版本标识。
const API_VERSION: &str = "hub/v1";
/// 聚合拉取单页大小与页数上限（防对端异常数据打爆内存）。
const SYNC_PAGE_SIZE: u64 = 100;
const SYNC_MAX_PAGES: u64 = 50;
/// 聚合时拉详情快照的单次上限。
const SYNC_MAX_DETAILS: usize = 500;

/// 平台联邦服务。
pub struct FederationService {
    repos: Arc<Repositories>,
    feed: Arc<ProductFeedService>,
    /// 凭证分钟级限流窗口：credential_id → (窗口起始秒, 计数)。
    rate_windows: Mutex<HashMap<i32, (i64, u32)>>,
    /// 凭证用量节流回写：credential_id → 上次回写秒。
    last_touch: Mutex<HashMap<i32, i32>>,
}

impl FederationService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>, feed: Arc<ProductFeedService>) -> Self {
        Self {
            repos,
            feed,
            rate_windows: Mutex::new(HashMap::new()),
            last_touch: Mutex::new(HashMap::new()),
        }
    }

    fn repo(&self) -> &nextrade_infrastructure::db::repo::hub::federation::HubFederationRepository {
        &self.repos.hub.federation
    }

    fn now(&self) -> i32 {
        i32::try_from(utils::now_seconds()).unwrap_or(i32::MAX)
    }

}

#[cfg(test)]
mod tests {
    use super::*;
    /// 拆分后源码拼接（TD-003 后续拆分）：子模块全文 + common + mod.rs（置尾，
    /// 保证 fn_body 按名查找先命中真实定义、而非本测试模块的字面量）。
    const SVC_SRC: &str = concat!(
        include_str!("settings.rs"),
        include_str!("credentials.rs"),
        include_str!("catalog.rs"),
        include_str!("pairing.rs"),
        include_str!("aggregation.rs"),
        include_str!("members.rs"),
        include_str!("orders.rs"),
        include_str!("config_sync.rs"),
        include_str!("xorders.rs"),
        include_str!("settlement.rs"),
        include_str!("wallet.rs"),
        include_str!("sso.rs"),
        include_str!("common.rs"),
        include_str!("mod.rs"),
    );
    /// 截取某个 `pub async fn` 的函数体（到下一个同级函数签名为止），
    /// 结构断言一律限定在函数体内，避免被文件其它位置的同名串误命中
    /// （含本测试模块自己的断言字面量——它们都在被截函数体之后）。
    fn fn_body<'a>(src: &'a str, sig: &str) -> &'a str {
        let start = src.find(sig).unwrap_or_else(|| panic!("应存在函数 {sig}"));
        let rest = &src[start + sig.len()..];
        let end = rest
            .find("\n    pub async fn ")
            .or_else(|| rest.find("\n    async fn "))
            .unwrap_or(rest.len());
        &rest[..end]
    }

    /// 回环双写修复的模式口径：同一把钥的入站行（签发方）与出站行（持有方）
    /// 必须能在同库共存——唯一索引是 (access_key, direction) 复合，
    /// 而非单列 access_key；存量迁移按名拆旧建新。
    #[test]
    fn credential_unique_index_is_key_plus_direction() {
        let migration = include_str!(
            "../../../../../deploy/pg/2026-11-21_hub_credential_access_key_dir.sql"
        );
        assert!(
            migration.contains("DROP INDEX IF EXISTS uk_hub_credential_access_key"),
            "存量迁移应先拆旧单列唯一索引"
        );
        assert!(
            migration.contains("ON hub_credential (access_key, direction)"),
            "存量迁移应建 (access_key, direction) 复合唯一索引"
        );
        for create_sql in [
            include_str!("../../../../../deploy/pg/2026-11-20_hub_federation.sql"),
            include_str!("../../../../../migrations/2026-11-20_hub_federation_tables.sql"),
        ] {
            assert!(
                create_sql.contains("ON hub_credential (access_key, direction)"),
                "新建表 SQL 应直接建复合唯一索引"
            );
            assert!(
                !create_sql.contains("ON hub_credential (access_key);"),
                "新建表 SQL 不应再有单列唯一索引"
            );
        }
    }

    /// 鉴权必须定向取入站行：回环时同一 access_key 有入站/出站两行，
    /// 按钥裸查取行不确定，出站行（secret_enc、无哈希）绝不能进鉴权。
    #[test]
    fn authenticate_resolves_inbound_twin_only() {
        let src = SVC_SRC;
        let body = fn_body(src, "pub async fn authenticate");
        assert!(
            body.contains("find_inbound_credential_by_access_key("),
            "authenticate 应走入站定向查找"
        );
        let repo_src = include_str!("../../../../infrastructure/src/db/repo/hub/federation.rs");
        let finder = fn_body(repo_src, "pub async fn find_inbound_credential_by_access_key");
        assert!(
            finder.contains("direction = 1"),
            "入站定向查找的 SQL 必须带 direction = 1 条件"
        );
    }

    /// poll 复用不变量：已落库的上行钥复用检查必须排在一切远程调用之前
    /// （中枢 token 已烧毁，远程状态查询必失败），且批准模块先于领取落本地。
    #[test]
    fn poll_link_reuses_stored_up_credential_before_remote_calls() {
        let src = SVC_SRC;
        let body = fn_body(src, "pub async fn poll_link");
        let reuse = body
            .find("find_link_credential(")
            .expect("poll_link 应有按连接查已落库出站行的复用检查");
        let status_call = body
            .find("\"/api/hub/v1/pair/status\"")
            .expect("poll_link 应调 pair/status");
        assert!(
            reuse < status_call,
            "复用检查必须在 pair/status 远程调用之前"
        );
        let persist_modules = body
            .find("update_link_approved_modules(")
            .expect("领取前应先把批准模块落本地");
        let activate_call = body
            .find("\"/api/hub/v1/pair/activate\"")
            .expect("poll_link 应调 pair/activate");
        assert!(
            persist_modules < activate_call,
            "批准模块落库必须在 pair/activate 领取之前"
        );
        assert!(
            body.contains("find_credential_by_key_dir_link("),
            "落钥前应按（钥, 方向, 连接）做复用守卫"
        );
    }

    /// 孤儿补偿不变量：配对三处落行流程失败时必须补偿删除已落的行——
    /// claim/initiate 删凭证+连接；activate 先归零连接指针再删上行钥。
    #[test]
    fn pairing_flows_compensate_orphans_on_failure() {
        let src = SVC_SRC;
        let claim = fn_body(src, "pub async fn pair_claim");
        assert!(
            claim.contains("delete_credential(") && claim.contains("delete_link("),
            "pair_claim 失败须补偿删除已落的出站凭证与连接行"
        );
        let initiate = fn_body(src, "pub async fn initiate_pairing");
        assert!(
            initiate.contains("delete_credential(") && initiate.contains("delete_link("),
            "initiate_pairing 失败须补偿删除已落的下行钥与本地连接行"
        );
        let activate = fn_body(src, "pub async fn pair_activate");
        assert!(
            activate.contains("delete_credential("),
            "pair_activate 回填失败须删除已落的上行钥"
        );
        assert!(
            activate.contains("update_link_credentials(link.link_id, 0"),
            "pair_activate 补偿须先把连接的上行指针归零再删钥"
        );
    }

    /// 删连接清映射不变量（2026-11-21 验收观察项）：repo delete_link 必须在
    /// 同一事务内先删该连接的 hub_product_map、再删 hub_link 本体——删后该
    /// link 的映射为 0、无孤儿残留；且不得触碰审计流水 hub_call_log。
    /// 服务层不得再走「分页扫映射置已断开保留」的旧路径。
    #[test]
    fn delete_link_clears_product_maps_in_same_transaction() {
        let repo_src = include_str!("../../../../infrastructure/src/db/repo/hub/federation.rs");
        let body = fn_body(repo_src, "pub async fn delete_link");
        let maps = body
            .find("DELETE FROM hub_product_map WHERE link_id")
            .expect("repo delete_link 应删除该连接的聚合映射");
        let link = body
            .find("DELETE FROM hub_link WHERE link_id")
            .expect("repo delete_link 应删除连接本体");
        assert!(maps < link, "必须先删映射、再删连接本体");
        assert!(
            body.contains("pool.begin()") && body.contains("commit()"),
            "映射删除与连接本体删除必须在同一事务内"
        );
        assert!(
            !body.contains("hub_call_log"),
            "调用日志属审计流水，删连接不得触碰"
        );
        let src = SVC_SRC;
        let svc = fn_body(src, "pub async fn delete_link");
        assert!(
            !svc.contains("set_map_state"),
            "服务层 delete_link 不应再把映射置已断开保留"
        );
        assert!(
            svc.contains("delete_link(link_id)"),
            "服务层 delete_link 应收口到 repo 的事务删除"
        );
    }

    /// 删凭证清映射不变量（二期续补 delete_link 同款口径）：单向接入
    /// （type-② 出站凭证直连聚合）的映射行 link_id=0、只挂 credential_id，
    /// 删该凭证必须同事务清掉这些行，否则永久孤儿。
    #[test]
    fn delete_credential_clears_product_maps_too() {
        let repo_src = include_str!("../../../../infrastructure/src/db/repo/hub/federation.rs");
        let body = fn_body(repo_src, "pub async fn delete_credential");
        assert!(
            body.contains("\"hub_product_map\""),
            "repo delete_credential 的级联表清单应含 hub_product_map"
        );
        assert!(
            body.contains("WHERE credential_id"),
            "映射清理应按 credential_id 定向删除"
        );
    }

    /// 推送签名往返：发送方用明文 secret 的 SHA-256 摘要签名，接收方用
    /// secret_hash（同一摘要的 hex）必须验得过；篡改 body/签名必须验不过；
    /// 超窗时间戳必须拒。
    #[test]
    fn push_signature_roundtrip_and_tamper_rejection() {
        let secret = "fed_test_secret_0123456789abcdef";
        let body = r#"{"events":[]}"#;
        let ts = utils::now_seconds();
        let key = Sha256::digest(secret.as_bytes());
        let sig = hub_signature(&key, ts, body);
        let hash = utils::sha256_hex(secret);
        verify_signature_with_hash(&hash, ts, &sig, body).expect("同密钥签名应验过");
        assert!(
            verify_signature_with_hash(&hash, ts, &sig, "{\"events\":[1]}").is_err(),
            "body 被篡改必须验签失败"
        );
        assert!(
            verify_signature_with_hash(&hash, ts, "deadbeef", body).is_err(),
            "伪造签名必须失败"
        );
        assert!(
            verify_signature_with_hash(&hash, ts - 3600, &sig, body).is_err(),
            "超窗时间戳必须拒"
        );
    }

    /// 会员同步守则：未验证手机号绝不自动匹配（进冲突队列）、换号撞号
    /// 进冲突、已有映射只做快照后写优先——三条都在 apply_member_event 内。
    #[test]
    fn member_sync_guards_verified_mobile_and_conflicts() {
        let src = SVC_SRC;
        let body = fn_body(src, "async fn apply_member_event");
        assert!(
            body.contains("CONFLICT_UNVERIFIED_MOBILE"),
            "未验证手机号应入冲突队列"
        );
        assert!(
            body.contains("CONFLICT_MOBILE_CLAIMED"),
            "换号撞号应入冲突队列"
        );
        assert!(
            body.contains("decide_member_match("),
            "新面孔匹配应走纯函数裁决"
        );
        assert!(
            body.contains("stamp >= row.profile_updated_at"),
            "已有映射快照更新应有后写优先守卫"
        );
    }

    /// 订单上行守则：幂等 upsert + status_version 版本守卫，旧版本跳过。
    #[test]
    fn order_report_has_version_guard() {
        let src = SVC_SRC;
        let body = fn_body(src, "pub async fn receive_order_report");
        assert!(
            body.contains("item.status_version >= old.status_version"),
            "订单上报应有版本守卫"
        );
        assert!(
            body.contains("upsert_order_summary("),
            "订单上报应走幂等 upsert"
        );
    }

    /// 三期④：上行 scope 派生——会员模块批复必须带 wallet.post（账本上行钥），
    /// 未批会员模块时不得派生（防越权记账）。
    #[test]
    fn up_scopes_include_wallet_post_with_member_module() {
        let src = SVC_SRC;
        let body = fn_body(src, "fn up_scopes_for_modules");
        assert!(body.contains("SCOPE_WALLET_POST"), "会员模块派生缺 wallet.post");
        let member = up_scopes_for_modules(MODULE_MEMBER);
        assert_ne!(member & SCOPE_WALLET_POST, 0);
        let product_only = up_scopes_for_modules(MODULE_PRODUCT);
        assert_eq!(product_only & SCOPE_WALLET_POST, 0);
    }

    /// 三期②配置包签名：同钥同串稳定、任一字段篡改即变（成员验签的根基）。
    #[test]
    fn config_package_signature_is_stable_and_tamper_sensitive() {
        let key = [7u8; 32];
        let a = config_package_signature(&key, 3, 5, "abc123");
        let b = config_package_signature(&key, 3, 5, "abc123");
        assert_eq!(a, b);
        assert_eq!(a.len(), 64);
        assert_ne!(a, config_package_signature(&key, 4, 5, "abc123"));
        assert_ne!(a, config_package_signature(&key, 3, 6, "abc123"));
        assert_ne!(a, config_package_signature(&key, 3, 5, "abc124"));
        assert_ne!(a, config_package_signature(&[8u8; 32], 3, 5, "abc123"));
    }
    /// 拆分回归兜底（TD-003 后续拆分前置）：公开 API 面清单——109 个 pub 方法
    /// 必须逐一在源码中以原签名形态存在，拆分丢方法/改名即红。
    #[test]
    fn public_api_surface_is_complete() {
        let src = SVC_SRC;
        for name in [
            "new",
            "get_settings",
            "save_settings",
            "gate",
            "overview",
            "list_credentials",
            "credential_detail",
            "create_credential",
            "update_credential",
            "reset_credential_secret",
            "delete_credential",
            "save_override",
            "delete_override",
            "from_feed_key",
            "audience_for_credential",
            "authenticate",
            "record_call",
            "list_call_logs",
            "hub_meta",
            "hub_categories",
            "hub_products",
            "hub_product_detail",
            "create_pairing_code",
            "list_pairing_codes",
            "revoke_pairing_code",
            "pair_claim",
            "pair_status",
            "pair_activate",
            "list_links",
            "approve_link",
            "reject_link",
            "set_link_status",
            "delete_link",
            "initiate_pairing",
            "poll_link",
            "send_heartbeat",
            "receive_heartbeat",
            "update_endpoint",
            "list_aggregation",
            "set_map_state",
            "sync_aggregation",
            "verify_push_signature",
            "receive_member_sync",
            "hub_member_query",
            "hub_member_anchor",
            "sync_members",
            "list_members",
            "list_member_conflicts",
            "resolve_member_conflict",
            "receive_order_report",
            "report_orders",
            "list_order_summaries",
            "config_packages",
            "receive_config_ack",
            "publish_config_package",
            "list_config_packages",
            "revoke_config_package",
            "list_config_acks",
            "pull_config",
            "decide_config_apply",
            "list_config_applies",
            "xorder_create",
            "xorder_my_list",
            "xorder_detail",
            "xorder_cancel",
            "on_cross_order_paid",
            "xorder_route_retry",
            "xorder_refund_sub",
            "receive_sub_status",
            "receive_order_reserve",
            "receive_order_route",
            "receive_order_release",
            "receive_order_refund",
            "list_xorders_admin",
            "list_xorder_routes_admin",
            "sync_route_status",
            "gen_xorder_settle_line",
            "gen_xorder_refund_settle_line",
            "receive_settle_returns",
            "receive_settle_statements",
            "receive_settle_confirm",
            "generate_statement",
            "confirm_statement_admin",
            "mark_statement_settled",
            "set_settle_line_status",
            "reprice_settle_lines",
            "open_settle_account_admin",
            "adjust_settle_account_admin",
            "list_settle_accounts_admin",
            "list_settle_lines_admin",
            "list_settle_statements_admin",
            "receive_wallet_post",
            "receive_wallet_balance",
            "admin_wallet_post",
            "list_wallet_accounts_admin",
            "list_wallet_lines_admin",
            "release_expired_freezes",
            "wallet_post_to_hub",
            "merge_wallet",
            "list_wallet_mirrors_admin",
            "sso_auth_request",
            "sso_exchange",
            "sso_request_info",
            "sso_consent",
            "sso_options",
            "sso_start",
            "sso_callback",
            "list_sso_requests",
            "list_sso_states"
        ] {
            assert!(
                src.contains(&format!("pub async fn {name}("))
                    || src.contains(&format!("pub fn {name}(")),
                "公开方法缺失或改名：{name}"
            );
        }
    }

    /// 配对码形态：24 位大写 hex 分 4 组以 `-` 连接；归一化去分隔/空白转大写。
    #[test]
    fn pairing_code_format_and_normalization() {
        let code = gen_pairing_code();
        let groups: Vec<&str> = code.split('-').collect();
        assert_eq!(groups.len(), 4, "配对码应为 4 组：{code}");
        for g in &groups {
            assert_eq!(g.len(), 6, "每组 6 位：{code}");
            assert!(
                g.chars().all(|c| c.is_ascii_hexdigit() && !c.is_lowercase()),
                "每组应为大写 hex：{code}"
            );
        }
        let normalized = normalize_pairing_code(&code);
        assert_eq!(normalized.len(), 24);
        assert_eq!(normalized, code.replace('-', ""));
        assert_eq!(normalize_pairing_code(" ab-cd 12 "), "ABCD12");
        assert_eq!(normalize_pairing_code("abcd12"), "ABCD12");
    }

    /// 恒定时间比较：等值真、任一字节不同假、长度不同假。
    #[test]
    fn constant_time_eq_compares_bytes() {
        assert!(constant_time_eq(b"abc123", b"abc123"));
        assert!(!constant_time_eq(b"abc123", b"abc124"));
        assert!(!constant_time_eq(b"abc123", b"abc12"));
        assert!(constant_time_eq(b"", b""));
    }

    /// Decimal 解析容错：数值/数字串照单全收，非法与缺省归零。
    #[test]
    fn decimal_of_tolerates_shapes() {
        assert_eq!(decimal_of(None), Decimal::ZERO);
        assert_eq!(decimal_of(Some(&json!(12.5))), Decimal::new(125, 1));
        assert_eq!(decimal_of(Some(&json!("3.25"))), Decimal::new(325, 2));
        assert_eq!(decimal_of(Some(&json!("abc"))), Decimal::ZERO);
        assert_eq!(decimal_of(Some(&json!(true))), Decimal::ZERO);
    }

    /// hex 解码：往返一致；奇数长度/非法字符拒绝；首尾空白容忍。
    #[test]
    fn hex_decode_roundtrip_and_rejects_garbage() {
        assert_eq!(hex_decode("00ff10"), Some(vec![0u8, 255, 16]));
        assert_eq!(hex_decode("0"), None);
        assert_eq!(hex_decode("zz"), None);
        assert_eq!(hex_decode(" 0a "), Some(vec![10u8]));
        assert_eq!(hex_decode(""), Some(vec![]));
    }

    /// 推送签名已知答案：HMAC-SHA256(key, "{ts}.{body}") 的 hex，钉死拼接与算法。
    #[test]
    fn hub_signature_known_answer() {
        let key = [0x2au8; 32];
        assert_eq!(
            hub_signature(&key, 1_700_000_000, r#"{"a":1}"#),
            "3023d77cf8a53e044fce96421b09aee6613b4eb7ba1b285aca878868b3c62aba"
        );
    }

    /// scope 派生基础集：无任何模块批复时只有基础三件，不得夹带业务 scope。
    #[test]
    fn up_scopes_base_set_without_modules() {
        let base = up_scopes_for_modules(0);
        assert_eq!(
            base,
            SCOPE_META_READ | SCOPE_STATS_REPORT | SCOPE_CONFIG_PULL
        );
        assert_eq!(base & SCOPE_PRODUCT_PUSH, 0);
        assert_eq!(base & SCOPE_ORDER_REPORT, 0);
        assert_eq!(base & SCOPE_MEMBER_SYNC, 0);
        let order = up_scopes_for_modules(MODULE_ORDER);
        assert_ne!(order & SCOPE_ORDER_REPORT, 0);
        assert_eq!(order & SCOPE_MEMBER_SYNC, 0);
    }
}
