import { useEffect, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import type { ProductItem } from "@/types/product/product";
import ProductCouponEntry from "@/pages/product/src/productCouponEntry";
import { activityCard } from "@/pages/product/src/productCoupon/ActivityCard";
import PriceBanner from "@/pages/product/PriceBanner";
import { activityEnabled, activityKinds, type PriceBanners } from "../../../../../shared/product-detail/priceBanner";

const colors = ["冰川蓝", "暮光紫", "青柠绿", "落日橙", "深海蓝"];

// The bundled star-picks sprite has five phone colorways. Give the real gallery
// square slides so its fit, crop, margin and radius settings still apply.
export function useSampleImages(enabled: boolean) {
    const [images, setImages] = useState<string[]>([]);
    useEffect(() => {
        if (!enabled) return;
        const image = new window.Image();
        image.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 450;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;
            const width = image.width / colors.length;
            setImages(colors.map((_, i) => {
                ctx.fillStyle = "#f4f6fa";
                ctx.fillRect(0, 0, 450, 450);
                ctx.drawImage(image, i * width, 0, width, image.height, (450 - width) / 2, 0, width, 450);
                return canvas.toDataURL("image/webp");
            }));
        };
        // Use the copy shipped with H5 even when the store points staticResource at a CDN.
        const localSprite = "/mobile/static/mini/images/star-picks.webp";
        image.src = localSprite;
        return () => { image.onload = null; };
    }, [enabled]);
    return images;
}

export function sampleDetail(images: string[]) {
    const product: ProductItem & { productPrice: string } = {
        productId: 0, productStatus: 1, productType: 1, productStock: 268, virtualSales: 3268,
        isBuy: 0, paidContent: [],
        productName: "星曜 Pro 5G 影像手机 12GB+256GB 超清三摄 120Hz 高刷全面屏 双卡双待",
        productBrief: "轻薄机身，全天续航。五款灵感配色，随手拍出清晰夜景。",
        productPrice: "2699", marketPrice: "3299", fixedShippingType: 1, fixedShippingFee: "0"
    };
    return {
        detailLoaded: true, product, productPrice: product.productPrice, productStock: product.productStock,
        picList: images.map(picLarge => ({ picLarge, picUrl: picLarge })),
        descArr: [
            { type: "text", html: "<h3>星曜 Pro · 轻盈握感</h3><p>细腻的磨砂背板，搭配柔和弧面边框。</p>" },
            ...images.slice(1, 3).map(pic => ({ type: "pic", pic }))
        ],
        serviceList: ["正品保障", "七天无理由退货", "全国联保"].map((productServiceName, i) =>
            ({ productServiceId: i + 1, productServiceName, icoImg: "" })),
        attrList: {
            spe: [],
            normal: [["品牌", "星曜"], ["机身颜色", colors[0]], ["存储容量", "256GB"], ["屏幕刷新率", "120Hz"]]
                .map(([attrName, attrValue], i) => ({ attrName, attrList: [{
                    attributesId: i + 1, productId: 0, attrType: 0, attrName, attrValue,
                    attrPrice: "0", attrColor: "", attrPic: "", attrPicThumb: ""
                }] }))
        }
    };
}

function Suggestions({ images, title }: { images: string[]; title: string }) {
    return <View className="pd-related">
        <View className="pd-related-title">{title}</View>
        <View className="pd-related-strip" style={{ overflowX: "auto" }}>
            {images.map((src, i) => <View className="pd-related-item" key={i}>
                <Image className="pd-related-img" src={src} mode="aspectFit" />
                <View className="pd-related-name">星曜 Pro {colors[i]} 256GB</View>
                <Text style={{ color: "var(--product-price-color)" }}>¥2699</Text>
            </View>)}
        </View>
    </View>;
}

// These sections normally load their own data by product ID.
export function sampleSections(images: string[]) {
    return {
        coupon: <View className="pd-section pd-offer"><ProductCouponEntry title="满 2000 减 100 元" onClick={() => {}} /></View>,
        activity: activityCard({
            promotions: [],
            notes: [
                { label: "分期免息", title: "最高享3期免息，低至899.67元/期" },
                { label: "活动规则", title: "星曜 Pro 系列活动规则" },
                { label: "以旧换新", title: "以旧换新至高补300元", banner: {
                    enabled: true, image: "", badge: "享上门服务", subtitle: "叠国补更优惠", button: "立即换新", background: "#f8f8f8"
                } },
                ...["下单抽奖", "成长值", "签收提示"].map(label => ({ label, title: label }))
            ]
        }),
        shop: <View className="pd-section pd-line"><Text>星曜官方旗舰店</Text><Text>综合评分 4.9</Text><Text>进店 ›</Text></View>,
        review: <View className="pd-section"><View className="pd-line"><Text>商品评价（328）</Text><Text>好评率 99%</Text><Text>›</Text></View>
            <View>小晴　★★★★★</View><View>冰川蓝很耐看，夜景照片也很清晰。</View>
            {images.slice(0, 3).map(src => <Image key={src} src={src} style={{ width: "30%", height: "90px", marginRight: "2%" }} />)}
        </View>,
        questions: <View className="pd-section pd-questions"><View className="pd-line"><Text>问大家</Text><Text>共 26 个问答 ›</Text></View>
            <View className="pd-question"><Text>问</Text><Text className="line1">支持双卡双待吗？</Text><Text>8 个回答</Text></View>
        </View>,
        afterSale: <View className="pd-section aftersale-card"><View>售后服务</View><Text>自签收之日起享受七天无理由退货，整机保修一年。</Text></View>,
        related: <Suggestions title="商品推荐" images={images} />,
        recommend: <View className="recommend_wrapper"><Suggestions title="猜你喜欢" images={[...images].reverse()} /></View>
    };
}

export function SamplePriceBanners({ config }: { config: PriceBanners }) {
    const [endTime] = useState(() => Date.now() + 86400000);
    return <>{activityKinds.map(kind => activityEnabled(config, kind) && <PriceBanner key={kind} config={config} id={0}
        price="2499" original="3299" onSku={() => {}} onCoupon={() => {}}
        presale={kind === "fullPresale" ? { saleMode: 1 } : kind === "depositPresale" ? { saleMode: 2, depositAmount: 499.8 } : undefined}
        deliveryText="付全款2天后发货"
        group={kind === "group" ? { grouponPrice: "2499", currentGroupNum: 2, endTime } : undefined}
        flash={kind === "flash" ? { seckillEndTime: endTime } : undefined}
        discount={kind === "discount" ? { discountEndTime: endTime } : undefined}
    >{null}</PriceBanner>)}</>;
}
