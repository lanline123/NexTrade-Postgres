#!/usr/bin/env python3
"""迁移时间列 lint（T1 止血）：新迁移的时间列只许 bigint epoch 秒。

规则（用户 2026-12-13 定案）：
- 新时刻列只许 `bigint`（epoch 秒，列注释注单位）；
- 禁 int/integer/smallint 时间列（2038 溢出 + 哨兵混杂）；
- 禁 varchar/text/char 时刻列（日历日用 date、时段用 varchar(5) HH:mm
  并在注释标「墙钟」，此类列名/注释命中白名单语义才放行）；
- 禁无时区 timestamp 新列（timestamptz 亦不推荐，存量统一 bigint）。

存量迁移文件（基线清单 BASELINE_FILES）整文件豁免；新文件逐行检查
CREATE TABLE / ADD COLUMN 中的列定义。误报出口：行尾加
`-- time-lint: allow <理由>`。

用法：python3 tools/check-migration-time.py [迁移目录]（默认 rust/migrations）
退出码：0 通过，1 违规，2 用法错误。
"""
import re
import sys
from pathlib import Path

# T1 落地时已存在的迁移文件（存量豁免；新文件不在此列即受检）
BASELINE_FILES = {
    "001_core_tables.sql",
    "002_pos_tables.sql",
    "003_customer_blacklist.sql",
    "004_auction.sql",
    "005_auto_comment.sql",
    "006_invoice_titles.sql",
    "007_delivery_files.sql",
    "007_refund_apply_initiator.sql",
    "009_aftersale_exchange.sql",
    "010_auction_item_own_product.sql",
    "011_min_buy_count.sql",
    "012_gift_card_scope.sql",
    "013_points_exchange_coupon.sql",
    "014_gift_order.sql",
    "015_site_clone_tables.sql",
    "016_delivery_order_staff_hidden.sql",
    "017_salesman_material_media_type.sql",
    "018_product_sale_channel.sql",
    "019_lottery_share_reward.sql",
    "020_marketing_distribution.sql",
    "021_rider_profile_track.sql",
    "022_kitchen_order.sql",
    "023_pc_navigation_qr_entry.sql",
    "024_pos_weighing.sql",
    "025_delivery_time_slot.sql",
    "026_gallery_share.sql",
    "027_sys_schema_migration_and_update_job.sql",
    "028_proxy_hall.sql",
    "029_order_idempotency.sql",
    "030_hub_member_order_sync.sql",
    "031_sys_client_release.sql",
    "032_site_clone_asset_map.sql",
    "033_shop_mini_program_thirdparty.sql",
    "034_finder_live_record.sql",
    "035_shop_label_auto_rule.sql",
    "036_takeout_aggregation.sql",
    "037_purchase_order_item_partial_unique.sql",
    "038_purchase_payable.sql",
    "039_shop_mini_program_release.sql",
    "040_shop_label_dimension.sql",
    "041_proxy_hall_receiver_coords.sql",
    "042_hub_sso.sql",
    "043_hub_config.sql",
    "044_hub_xorder.sql",
    "045_hub_wallet.sql",
    "046_hub_settle.sql",
    "047_delayed_task.sql",
    "048_two_factor_auth.sql",
    "049_admin_log_structured.sql",
    "050_ai_kefu_agent_confirm.sql",
    "051_parcel_invoice.sql",
    "052_overseas_login_bailian_config.sql",
    "053_shop_sms_mobile.sql",
    "054_offline_claim_register.sql",
    "055_platform_mode_fund.sql",
    "056_order_reschedule_log.sql",
    "057_sf_city_delivery.sql",
    "058_intra_city_min_order_amount_basis.sql",
    "059_vendor_dual_supply.sql",
    "060_huifu_delay_confirm.sql",
    "061_vendor_sku_weight_numeric_10_3.sql",
    "062_credit_refund_restore.sql",
    "063_funds_structure_guard.sql",
    "064_business_unique.sql",
    "065_db4_status_check.sql",
    "066_db4_reference_indexes.sql",
    "067_db4_amount_widen.sql",
    "068_ai_reception.sql",
    "069_ai_knowledge.sql",
    "070_ai_cost_guard.sql",
    "071_ai_guide_image_url.sql",
    "072_permission_authority_seed.sql",
    "073_delayed_task_authority.sql",
    "074_fix2b_orphan_entries.sql",
    "2026-11-18_cross_border_us_ca_region.sql",
    "2026-11-18_product_feed_tables.sql",
    "2026-11-18_sku_default.sql",
    "2026-11-20_hub_federation_tables.sql",
}

TIME_NAME = re.compile(
    r"(_time|_at|_date|time_|^time$|_timestamp|timestamp_|_datetime|datetime_|"
    r"expire|deadline|_day$|birthday|_slot$)",
    re.IGNORECASE,
)
# 日历日/时段墙钟语义：允许 date / varchar(5)
CALENDAR_OK = re.compile(r"(date|birthday|slot|_day$)", re.IGNORECASE)
COL_DEF = re.compile(
    r'^\s*"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+'
    r"(smallint|integer|int|bigint|varchar\s*\(\s*\d+\s*\)|character\s+varying"
    r"(?:\s*\(\s*\d+\s*\))?|text|char\s*\(\s*\d+\s*\)|timestamp(?:tz)?"
    r"(?:\s+(?:with|without)\s+time\s+zone)?|date)(?![a-zA-Z])",
    re.IGNORECASE,
)
ADD_COL = re.compile(
    r'ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+'
    r"(smallint|integer|int|bigint|varchar\s*\(\s*\d+\s*\)|text|timestamp(?:tz)?"
    r"(?:\s+(?:with|without)\s+time\s+zone)?|date)(?![a-zA-Z])",
    re.IGNORECASE,
)


def check_line(fname: str, lineno: int, line: str) -> str | None:
    if "time-lint: allow" in line:
        return None
    m = ADD_COL.search(line) or COL_DEF.match(line)
    if not m:
        return None
    col, typ = m.group(1), re.sub(r"\s+", " ", m.group(2).lower())
    if not TIME_NAME.search(col):
        return None
    base = typ.split("(")[0].strip()
    if base == "bigint":
        return None
    if base == "date" and CALENDAR_OK.search(col):
        return None
    if base in ("varchar", "character varying", "char") and CALENDAR_OK.search(col):
        # 时段墙钟 varchar(5)/日历日串：注释须标墙钟或日期语义
        if "墙钟" in line or "HH:mm" in line or "yyyy-MM-dd" in line:
            return None
        return (f"{fname}:{lineno}: 时间列 {col} {typ} 须在行注释标"
                f"「墙钟 HH:mm」或「yyyy-MM-dd」，否则改 bigint epoch 秒")
    return (f"{fname}:{lineno}: 时间列 {col} 类型 {typ} 违规——"
            f"新时刻列只许 bigint epoch 秒（日历日 date、时段 varchar(5) 墙钟）")


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "rust/migrations")
    if not root.is_dir():
        print(f"迁移目录不存在: {root}", file=sys.stderr)
        return 2
    violations: list[str] = []
    checked = 0
    for path in sorted(root.glob("*.sql")):
        if path.name in BASELINE_FILES:
            continue
        checked += 1
        for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            v = check_line(path.name, i, line)
            if v:
                violations.append(v)
    for v in violations:
        print(v)
    print(f"time-lint: 检查新迁移 {checked} 个，违规 {len(violations)} 处")
    return 1 if violations else 0


if __name__ == "__main__":
    sys.exit(main())
