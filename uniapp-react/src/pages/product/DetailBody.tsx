import { useProductPreview } from "@/pages/product/ProductPreviewContext";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { getProductConsultationList } from "@/api/product/product";
import type { ProductConsultationData } from "@/types/product/product";
import { isActivityVisible } from "@/components/masonry/ActivityCard";
import Recommend from "@/components/recommend";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";
import { isMerchant } from "@/utils";
import type { DetailBlock, DetailKey } from "../../../../shared/product-detail/layout";
import type { useProductDetail } from "./composables";
import MerchantShopInfo from "./src/merchantShopInfo";
import ProductCouponEntry from "./src/productCouponEntry";
import EvaluateCard from "./src/evaluateCard";
import AttrCard from "./src/attrCard";
import AfterSaleCard from "./src/afterSaleCard";
import ServiceCard from "./src/serviceCard";
import DetailCards, { RelatedProducts } from "./DetailCards";
import "./detailBody.scss";

function Questions({ productId, shopId }: { productId: number; shopId: number }) {
    const [data, setData] = useState<ProductConsultationData>();
    useEffect(() => {
        let active = true;
        let requestId = 0;
        setData(undefined);
        const refresh = (id: number) => {
            if (id !== productId || id <= 0) return;
            const current = ++requestId;
            void getProductConsultationList({ productId, page: 1, size: 2 })
                .then(result => { if (active && requestId === current) setData(result); }).catch(() => {});
        };
        refresh(productId);
        Taro.eventCenter?.on("productQAChanged", refresh);
        return () => {
            active = false;
            Taro.eventCenter?.off("productQAChanged", refresh);
        };
    }, [productId]);
    if (!productId) return null;
    return <View className="pd-section pd-questions" onClick={() => Taro.navigateTo({ url: `/pages/product/consult?id=${productId}&shopId=${shopId}` })}>
        <View className="pd-line"><Text>{t("问大家")}</Text><Text>{data?.total ? t("共") + data.total + t("个问答") : t(data ? "去提问" : "查看问答")} ›</Text></View>
        {data?.records.slice(0, 2).map(item => <View className="pd-question" key={item.id}>
            <Text>{t("问")}</Text><Text className="line1">{item.content}</Text>
            <Text>{item.answerCount ? item.answerCount + t("个回答") : t("待回答")}</Text>
        </View>)}
    </View>;
}

interface Props {
    blocks: DetailBlock[];
    config: { titleSize?: string; titleMaxLines?: number; titleColor?: string };
    style: string;
    data: ReturnType<typeof useProductDetail>;
    image: ReactNode;
    price: ReactNode;
    description: ReactNode;
    activity?: ReactNode;
    delivery?: ReactNode;
    sku?: string;
    cards?: boolean;
    preview?: boolean;
    interactiveTabs?: boolean;
    previewNodes?: Partial<Record<DetailKey, ReactNode>>;
    wholesale?: boolean;
    exchange?: boolean;
    onSku?: () => void;
    onCoupon?: () => void;
}

/** Layout and data rules shared by the store and the editor's real-product iframe. */
export default function DetailBody({ blocks, config, style, data, image, price, description, activity, delivery, sku, wholesale, exchange, preview, previewNodes, interactiveTabs, cards, onSku, onCoupon }: Props) {
    const { product, attrList, promotionList, serviceList, shopInfo, shopId } = data;
    const comments = useConfigStore(s => s.productCommentEnabled);
    const draft = useProductPreview();
    const sales = useConfigStore(s => s.showSelledCount);
    const overseas = style === "A3";
    const promotion = !wholesale && promotionList.find(item => isActivityVisible(item));
    const freeShipping = product.fixedShippingType === 1 && Number(product.fixedShippingFee) === 0 &&
        ![2, 3, 4, 5, 6, 8].includes(Number(product.productType));
    const titleSize = config.titleSize === "small" ? 15 : config.titleSize === "large" ? 19 : 17;
    const nodes: Record<DetailKey, ReactNode> = {
        image, price, activity, detail: description, buy: null,
        title: <View className="pd-section pd-heading">
            <View className="pd-name" style={{ fontSize: titleSize + "px", color: config.titleColor, WebkitLineClamp: Number(config.titleMaxLines) || 2 }}>{product.productName}</View>
            {(draft?.showSelledCount ?? (!!sales || !!previewNodes)) && <Text className="pd-sales">{t("已售")}{product.virtualSales || 0}{t("件")}</Text>}
        </View>,
        brief: product.productBrief ? <View className="pd-section pd-brief">{product.productBrief}</View> : null,
        coupon: promotion ? <View className="pd-section pd-offer"><ProductCouponEntry title={promotion.promotionName || t("优惠活动")} onClick={() => onCoupon?.()} /></View> : null,
        sku: <View className="pd-section pd-line" onClick={onSku}><Text>{t(cards && sku ? "已选" : "规格")}</Text><Text className="line1">{sku || t("选择规格")}</Text><Text>›</Text></View>,
        spec: attrList.normal?.length || attrList.specImages?.length ? <AttrCard name={product.productName} images={attrList.specImages} expanded={!!previewNodes} normal={attrList.normal} overseas={overseas} /> : null,
        delivery: delivery || (freeShipping ? <View className="pd-section pd-line"><Text>{t("配送")}</Text><Text>{t("包邮")}</Text></View> : null),
        service: serviceList.length > 0 ? <ServiceCard compact={cards} serviceList={serviceList} /> : null,
        shop: !exchange && isMerchant() && shopInfo?.shopId > 0 ? <MerchantShopInfo shopInfo={shopInfo}
            variant={overseas ? "overseas" : style === "A2" ? "o2o" : "vortmall"} onRefreshShopDetail={id => void data.getShopInfo(id)} /> : null,
        review: (draft?.productCommentEnabled ?? (comments === 1)) ? <View className="evaluate-area"><EvaluateCard gallery={cards} productId={product.productId} overseas={overseas} /></View> : null,
        questions: <Questions productId={product.productId} shopId={shopId >= 0 ? shopId : product.shopId ?? 0} />,
        afterSale: <AfterSaleCard id={product.productId} overseas={overseas} />,
        related: <RelatedProducts id={product.productId} category={product.categoryId} />,
        recommend: <View className="pd-recommend-area"><Recommend titleBg="#fff" defaultTitle="猜你喜欢" /></View>
    };
    if (preview && previewNodes) Object.assign(nodes, previewNodes);
    if (cards) return <DetailCards keys={blocks.filter(b => b.visible).map(b => b.key)} nodes={nodes} id={product.productId} preview={preview} expandTabs={!!previewNodes && !interactiveTabs} />;
    return <>{blocks.map(b => {
        if (!b.visible || !nodes[b.key]) return null;
        return preview
            ? <View key={b.key} data-detail-block={b.key}>{nodes[b.key]}</View>
            : <Fragment key={b.key}>{nodes[b.key]}</Fragment>;
    })}</>;
}
