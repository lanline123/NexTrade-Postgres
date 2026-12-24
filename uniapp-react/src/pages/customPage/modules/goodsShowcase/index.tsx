import { Image, Swiper, SwiperItem, View } from "@tarojs/components";
import { redirect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { showcaseContent, type Card } from "../../../../../../shared/goods-showcase/model";
import "./index.scss";

function href(target: any) {
    return urlFormat(target?.path ? target : target?.link || target?.appLink || "");
}

export default function GoodsShowcase({ module, editorPreview }: { module: any; editorPreview?: boolean }) {
    const { slides, cards, interval, banner } = showcaseContent(module, editorPreview);
    if (!slides.length && !cards.length && !banner) return null;
    const more = href(module.moreLink);
    const open = (url: string) => {
        if (url && !editorPreview) redirect({ url });
    };
    const renderCard = (card: Card, index: number) => {
        const url = href(card.target);
        return <View key={index} className="gw-card" onClick={() => open(url)}>
            <View className="gw-copy">
                <View className="gw-name">{card.title || (editorPreview && "商品标题")}</View>
                <View className="gw-desc">{card.description || (editorPreview && "商品描述")}</View>
                {(url || editorPreview) && <View className="gw-action">立即查看 ›</View>}
            </View>
            {card.picture?.picUrl
                ? <Image className="gw-image" mode="aspectFit" src={imageFormat(card.picture.picUrl)} />
                : editorPreview && <View className="gw-image gw-empty">商品图</View>}
        </View>;
    };
    return <View className="gw-showcase">
        {(module.heading || more) && <View className="gw-heading">
            <View>{module.heading}</View>
            {more && <View className="gw-more" onClick={() => open(more)}>更多 ›</View>}
        </View>}
        {banner && <Image className="gw-banner" mode="widthFix" src={imageFormat(banner)}
            onClick={() => open(href(module.bannerLink))} />}
        {!!(slides.length || cards.length) && <View className="gw-grid">
            {!!slides.length && <View className="gw-hero">
                {slides.length === 1 ? renderCard(slides[0], 0) :
                    <Swiper key={slides.length} style={{ height: "100%" }} circular autoplay interval={interval}
                        indicatorDots indicatorColor="#ffffff" indicatorActiveColor="#b9bec9">
                        {slides.map((card, i) => <SwiperItem key={i}>{renderCard(card, i)}</SwiperItem>)}
                    </Swiper>}
            </View>}
            {cards.map(renderCard)}
        </View>}
    </View>;
}
