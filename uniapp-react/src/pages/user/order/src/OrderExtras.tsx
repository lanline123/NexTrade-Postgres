import { useEffect, useState } from "react";
import { View, Text, ScrollView } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { ArrowRight, Location, Order, Phone, Refresh, Store } from "@nutui/icons-react-taro";
import { getGuessLike } from "@/api/common";
import { getShopDetail } from "@/api/shop/shop";
import type { ShopDetailItem } from "@/types/shop/shop";
import { useConfigStore } from "@/store/config";
import type { GuessLikeProductList } from "@/types/common";
import type { OrderInfoResponseItem } from "@/types/user/order";
import TigImage from "@/components/tig/tig-image/TigImage";
import FormatPrice from "@/components/format-price/FormatPrice";
import { t } from "@/utils/i18n";

export function Destination({ order, pickup, local, service, call, visit }: {
    order: OrderInfoResponseItem; pickup: boolean; local: boolean; service: boolean;
    call: (phone: string) => void; visit: (id: number) => void;
}) {
    const point = order.pickupDetail as (typeof order.pickupDetail & {
        pickupName?: string; contactMobile?: string; shopContact?: { latitude?: number; longitude?: number };
    }) | undefined;
    const store = pickup || local || service;
    const shopId = point?.shopId ?? order.shopId;
    const [shop, setShop] = useState<ShopDetailItem>();
    useEffect(() => {
        if (!store || !shopId || point?.shopTitle || order.shop?.shopTitle) return;
        let current = true;
        getShopDetail(shopId).then(data => { if (current) setShop(data); }).catch(() => {});
        return () => { current = false; };
    }, [store, shopId, point?.shopTitle, order.shop?.shopTitle]);
    const name = store && (point?.shopTitle || point?.pickupName || order.shop?.shopTitle || shop?.shopTitle);
    const phone = point?.contactMobile || order.shop?.kefuPhone || shop?.contactMobile || shop?.kefuPhone;
    const lat = Number(point?.latitude ?? point?.shopContact?.latitude);
    const lng = Number(point?.longitude ?? point?.shopContact?.longitude);
    const canNavigate = !!lat && !!lng && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    const address = pickup ? "" : order.userAddress || order.address;
    const contact = [order.consignee, order.mobile].filter(Boolean).join("  ");
    const reservation = order.orderReservation;
    if (!name && !address && !pickup && !service && !local) return null;
    return <View className="od-destination">
        {store && <View className="od-store">
            <Store size={16} />
            <View className="od-place" onClick={() => shopId != null && visit(shopId)}>
                <View className="line1">{name || (pickup ? t("到店自提") : service ? t("预约服务") : t("同城配送"))}</View>
                {!!point?.address && <View className="od-muted">{point.address}</View>}
            </View>
            {phone && <View className="od-contact" onClick={() => call(phone)}><Phone size={15} />{t("电话")}</View>}
            {canNavigate && <View className="od-contact" onClick={() => Taro.openLocation({
                latitude: lat, longitude: lng, name: name || "", address: point?.address || "",
                fail: () => Taro.showToast({ title: t("无法打开地图"), icon: "none" })
            })}><Location size={15} />{t("导航")}</View>}
        </View>}
        {(address || contact) && <View className={store ? "od-stop" : "od-address"}>
            {!store && <Location size={16} />}
            <View>{address}{contact && <View className={address ? "od-muted" : ""}>{contact}</View>}</View>
        </View>}
        {pickup && order.pickupCode && <View className="od-code">{t("自提码")} {order.pickupCode}</View>}
        {pickup && order.expectPickupTime && <View className="od-code">{t("自提时间")} {order.expectPickupTime}</View>}
        {reservation?.reservationDate && <View className="od-code">{t("预约时间")} {reservation.reservationDate} {[reservation.startTime, reservation.endTime].filter(Boolean).join("–")}</View>}
    </View>;
}

export function OrderExtras({ order, refunded, open }: {
    order: OrderInfoResponseItem; refunded: boolean; open: (id: number, shop?: number) => void;
}) {
    const enabled = useConfigStore(s => s.isGuestLikeGoods);
    const [products, setProducts] = useState<GuessLikeProductList[]>([]);
    const [offset, setOffset] = useState(0);
    const [selected, setSelected] = useState(0);
    const items = order.items.filter(item => !item.isGift && item.productId > 0);
    const active = items[selected] || items[0];
    useEffect(() => {
        if (Number(enabled) !== 1) return;
        let alive = true;
        getGuessLike({ page: 1, size: 20 }).then(list => {
            if (alive && Array.isArray(list)) setProducts(list.filter(p => p.productId && !order.items.some(i => i.productId === p.productId)));
        }).catch(() => { if (alive) setProducts([]); });
        return () => { alive = false; };
    }, [enabled, order.orderId]);
    function tile(p: GuessLikeProductList) {
        return <View key={p.productId} className="od-tile" onClick={() => open(p.productId, p.shopId)}>
            <View className="od-photo"><TigImage src={p.picThumb || p.picUrl} /></View>
            <View className="user-order-info-line2">{p.productName}</View>
            <View className="od-cost">
                {p.productPrice != null && <FormatPrice priceData={p.productPrice} withExact showText={false} />}
                {p.productPrice != null && Number(p.marketPrice) > Number(p.productPrice) &&
                    <View className="od-old"><FormatPrice priceData={p.marketPrice} withExact showText={false} /></View>}
            </View>
        </View>;
    }
    const suggestions = [...products.slice(offset), ...products.slice(0, offset)];
    return <>
        {!refunded && active && <View className="od-support">
            <View>{t("商品保障")}</View>
            {items.length > 1 && <ScrollView scrollX className="od-switch">
                {items.map((item, index) => <Text className={selected === index ? "chosen" : ""} key={item.itemId}
                    onClick={() => setSelected(index)}>{item.productName}</Text>)}
            </ScrollView>}
            <View className="od-guide" onClick={() => open(active.productId, active.shopId)}>
                <Order size={20} color="#909db0" />
                <View>{t("使用保障")}<View className="od-muted">{t("查看商品详情与服务说明")}</View></View>
                <ArrowRight size={13} color="#999" />
            </View>
        </View>}
        {refunded && products.length > 0 && <View className="od-alternatives">
            <View className="od-pair">{t("商品不满意？再挑挑看")}
                {products.length > 4 && <View onClick={() => setOffset((offset + 4) % products.length)}>{t("换一换")} <Refresh size={13} /></View>}
            </View>
            <ScrollView scrollX key={offset} className="od-strip">{suggestions.slice(0, 8).map(tile)}</ScrollView>
        </View>}
        {products.length > 0 && <>
            <View className="od-caption">{t("商品推荐")}</View>
            <View className="od-grid">{products.map(tile)}</View>
        </>}
    </>;
}
