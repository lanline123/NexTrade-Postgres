import { Image, View } from "@tarojs/components";
import { redirect, staticResource } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { trioBackground, trioContent } from "../../../../../../shared/promo-trio/model";
import type { DecorateModuleProps } from "../registry";
import "../../../../../../shared/promo-trio/trio.css";

export default function PromoTrio({ module, editorPreview }: DecorateModuleProps) {
    const { cards, appearance } = trioContent(module, editorPreview);
    if (!cards.length) return null;

    return <View className="promo-trio">
        <View className="pt-panel" style={{ backgroundImage: trioBackground(appearance, imageFormat) }}>
            {cards.map(({ key, target, title, description, arrow, example, src }) => {
                const open = () => {
                    if (editorPreview || !target) return;
                    const url = urlFormat(target.path ? { ...target, path: target.path } : target.link || target.appLink || "");
                    if (url) redirect({ url });
                };
                return <View key={key} className={`pt-card pt-${key}`} onClick={open}>
                    {title && <View className="pt-title" style={key === "hero" ? { color: appearance.heroTitleColor } : undefined}>{title}</View>}
                    {description && <View className={arrow ? "pt-desc pt-arrow" : "pt-desc"}
                        style={key === "hero" ? { color: appearance.heroDescColor } : undefined}>{description}</View>}
                    {example && <View className="pt-image pt-example" style={{ backgroundImage: `url(${staticResource("promo-trio.webp")})` }} />}
                    {src && <Image className="pt-image" mode="aspectFit" src={imageFormat(src)} />}
                </View>;
            })}
        </View>
    </View>;
}
