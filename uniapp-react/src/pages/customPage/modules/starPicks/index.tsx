import { Image, Text, View } from "@tarojs/components";
import { redirect, staticResource } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { starPicksContent, type PickCard } from "../../../../../../shared/star-picks/model";
import type { DecorateModuleProps } from "../registry";
import "../../../../../../shared/star-picks/picks.css";

function href(target: PickCard["target"]) {
    return urlFormat(target?.path ? { ...target, path: target.path } : target?.link || target?.appLink || "");
}

export default function StarPicks({ module, editorPreview }: DecorateModuleProps) {
    const { heading, moreLink, featured, selected, background, accent } = starPicksContent(module, editorPreview);
    if (!featured.length && !selected.length) return null;
    const more = href(moreLink);
    const open = (url: string) => {
        if (url && !editorPreview) redirect({ url });
    };
    const renderCard = (card: PickCard) => {
        const url = href(card.target);
        return <View key={card.index} className={card.src || card.example ? "sp-card" : "sp-card sp-text"} onClick={() => open(url)}>
            {card.badge && <View className="sp-badge" style={{
                backgroundImage: `url(${staticResource(card.badge === "新品" ? "star-picks-new.png" : "star-picks-hot.png")})`
            }}>{card.badge}</View>}
            {card.example && <View className="sp-image sp-example" style={{
                backgroundImage: `url(${staticResource("star-picks.webp")})`, backgroundPositionX: `${card.index * 25}%`
            }} />}
            {card.src && <Image className="sp-image" mode="aspectFit" src={imageFormat(card.src)} />}
            <View className="sp-name">{card.before}{card.highlight && <Text className="sp-highlight">{card.highlight}</Text>}{card.after}</View>
            <View className="sp-selling" style={{ color: accent }}>{card.sellingPoint}</View>
            <View className="sp-offer">{card.offer && <Text className={url || editorPreview ? "sp-arrow" : ""}>{card.offer}</Text>}</View>
        </View>;
    };
    return <View className="star-picks">
        {(heading || more || editorPreview) && <View className="sp-header">
            <View>{heading}</View>
            {(more || editorPreview) && <View className="sp-more sp-arrow" onClick={() => open(more)}>更多</View>}
        </View>}
        <View className="sp-panel" style={{ background }}>
            {featured.length > 0 && <View className="sp-featured">{featured.map(renderCard)}</View>}
            {selected.length > 0 && <View className="sp-selected">{selected.map(renderCard)}</View>}
        </View>
    </View>;
}
