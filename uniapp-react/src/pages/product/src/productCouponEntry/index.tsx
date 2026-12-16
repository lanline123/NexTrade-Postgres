import { Text, View } from "@tarojs/components";
import { t } from "@/utils/i18n";
import "./index.scss";

/**
 * 商详优惠券入口条（共享组件）：A1 普通 / A1 活动 / A3 普通 / A3 活动四处共用。
 * 原版四处各写一套、类名与弹层 coupon-content 撞名靠 Vue scoped 隔离；
 * 我方全局样式无隔离，收敛为一处唯一类名 pd-coupon-entry-*，形态紧凑灰条不变。
 * A2 活动卡形态不同，不在此列。点击统一打开共享优惠券弹层（productCoupon）。
 */
export type ProductCouponEntryVariant = "inline" | "overseas" | "activity" | "overseas-activity";

interface Props {
    title: string;
    onClick: () => void;
    variant?: ProductCouponEntryVariant;
}

export default function ProductCouponEntry({ title, onClick, variant = "inline" }: Props) {
    return (
        <View className={`pd-coupon-entry pd-coupon-entry--${variant}`} onClick={onClick}>
            <View className="pd-coupon-entry-title line1">{title}</View>
            <View className="pd-coupon-entry-more">
                {t("更多优惠券")}
                <Text className="iconfont-h5 icon-a-gengduo20" />
            </View>
        </View>
    );
}
