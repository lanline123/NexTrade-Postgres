import { Image, Text, View} from "@tarojs/components";

import { useConfigStore} from "@/store/config";
import type { AiProductsCard as AiProductsCardData, AiProductsItem} from "@/types/im/aiKefu";
import { aiLinkUrl, splitPrice} from "@/utils/aiChat";
import { imageFormat} from "@/utils/format";

import "./AiProductsCard.scss";

/** 商品推荐卡片：标题 + 最多 3 行商品，点一行打开商品详情 */
export default function AiProductsCard({ card, onOpen}: { card: AiProductsCardData; onOpen: (url: string) => void}) {
    const dollarSign = useConfigStore((s) => s.dollarSign);
    const open = (item: AiProductsItem) => {
        const url = aiLinkUrl(item.link);
        if (url) onOpen(url);
    };
    return (
        <View className="pd-card">
            {!!card.title && <View className="pd-head">{card.title}</View>}
            {card.items.map((item) => (
                        <View className="pd-item" key={item.productId} onClick={() => open(item)}>
                            <View className="pd-pic">
                                {!!item.picUrl && <Image className="pd-pic-img" mode="aspectFit" src={imageFormat(item.picUrl)} />}
                                {!!item.badge && <Text className="pd-badge">{item.badge}</Text>}
                            </View>
                            <View className="pd-text">
                                <View className="pd-name">{item.productName}</View>
                                {!!item.brief && <View className="pd-brief">{item.brief}</View>}
                                {!!item.priceText && (
                                        <View className="pd-price">
                                            <Text className="pd-price-small">{dollarSign || "¥"}</Text>
                                            <Text>{splitPrice(item.priceText)[0]}</Text>
                                            <Text className="pd-price-small">{splitPrice(item.priceText)[1]}</Text>
                                        </View>
                                    )}
                            </View>
                        </View>
                    ))}
        </View>
    );
}
