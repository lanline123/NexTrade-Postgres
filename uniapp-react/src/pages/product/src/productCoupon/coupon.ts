import type { ProductCouponItem } from "@/types/product/product";
import { t } from "@/utils/i18n";

type CouponResponse = ProductCouponItem & {
    id?: number;
    type?: number;
    coupon_id?: number;
    coupon_name?: string;
    coupon_desc?: string;
    coupon_money?: string | number;
    coupon_amount?: string | number;
    coupon_discount?: string | number;
    coupon_type?: number;
    couponUnit?: number;
    coupon_unit?: number;
    reduceType?: number;
    reduce_type?: number;
    send_type?: number;
    use_day?: number;
    delay_day?: number;
    use_start_date?: string | number;
    use_end_date?: string | number;
    min_order_amount?: string | number;
    shop_id?: number;
    limit_user_rank?: string | number[];
    is_new_user?: number;
    is_receive?: number;
    limit_num?: number;
    receive_num?: number;
};

export function offerDate(value?: string | number, withTime = false): string {
    if (!value || Number(value) === 0) return "";
    const number = Number(value);
    if (!Number.isFinite(number)) {
        const date = String(value).replace("T", " ");
        return withTime ? date : date.split(" ")[0].replace(/[-/]/g, ".");
    }
    const date = new Date(number > 1e12 ? number : number * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const day = `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
    return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` : day;
}

function rankIds(value: CouponResponse["limit_user_rank"]) {
    if (typeof value === "string") {
        try {
            value = JSON.parse(value);
        } catch {
            return [];
        }
    }
    return Array.isArray(value) ? value.map(Number).filter(id => id > 0) : [];
}

// 商品接口可能返回数据库字段名和秒级时间戳。receivedCount 是全站领取量，不能用作个人领取数。
export function normalizeCoupon(item: CouponResponse) {
    const amount = Number(item.minOrderAmount ?? item.min_order_amount);
    const name = item.couponName || item.coupon_name || "";
    const audience = item.isNewUser ?? item.is_new_user;
    const ranks = rankIds(item.limitUserRank ?? item.limit_user_rank);
    const member = Number(audience) === 2 || (audience == null && ranks.length > 0);
    const threshold = Number(item.reduceType ?? item.reduce_type) === 2 || !(amount > 0)
        ? t("无门槛")
        : Number(item.couponUnit ?? item.coupon_unit) === 2
          ? t("满{0}件可用", { 0: amount }) : t("满{0}元可用", { 0: amount });
    const start = offerDate(item.useStartDate ?? item.use_start_date);
    const end = offerDate(item.useEndDate ?? item.use_end_date);
    const days = Number(item.useDay ?? item.use_day);
    const delay = Number(item.delayDay ?? item.delay_day);
    let validity = "";
    if (Number(item.sendType ?? item.send_type) === 1) {
        validity = start && end ? `${start} - ${end}` : end ? t("有效期至{0}", { 0: end }) : start;
    } else if (days > 0) {
        validity = delay > 0 ? t("领券{0}天后生效，有效期{1}天", { 0: delay, 1: days })
            : t("领券当日起{0}天内可用", { 0: days });
    }

    const shopId = Number(item.shopId ?? item.shop_id ?? 0);
    return {
        id: Number(item.couponId ?? item.coupon_id ?? item.id),
        name,
        member,
        ranks,
        threshold,
        validity,
        shopId,
        newcomer: Number(audience) === 1,
        description: (item.couponDesc || item.coupon_desc || "").trim(),
        money: String(item.couponMoney ?? item.coupon_money ?? item.coupon_amount ?? ""),
        discount: Number(item.couponType ?? item.coupon_type ?? item.type) === 2 ? Number(item.couponDiscount ?? item.coupon_discount) : null,
        received: Number(item.isReceive ?? item.is_receive) === 1,
        limit: Number(item.limitNum ?? item.limit_num ?? 0),
        count: Number(item.receiveNum ?? item.receive_num ?? 0)
    };
}

export type Coupon = ReturnType<typeof normalizeCoupon>;
