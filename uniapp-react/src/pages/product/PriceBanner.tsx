import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Text, View } from "@tarojs/components";
import FormatPrice from "@/components/format-price/FormatPrice";
import { redirect } from "@/utils";
import { t } from "@/utils/i18n";
import { activityTime, bannerKind, bannerStyle, timerParts, type PriceBanners } from "../../../../shared/product-detail/priceBanner";
import "./priceBanner.scss";

interface Props {
    config?: PriceBanners;
    id: number;
    price: string | number;
    original?: string | number | null;
    group?: Record<string, any>;
    flash?: Record<string, any>;
    discount?: Record<string, any>;
    onSku?: () => void;
    onCoupon?: () => void;
    children: ReactNode;
}

function saleClock(time: number) {
    const date = new Date(time);
    return {
        date: date.getMonth() + 1 + t("月") + date.getDate() + t("日"),
        digits: [date.getHours(), date.getMinutes(), date.getSeconds()].map(n => String(n).padStart(2, "0"))
    };
}

export default function PriceBanner({ config, id, price, original, group, flash, discount, onSku, onCoupon, children }: Props) {
    const activity = group ? "group" : flash ? "flash" : discount ? "discount" : undefined;
    const kind = bannerKind(config, id, activity);
    const style = kind && bannerStyle(kind, config);
    const start = activityTime(group?.startTime);
    const end = activityTime(group?.endTime ?? flash?.seckillEndTime ?? discount?.discountEndTime);
    const launch = kind === "launch" && style ? Number(style.launchAt) || 0 : 0;
    const [now, setNow] = useState(Date.now);
    const target = start > now ? start : end;
    const ticking = !!(style && activity && style.showTimer && target > now && (group ?? flash ?? discount)?.canJoin !== false);
    useEffect(() => {
        if (!kind || (!start && !end && !launch)) return;
        setNow(Date.now());
        if (ticking) {
            const timer = setInterval(() => setNow(Date.now()), 1000);
            return () => clearInterval(timer);
        }
        if (launch > Date.now()) {
            let timer: ReturnType<typeof setTimeout>;
            const schedule = () => {
                const delay = launch - Date.now();
                if (delay <= 0) setNow(Date.now());
                else timer = setTimeout(schedule, Math.min(delay + 10, 2147483647));
            };
            schedule();
            return () => clearTimeout(timer);
        }
    }, [ticking, start, end, launch, kind]);

    const amount = group ? group.grouponPrice : price;
    if (!style || !kind || (kind === "launch" && launch <= now) || amount == null || amount === "" ||
        !Number.isFinite(Number(amount)) || Number(amount) < 0 || (group ?? flash ?? discount)?.canJoin === false) {
        return <>{children}</>;
    }
    const clock = launch ? saleClock(launch) : null;
    const remaining = timerParts(target, now);
    const digits = clock?.digits ?? remaining.digits;
    const action = style.action === "sku" ? onSku : style.action === "coupon" ? onCoupon :
        style.action === "link" && style.target?.link ? () => redirect({ url: style.target!.link }) : undefined;
    const chip = !activity && !launch && style.label && (style.action === "label" || action);
    const timeLabel = clock ? style.label : start > now ? t("距开始") : t("距结束");
    const main = { fontSize: style.fontSize * 2 + "rpx", fontWeight: "600", color: style.color };
    return <View className="pd-price-banner">
        <View className="pd-price-band" style={{ background: `linear-gradient(110deg, ${style.start}, ${style.end})`, color: style.color }}>
            <View className="pd-price-main">
                {activity && <View className="pd-price-activity">
                    {style.label && <Text>{t(style.label)}</Text>}
                    {group && Number(group.currentGroupNum ?? group.minGroupNum) > 0 && <Text>{group.currentGroupNum ?? group.minGroupNum}{t("人团")}</Text>}
                </View>}
                <View className="pd-price-amount">
                    <FormatPrice displayPrice hideZeroDecimals priceData={amount} fontStyle={main}
                        currencyStyle={{ ...main, fontSize: "28rpx" }} decimalsStyle={{ ...main, fontSize: "34rpx" }} />
                    {style.showOriginal && Number(original) > Number(amount) && <View className="pd-price-strike">
                        <FormatPrice displayPrice hideZeroDecimals priceData={original} isBottom={false}
                            fontStyle={{ fontSize: "26rpx", textDecoration: "line-through", color: style.color }} />
                    </View>}
                </View>
            </View>
            {chip && <View className="pd-price-chip" style={{ background: style.button, color: style.accent }} onClick={action}>
                <Text>{t(style.label)}</Text>{action && <Text className="pd-price-arrow">›</Text>}
            </View>}
            {(clock || (activity && style.showTimer && target > 0)) && <View className="pd-price-clock">
                <Text>{target > 0 && target <= now && !clock ? t("活动已结束") : timeLabel}</Text>
                {(clock || target > now) && <View className="pd-price-digits">
                    {clock ? clock.date : remaining.days > 0 ? remaining.days + t("天") : ""}
                    {digits.map((digit, i) => <Fragment key={i}>{i > 0 && ":"}<Text style={{ background: style.button, color: style.accent }}>{digit}</Text></Fragment>)}
                </View>}
            </View>}
        </View>
        {!!style.note && <View className="pd-price-note" style={{ color: style.accent }}>{t(style.note)}</View>}
    </View>;
}
